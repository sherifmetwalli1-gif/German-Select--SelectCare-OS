import { Hono } from 'hono'
import { openPatient, save, type Ctx, type Env } from './context'
import { known, NotReadable, readFhir, type Proposal, type Reading } from './fhir-read'
import { all, ApiError, bad, dateField, insert, must, now, ok, oneOf, readBody, readLimited, text, uuid, type Row } from './http'
import { excluded, sync } from './openehr'
import { ask, fhirServer, openEhrServer } from './outside'
import { isIcd10, isProcedureCode } from './rules'

/** Connections of one chart to other record systems: openEHR out, FHIR in. Set-up: docs/EXCHANGE.md. */
export const exchangeRoutes = new Hono<Env>()

exchangeRoutes.get('/patients/:id/exchange', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:read')
  const s = openEhrServer(c.env), f = fhirServer(c.env)
  const o = s && await c.env.DB.prepare('SELECT sent_at, tried_at, error, composition_uid FROM ehr_openehr WHERE patient_id = ?').bind(a.p.id).first<Row>()
  return ok(c, {
    openehr: s && { host: s.host, excluded: excluded(a.p), sentAt: o?.composition_uid ? o.sent_at : null, version: o?.composition_uid?.split('::')[2] ?? null, error: o?.error ?? null },
    fhir: f && { name: f.name, host: f.host },
  })
})
exchangeRoutes.post('/patients/:id/openehr', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write'), me = c.get('staff')
  return ok(c, await sync(c.env, a.p, { staffId: me.id, staffRole: me.role, ip: c.req.header('CF-Connecting-IP'), requestId: c.get('requestId') }))
})

// --- Taking entries over ------------------------------------------------------------------------------------

async function chartOf(c: Ctx, id: string) {
  const get = (t: string) => all(c, `SELECT * FROM ${t} WHERE patient_id = ? AND withdrawn_at IS NULL`, id)
  const [allergies, problems, immunizations, procedures, outsideMedicines, prescriptions] = await Promise.all([
    get('ehr_allergies'), get('ehr_problems'), get('ehr_immunizations'), get('ehr_procedures'), get('ehr_outside_medicines'), all(c, 'SELECT * FROM ehr_prescriptions WHERE patient_id = ?', id)])
  return { allergies, problems, immunizations, procedures, outsideMedicines, prescriptions }
}
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss').toLowerCase().replace(/[^\p{L}]/gu, '')

/** A record of somebody else must not get in. Another birth date stops it, another name asks for a second look. */
async function propose(c: Ctx, p: Row, reading: Reading, source: string) {
  const who = reading.patient
  if (who?.birthDate && who.birthDate !== p.birth_date) throw new ApiError(409, 'other_person', 'This record belongs to a person with another date of birth. Nothing was taken over.')
  const chart = await chartOf(c, p.id)
  const nameDiffers = !who || !who.birthDate || plain(who.family) !== plain(p.family_name) || !plain(who.given).startsWith(plain(p.given_name).slice(0, 3))
  return { source, person: who, check: nameDiffers, left: reading.left, items: reading.items.map((x) => ({ ...x, known: known(x, chart) })) }
}
function read(bundle: unknown): Reading {
  try { return readFhir(bundle) } catch (e) { if (e instanceof NotReadable) throw bad(e.message); throw bad('This file cannot be read.') }
}

exchangeRoutes.post('/patients/:id/import/file', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write')
  if (!c.req.raw.body) throw bad('Choose a file.')
  const raw = await readLimited(c.req.raw.body, 5 * 1024 * 1024, 'The file is too large (at most 5 MB).')
  let bundle: unknown
  try { bundle = JSON.parse(new TextDecoder().decode(raw)) } catch { throw bad('This is not a FHIR file in JSON format.') }
  return ok(c, await propose(c, a.p, read(bundle), 'FHIR'))
})

// --- Reading from a FHIR server, signed in as this system (SMART Backend Services) --------------------------

