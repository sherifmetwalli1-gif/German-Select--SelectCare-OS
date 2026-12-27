import { Hono } from 'hono'
import { commit } from './audit'
import { entry, need, type Ctx, type Env } from './context'
import { ApiError, all, bad, dateField, insert, must, now, ok, oneOf, readBody, text, uuid, type Row } from './http'
import { IDENTIFIER_TYPES, normaliseIdentifier, type IdentifierType } from './rules'

/** New patients: the checks, one at a time and from a list. */

export const PATIENT_LIST = 'id, mrn, given_name, middle_name, family_name, birth_date, sex, phone, restricted, vip'

export function demographics(b: Row): Row {
  const email = text(b, 'email')
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('email is not valid.')
  const nationality = text(b, 'nationality', 2)?.toUpperCase() ?? null
  if (nationality && !/^[A-Z]{2}$/.test(nationality)) throw bad('nationality must be a two-letter country code.')
  return {
    given_name: must(b, 'givenName', 100), middle_name: text(b, 'middleName', 100), family_name: must(b, 'familyName', 100),
    birth_date: dateField(b, 'birthDate', true), sex: oneOf(b, 'sex', ['male', 'female', 'other', 'unknown'] as const),
    nationality, phone: text(b, 'phone', 40), email, address: text(b, 'address', 300),
    language: oneOf(b, 'language', ['en', 'de', 'ar', 'fr'] as const, 'en'),
    emergency_name: text(b, 'emergencyName'), emergency_phone: text(b, 'emergencyPhone', 40), previous_no: text(b, 'previousNo', 60),
  }
}
export function identifiers(b: Row): { type: IdentifierType; value: string }[] {
  const given = b.identifiers ?? []
  if (!Array.isArray(given) || given.length > 8) throw bad('identifiers must be a list.')
  return given.map((i: Row) => {
    const type = oneOf(i ?? {}, 'type', IDENTIFIER_TYPES)
    const value = normaliseIdentifier(type, must(i, 'value', 40))
    if (!value) throw bad(`The ${type.replace(/_/g, ' ')} number has the wrong format.`)
    return { type, value }
  })
}

export const sealIdentifiers = (c: Ctx, patientId: string, ids: { type: IdentifierType; value: string }[]) => Promise.all(ids.map(async ({ type, value }) => insert(c, 'ehr_identifiers', {
  facility_id: c.get('staff').facility_id, patient_id: patientId, type, value: await c.get('vault').seal(`id:${patientId}:${type}`, value), value_hash: await c.get('vault').blind('id:' + type, value),
})))

/** `same`: certainly registered already. `similar`: same birth date and the same given or family name. */
export async function matches(c: Ctx, b: Row): Promise<{ same: string | null; why?: string; similar: Row[] }> {
  const f = c.get('staff').facility_id, d = demographics(b)
  for (const i of identifiers(b)) {
    const hit = await c.env.DB.prepare('SELECT patient_id FROM ehr_identifiers WHERE facility_id = ? AND type = ? AND value_hash = ?').bind(f, i.type, await c.get('vault').blind('id:' + i.type, i.value)).first<Row>()
    if (hit) return { same: hit.patient_id, why: 'identifier', similar: [] }
  }
  if (d.previous_no) {
    const hit = await c.env.DB.prepare('SELECT id FROM ehr_patients WHERE facility_id = ? AND previous_no = ?').bind(f, d.previous_no).first<Row>()
    if (hit) return { same: hit.id, why: 'previous_no', similar: [] }
  }
  return { same: null, similar: await all(c, `SELECT ${PATIENT_LIST} FROM ehr_patients WHERE facility_id = ? AND birth_date = ?
    AND (lower(family_name) = lower(?) OR lower(given_name) = lower(?)) LIMIT 5`, f, d.birth_date, d.family_name, d.given_name) }
}

export async function register(c: Ctx, b: Row, detail?: string): Promise<{ id: string; mrn: string }> {
  const s = c.get('staff'), id = uuid()
  // Random, so an MRN does not reveal patient numbers. The unique index catches a collision.
  const mrn = `GS${String(crypto.getRandomValues(new Uint32Array(1))[0] % 100_000_000).padStart(8, '0')}`
  await commit(c.env.DB, [
    insert(c, 'ehr_patients', { id, facility_id: s.facility_id, mrn, ...demographics(b), created_by: s.id, created_at: now(), updated_at: now() }),
    ...await sealIdentifiers(c, id, identifiers(b)),
  ], entry(c, 'create', 'patient', { resourceId: id, patientId: id, detail }))
  return { id, mrn }
}

export const importRoutes = new Hono<Env>()
export const IMPORT_ROWS = 25

/**
 * Patients from another system, in small portions. Without `apply` nothing is written. Every row gets its own answer, so
 * one bad row stops nobody else, and sending the same list twice creates nobody twice.
 */
importRoutes.post('/patients/import', async (c) => {
  need(c, 'staff:manage')
  const b = await readBody(c)
  if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > IMPORT_ROWS) throw bad(`Send 1 to ${IMPORT_ROWS} patients at a time.`)
  const results: Row[] = []
  for (const row of b.rows as Row[]) {
    try {
      if (!row || typeof row !== 'object') throw bad('A JSON object is required.')
      const found = await matches(c, row)
      if (found.same) results.push({ state: 'known' })
      else if (found.similar.length && row.confirmNotDuplicate !== true) results.push({ state: 'similar', similar: found.similar.map((p) => ({ mrn: p.mrn, name: `${p.family_name}, ${p.given_name}`, birthDate: p.birth_date })) })
      else if (b.apply !== true) results.push({ state: 'ready' })
      else results.push({ state: 'created', mrn: (await register(c, row, 'import')).mrn })
    } catch (e) {
      if (!(e instanceof ApiError)) { console.error('Import row failed', c.get('requestId'), (e as Error).name); results.push({ state: 'failed', message: 'Something went wrong. Nothing was saved.' }) }
      else results.push({ state: 'failed', message: e.message })
    }
  }
  if (b.apply !== true) await commit(c.env.DB, [], entry(c, 'check_import', 'patient', { detail: `${results.length} rows` }))
  return ok(c, results)
})