const TYPES = ['AllergyIntolerance', 'Condition', 'MedicationRequest', 'Immunization', 'Procedure']
type Server = NonNullable<ReturnType<typeof fhirServer>>
const b64 = (x: Uint8Array | string) => btoa(typeof x === 'string' ? String.fromCharCode(...new TextEncoder().encode(x)) : String.fromCharCode(...x)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

async function signIn(s: Server): Promise<string> {
  const conf = await ask(s.url + '/.well-known/smart-configuration', { headers: { Accept: 'application/json' } })
  const endpoint = conf.body?.token_endpoint, origin = (u: string) => { try { return new URL(u).origin } catch { return null } }
  // The signed proof only goes to the server from the settings.
  if (typeof endpoint !== 'string' || origin(endpoint) !== origin(s.url)) throw new ApiError(502, 'fhir_setup', 'The other system does not say where to sign in.')
  let jwk: any, key: CryptoKey
  try { jwk = JSON.parse(s.key); key = await crypto.subtle.importKey('jwk', { ...jwk, key_ops: ['sign'], alg: 'RS384' }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-384' }, false, ['sign']) } catch { throw new ApiError(503, 'not_configured', 'FHIR_PRIVATE_KEY is not a valid key.') }
  const at = Math.floor(Date.now() / 1000), claim = b64(JSON.stringify({ alg: 'RS384', kid: jwk.kid, typ: 'JWT' })) + '.' + b64(JSON.stringify({ iss: s.id, sub: s.id, aud: endpoint, jti: uuid(), iat: at, exp: at + 240 }))
  const proof = claim + '.' + b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(claim))))
  const r = await ask(endpoint, {
    method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', scope: ['Patient', ...TYPES].map((t) => `system/${t}.read`).join(' '), client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: proof }).toString(),
  })
  if (r.status !== 200 || typeof r.body?.access_token !== 'string') throw new ApiError(502, 'fhir_login', 'The other system refused our login.')
  return r.body.access_token
}
async function search(s: Server, token: string, query: string): Promise<any[]> {
  const found: any[] = []
  let url: string | null = `${s.url}/${query}`
  for (let page = 0; url && page < 5; page++) {
    const r = await ask(url, { headers: { Accept: 'application/fhir+json', Authorization: 'Bearer ' + token } })
    if (r.status !== 200 || r.body?.resourceType !== 'Bundle') throw new ApiError(502, 'fhir_failed', 'The other system did not answer the search.')
    found.push(...(Array.isArray(r.body.entry) ? r.body.entry : []))
    const next: unknown = (Array.isArray(r.body.link) ? r.body.link : []).find((l: any) => l?.relation === 'next')?.url
    url = typeof next === 'string' && next.startsWith(s.url + '/') ? next : null
    if (url && page === 4) throw new ApiError(502, 'too_many', 'The other system has too many entries for this patient. Use a file.')
  }
  return found
}

/** Without "record": who there has this name and birth date. With it: the entries of that one record. */
exchangeRoutes.post('/patients/:id/import/server', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write'), s = fhirServer(c.env)
  if (!s) throw new ApiError(503, 'not_configured', 'No other system is set up.')
  const b = await readBody(c), record = text(b, 'record', 64)
  if (record && !/^[A-Za-z0-9.-]+$/.test(record)) throw bad('record is not valid.')
  // Asking another system about a person already tells it something, so it is logged before the request.
  await save(c, a, [], record ? 'fetch' : 'lookup', 'other_system', a.p.id, s.host)
  const token = await signIn(s)
  const people = (await search(s, token, `Patient?family=${encodeURIComponent(a.p.family_name)}&birthdate=${a.p.birth_date}`)).filter((e) => e?.resource?.resourceType === 'Patient' && e.resource.birthDate === a.p.birth_date)
  if (!record) return ok(c, { people: people.map(({ resource: r }) => ({ record: String(r.id), birthDate: r.birthDate, name: [r.name?.[0]?.given?.join(' '), r.name?.[0]?.family].filter(Boolean).join(' ').slice(0, 200), sex: typeof r.gender === 'string' ? r.gender.slice(0, 20) : null })) })
  const person = people.find((e) => e.resource.id === record)
  if (!person) throw new ApiError(404, 'not_found', 'This record is not there any more.')
  const parts = await Promise.all(TYPES.map((t) => search(s, token, `${t}?patient=${encodeURIComponent(record)}`)))
  return ok(c, await propose(c, a.p, read({ resourceType: 'Bundle', entry: [person, ...parts.flat()] }), s.name))
})

/** Stores what the person ticked. Every entry is checked like one typed by hand and keeps its origin. */
exchangeRoutes.post('/patients/:id/import', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write')
  const b = await readBody(c), source = must(b, 'source', 60), items = b.items
  if (!Array.isArray(items) || !items.length || items.length > 300) throw bad('Choose at least one entry.')
  const chart = await chartOf(c, a.p.id), base = () => ({ id: uuid(), patient_id: a.p.id, source, recorded_by: c.get('staff').id, recorded_at: now() })
  const rows: D1PreparedStatement[] = [], count: Record<string, number> = {}
  let skipped = 0, allergy = false
  const taken = new Set<string>()
  for (const x of items as Row[]) {
    if (!x || typeof x !== 'object') throw bad('Choose at least one entry.')
    const kind = oneOf(x, 'kind', ['allergy', 'problem', 'medicine', 'immunization', 'procedure'] as const)
    let table: string, row: Row
    if (kind === 'allergy') { table = 'ehr_allergies'; row = { substance: must(x, 'substance'), reaction: text(x, 'reaction'), severity: oneOf(x, 'severity', ['mild', 'moderate', 'severe', 'unknown'] as const, 'unknown') } }
    else if (kind === 'problem') {
      const icd10 = must(x, 'icd10', 10).toUpperCase()
      if (!isIcd10(icd10)) throw bad('icd10 is not a valid ICD-10 code, for example E66.01.')
      table = 'ehr_problems'; row = { icd10, description: must(x, 'description', 300), onset_date: dateField(x, 'onsetDate'), status: oneOf(x, 'status', ['active', 'resolved'] as const, 'active') }
    } else if (kind === 'medicine') { table = 'ehr_outside_medicines'; row = { name: must(x, 'name'), dosage: text(x, 'dosage'), since: dateField(x, 'since') } }
    else if (kind === 'immunization') {
      const cvx = text(x, 'cvx', 4)
      if (cvx && !/^\d{1,3}$/.test(cvx)) throw bad('cvx is a number with up to three digits.')
      table = 'ehr_immunizations'; row = { vaccine: must(x, 'vaccine'), cvx, status: 'given', occurred_on: dateField(x, 'occurredOn', true), given_here: 0, lot: text(x, 'lot', 80) }
    } else {
      const system = oneOf(x, 'codeSystem', ['cpt', 'cdt', 'ops', 'none'] as const, 'none'), code = text(x, 'code', 12)?.toUpperCase() ?? null
      if (!isProcedureCode(system, code)) throw bad('The code of a procedure is not valid.')
      table = 'ehr_procedures'; row = { code_system: system, code, description: must(x, 'description', 300), performed_on: dateField(x, 'performedOn', true) }
    }
    const key = JSON.stringify([kind, row])
    if (taken.has(key) || known(x as Proposal, chart)) { skipped++; continue }
    taken.add(key); rows.push(insert(c, table, { ...base(), ...row })); count[kind] = (count[kind] ?? 0) + 1; allergy ||= kind === 'allergy'
  }
  if (allergy) rows.push(c.env.DB.prepare("UPDATE ehr_patients SET allergy_status = 'recorded', updated_at = ? WHERE id = ?").bind(now(), a.p.id))
  if (rows.length) await save(c, a, rows, 'create', 'import', a.p.id, `from ${source}: ${Object.entries(count).map(([k, n]) => `${n} ${k}`).join(', ')}`)
  return ok(c, { added: Object.values(count).reduce((x, y) => x + y, 0), skipped }, 201)
})

exchangeRoutes.post('/patients/:id/medicines', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write'), b = await readBody(c), id = uuid()
  await save(c, a, [insert(c, 'ehr_outside_medicines', { id, patient_id: a.p.id, name: must(b, 'name'), dosage: text(b, 'dosage'), since: dateField(b, 'since'), source: text(b, 'source', 60), recorded_by: c.get('staff').id, recorded_at: now() })], 'create', 'outside_medicine', id)
  return ok(c, { id }, 201)
})
