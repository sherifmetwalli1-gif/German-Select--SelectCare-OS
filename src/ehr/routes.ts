import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { commit, verifyChain, type AuditEntry } from './audit'
import { toFhir, toHl7, type Hl7Event } from './interop'
import {
  CONSCIOUSNESS, IDENTIFIER_TYPES, VITALS, ageOn, can, checkPrescription, isDate, isIcd10, isProcedureCode, news2, normaliseIdentifier,
  type Consciousness, type IdentifierType, type Permission, type Role,
} from './rules'
import { DUMMY_HASH, SESSION_SECONDS, checkPassword, createSession, hashPassword, readSession, sha256 } from './security'

type Row = Record<string, any>
interface Staff {
  id: string; facility_id: string; email: string; name: string; role: Role; license_no: string | null
  facility_name: string; country: string; hie: string | null
}
type Env = {
  Bindings: { DB: D1Database; JWT_SECRET: string; EHR_BOOTSTRAP_TOKEN?: string }
  Variables: { staff: Staff; requestId: string }
}
type Ctx = Context<Env>

class ApiError extends Error {
  constructor(public status: ContentfulStatusCode, public code: string, message: string, public extra: Row = {}) { super(message) }
}
const bad = (message: string) => new ApiError(400, 'invalid_input', message)

export const ehrRoutes = new Hono<Env>()

ehrRoutes.onError((err, c) => {
  if (err instanceof ApiError) return c.json({ success: false, error: err.code, message: err.message, ...err.extra }, err.status)
  // No patient data in logs: message only.
  console.error('EHR error', c.get('requestId'), err.message)
  return c.json({ success: false, error: 'internal', message: 'Something went wrong. Nothing was saved.' }, 500)
})

// --- Input ----------------------------------------------------------------------

async function readBody(c: Ctx): Promise<Row> {
  const b = await c.req.json().catch(() => null)
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('A JSON object is required.')
  return b
}
function text(b: Row, key: string, max = 200): string | null {
  const v = b[key]
  if (v === undefined || v === null || v === '') return null
  if (typeof v !== 'string') throw bad(`${key} must be text.`)
  const t = v.trim()
  if (t.length > max) throw bad(`${key} is too long (maximum ${max} characters).`)
  return t || null
}
function must(b: Row, key: string, max = 200): string {
  const v = text(b, key, max)
  if (!v) throw bad(`${key} is required.`)
  return v
}
function oneOf<T extends string>(b: Row, key: string, options: readonly T[], fallback?: T): T {
  const v = b[key] ?? fallback
  if (!options.includes(v)) throw bad(`${key} must be one of: ${options.join(', ')}.`)
  return v
}
function dateField(b: Row, key: string, required = false): string | null {
  const v = required ? must(b, key, 10) : text(b, key, 10)
  if (v && !isDate(v)) throw bad(`${key} must be a real date (YYYY-MM-DD).`)
  if (v && v > new Date().toISOString().slice(0, 10)) throw bad(`${key} is in the future.`)
  return v
}
function password(b: Row, key: string): string {
  const v = b[key]
  if (typeof v !== 'string' || v.length < 12 || v.length > 200) throw bad(`${key} must have at least 12 characters.`)
  return v
}

// --- Helpers --------------------------------------------------------------------

const now = () => new Date().toISOString()
const uuid = () => crypto.randomUUID()
const ok = (c: Ctx, data: unknown, status: ContentfulStatusCode = 200) => c.json({ success: true, data }, status)

function insert(c: Ctx, table: string, row: Row): D1PreparedStatement {
  const keys = Object.keys(row)
  return c.env.DB.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`)
    .bind(...keys.map((k) => row[k] ?? null))
}
const all = async (c: Ctx, sql: string, ...args: unknown[]) => (await c.env.DB.prepare(sql).bind(...args).all<Row>()).results

function entry(c: Ctx, action: string, resource: string, more: Partial<AuditEntry> = {}): AuditEntry {
  const s = c.get('staff')
  return {
    facilityId: s.facility_id, staffId: s.id, staffRole: s.role, action, resource,
    ip: c.req.header('CF-Connecting-IP'), requestId: c.get('requestId'), ...more,
  }
}
const need = (c: Ctx, p: Permission) => {
  if (!can(c.get('staff').role, p)) throw new ApiError(403, 'forbidden', 'Your role does not allow this.')
}

/** Loads a patient of the caller's facility and enforces the restricted-record rule. */
async function openPatient(c: Ctx, id: string, permission: Permission): Promise<{ p: Row; breakGlass: boolean }> {
  need(c, permission)
  const s = c.get('staff')
  const p = await c.env.DB.prepare('SELECT * FROM ehr_patients WHERE id = ? AND facility_id = ?').bind(id, s.facility_id).first<Row>()
  if (!p) throw new ApiError(404, 'not_found', 'Patient not found.')
  const demographicsOnly = permission === 'patient:read' || permission === 'patient:write'
  if (!p.restricted || demographicsOnly) return { p, breakGlass: false }

  const member = await c.env.DB.prepare('SELECT 1 FROM ehr_care_team WHERE patient_id = ? AND staff_id = ?').bind(id, s.id).first()
  if (member) return { p, breakGlass: false }
  const grant = await c.env.DB
    .prepare('SELECT 1 FROM ehr_break_glass WHERE patient_id = ? AND staff_id = ? AND expires_at > ?').bind(id, s.id, now()).first()
  if (grant) return { p, breakGlass: true }
  await commit(c.env.DB, [], entry(c, 'access_denied', 'patient', { resourceId: id, patientId: id, sensitive: true }))
  throw new ApiError(403, 'restricted', 'This record is restricted to the care team.', { canBreakGlass: can(s.role, 'break_glass') })
}

/** Writes clinical rows for a patient together with the audit entry. */
async function save(c: Ctx, a: { p: Row; breakGlass: boolean }, statements: D1PreparedStatement[], action: string, resource: string, resourceId: string, detail?: string) {
  return commit(c.env.DB, statements, entry(c, action, resource, {
    resourceId, patientId: a.p.id, breakGlass: a.breakGlass, sensitive: !!a.p.restricted, detail,
  }))
}

async function encounterOf(c: Ctx, patientId: string, b: Row): Promise<Row | null> {
  const id = text(b, 'encounterId', 40)
  if (!id) return null
  const e = await c.env.DB.prepare('SELECT * FROM ehr_encounters WHERE id = ? AND patient_id = ?').bind(id, patientId).first<Row>()
  if (!e) throw bad('That visit does not belong to this patient.')
  if (e.status !== 'open') throw new ApiError(409, 'visit_closed', 'That visit is already finished.')
  return e
}

/** Finds a clinical row by id and opens its patient with full access checks. */
async function openVia(c: Ctx, table: 'ehr_notes' | 'ehr_prescriptions' | 'ehr_orders' | 'ehr_encounters' | (typeof WITHDRAWABLE)[keyof typeof WITHDRAWABLE], permission: Permission) {
  const row = await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(c.req.param('id')).first<Row>()
  if (!row) throw new ApiError(404, 'not_found', 'Record not found.')
  return { row, access: await openPatient(c, row.patient_id, permission) }
}

/** Drafts an exchange message. Nothing is transmitted in this release. */
async function hieDraft(c: Ctx, p: Row, event: Hl7Event, encounter: Row | null, more: { observations?: Row[]; immunization?: Row } = {}): Promise<D1PreparedStatement[]> {
  const s = c.get('staff')
  // VIP data must not go to the exchange at all, so no message is even drafted.
  if (!s.hie || p.vip) return []
  const [facility, identifiers, allergies, problems, procedures, coverages, clinician] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM ehr_facilities WHERE id = ?').bind(s.facility_id).first<Row>(),
    all(c, 'SELECT * FROM ehr_identifiers WHERE patient_id = ?', p.id),
    all(c, 'SELECT * FROM ehr_allergies WHERE patient_id = ? AND withdrawn_at IS NULL', p.id),
    all(c, 'SELECT * FROM ehr_problems WHERE patient_id = ? AND withdrawn_at IS NULL', p.id),
    encounter ? all(c, 'SELECT * FROM ehr_procedures WHERE encounter_id = ? AND withdrawn_at IS NULL', encounter.id) : [],
    all(c, 'SELECT * FROM ehr_coverages WHERE patient_id = ? AND withdrawn_at IS NULL', p.id),
    encounter ? c.env.DB.prepare('SELECT * FROM ehr_staff WHERE id = ?').bind(encounter.clinician_id).first<Row>() : null,
  ])
  const id = uuid()
  const { payload, issues } = toHl7(event, { facility: facility!, patient: p, identifiers, allergies, problems, procedures, coverages, observations: more.observations ?? [], immunization: more.immunization }, encounter, clinician ?? null, id)
  return [insert(c, 'ehr_hie_messages', {
    id, facility_id: s.facility_id, patient_id: p.id, message_type: event, payload, issues: JSON.stringify(issues),
    status: p.hie_opt_out ? 'held_opt_out' : issues.length ? 'incomplete' : 'ready', created_at: now(),
  })]
}

// --- Session ----------------------------------------------------------------------

const OPEN = ['/auth/login', '/auth/bootstrap']

ehrRoutes.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  // Closed until configured: no fallback secret, no demo data.
  if (!c.env?.DB || !c.env.JWT_SECRET || c.env.JWT_SECRET.length < 32) {
    throw new ApiError(503, 'not_configured', 'The clinical record is not configured. A database and a JWT_SECRET of at least 32 characters are required.')
  }
  if (c.req.method !== 'GET' && !c.req.header('Content-Type')?.startsWith('application/json')) {
    throw new ApiError(415, 'json_required', 'Send JSON.')
  }
  if (OPEN.some((p) => c.req.path.endsWith(`/ehr${p}`))) return next()

  const token = getCookie(c, 'ehr_session')
  const session = token ? await readSession(token, c.env.JWT_SECRET) : null
  const staff = session && await c.env.DB.prepare(
    `SELECT s.id, s.facility_id, s.email, s.name, s.role, s.license_no, f.name AS facility_name, f.country, f.hie
     FROM ehr_staff s JOIN ehr_facilities f ON f.id = s.facility_id WHERE s.id = ? AND s.active = 1 AND s.token_version = ?`,
  ).bind(session.sub, session.v).first<Staff>()
  if (!staff) throw new ApiError(401, 'signed_out', 'Please sign in.')
  c.set('staff', staff)
  await next()
})

const startSession = async (c: Ctx, id: string, version: number) =>
  setCookie(c, 'ehr_session', await createSession(id, version, c.env.JWT_SECRET), {
    httpOnly: true, secure: true, sameSite: 'Strict', path: '/api/ehr', maxAge: SESSION_SECONDS,
  })

const ROLES = ['admin', 'physician', 'nurse', 'reception', 'auditor'] as const
const emailField = (b: Row) => {
  const e = must(b, 'email').toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw bad('email is not valid.')
  return e
}

/** Creates the first facility and admin. Works once, and only with the token from the environment. */
ehrRoutes.post('/auth/bootstrap', async (c) => {
  const b = await readBody(c)
  const expected = c.env.EHR_BOOTSTRAP_TOKEN
  if (!expected || expected.length < 20 || (await sha256(String(b.token ?? ''))) !== (await sha256(expected))) {
    throw new ApiError(403, 'forbidden', 'Setup token missing or wrong.')
  }
  if (await c.env.DB.prepare('SELECT 1 FROM ehr_facilities').first()) throw new ApiError(409, 'already_set_up', 'Setup was already done.')
  const country = must(b, 'country', 2).toUpperCase()
  if (!/^[A-Z]{2}$/.test(country)) throw bad('country must be a two-letter code, for example EG, DE or AE.')
  // Fixed id: two setup calls at the same moment cannot both succeed.
  const facility = 'facility-1', staff = uuid()
  await commit(c.env.DB, [
    insert(c, 'ehr_facilities', {
      id: facility, name: must(b, 'facilityName'), license_no: text(b, 'facilityLicense', 60), country,
      hie: b.hie ? oneOf(b, 'hie', ['nabidh'] as const) : null, created_at: now(),
    }),
    insert(c, 'ehr_staff', { id: staff, facility_id: facility, email: emailField(b), name: must(b, 'name'), role: 'admin', password_hash: await hashPassword(password(b, 'password')), created_at: now() }),
  ], { facilityId: facility, staffId: staff, staffRole: 'admin', action: 'create', resource: 'facility', resourceId: facility, requestId: c.get('requestId') })
  await startSession(c, staff, 1)
  return ok(c, { id: staff }, 201)
})

ehrRoutes.post('/auth/login', async (c) => {
  const b = await readBody(c)
  const s = await c.env.DB.prepare('SELECT * FROM ehr_staff WHERE email = ?').bind(String(b.email ?? '').trim()).first<Row>()
  const locked = !!s?.locked_until && s.locked_until > now()
  const valid = await checkPassword(String(b.password ?? '').slice(0, 200), s?.password_hash ?? DUMMY_HASH)
  const good = !!s && !!s.active && !locked && valid
  if (s) {
    const fails = s.failed_logins + 1
    // Atomic counter, so parallel guesses all count. Ten misses lock for 15 minutes.
    const update = good
      ? c.env.DB.prepare('UPDATE ehr_staff SET failed_logins = 0, locked_until = NULL WHERE id = ?').bind(s.id)
      : c.env.DB.prepare(
          `UPDATE ehr_staff SET locked_until = CASE WHEN failed_logins + 1 >= 10 THEN ? ELSE locked_until END,
           failed_logins = CASE WHEN failed_logins + 1 >= 10 THEN 0 ELSE failed_logins + 1 END WHERE id = ?`,
        ).bind(new Date(Date.now() + 15 * 60_000).toISOString(), s.id)
    await commit(c.env.DB, locked ? [] : [update], {
      facilityId: s.facility_id, staffId: s.id, staffRole: s.role, action: good ? 'login' : 'login_failed', resource: 'session',
      ip: c.req.header('CF-Connecting-IP'), requestId: c.get('requestId'), detail: good ? null : locked ? 'locked' : `attempt ${fails}`,
    })
  }
  if (!good) throw new ApiError(401, 'login_failed', 'Email or password is wrong, or the account is locked for a few minutes.')
  await startSession(c, s!.id, s!.token_version)
  return ok(c, { id: s!.id })
})

ehrRoutes.post('/auth/logout', async (c) => {
  // Ends every session of this account, so a copied cookie stops working too.
  await commit(c.env.DB, [c.env.DB.prepare('UPDATE ehr_staff SET token_version = token_version + 1 WHERE id = ?').bind(c.get('staff').id)], entry(c, 'logout', 'session'))
  deleteCookie(c, 'ehr_session', { path: '/api/ehr', secure: true })
  return ok(c, null)
})

ehrRoutes.get('/auth/me', async (c) => {
  const s = c.get('staff')
  const permissions = (['patient:write', 'clinical:read', 'clinical:write', 'prescribe', 'order', 'break_glass', 'staff:manage', 'audit:read', 'audit:review', 'hie:read', 'patient:read'] as const).filter((p) => can(s.role, p))
  const open = can(s.role, 'audit:review')
    ? await c.env.DB.prepare('SELECT COUNT(*) AS n FROM ehr_break_glass b JOIN ehr_patients p ON p.id = b.patient_id WHERE p.facility_id = ? AND b.reviewed_at IS NULL').bind(s.facility_id).first<Row>()
    : null
  return ok(c, { emergenciesToReview: open?.n ?? 0, id: s.id, name: s.name, role: s.role, facility: s.facility_name, country: s.country, hie: s.hie, permissions })
})

ehrRoutes.post('/auth/password', async (c) => {
  const b = await readBody(c)
  const s = (await c.env.DB.prepare('SELECT * FROM ehr_staff WHERE id = ?').bind(c.get('staff').id).first<Row>())!
  if (!(await checkPassword(String(b.current ?? '').slice(0, 200), s.password_hash))) throw new ApiError(403, 'login_failed', 'The current password is wrong.')
  await commit(c.env.DB, [
    c.env.DB.prepare('UPDATE ehr_staff SET password_hash = ?, token_version = token_version + 1 WHERE id = ?').bind(await hashPassword(password(b, 'next')), s.id),
  ], entry(c, 'change_password', 'staff', { resourceId: s.id }))
  await startSession(c, s.id, s.token_version + 1)
  return ok(c, null)
})

// --- Staff --------------------------------------------------------------------------

ehrRoutes.get('/staff', async (c) => {
  // Everyone signed in needs the clinician list to open a visit.
  const rows = await all(c, 'SELECT id, name, role, license_no, active, email FROM ehr_staff WHERE facility_id = ? ORDER BY name', c.get('staff').facility_id)
  return ok(c, can(c.get('staff').role, 'staff:manage') ? rows : rows.filter((r) => r.active).map(({ id, name, role }) => ({ id, name, role })))
})

ehrRoutes.post('/staff', async (c) => {
  need(c, 'staff:manage')
  const b = await readBody(c)
  const email = emailField(b)
  if (await c.env.DB.prepare('SELECT 1 FROM ehr_staff WHERE email = ?').bind(email).first()) throw new ApiError(409, 'exists', 'That email is already used.')
  const id = uuid(), role = oneOf(b, 'role', ROLES)
  const license_no = text(b, 'licenseNo', 60)
  if (role === 'physician' && !license_no) throw bad('licenseNo is required for physicians.')
  await commit(c.env.DB, [insert(c, 'ehr_staff', {
    id, facility_id: c.get('staff').facility_id, email, name: must(b, 'name'), role, license_no, password_hash: await hashPassword(password(b, 'password')), created_at: now(),
  })], entry(c, 'create', 'staff', { resourceId: id, detail: role }))
  return ok(c, { id }, 201)
})

ehrRoutes.post('/staff/:id/active', async (c) => {
  need(c, 'staff:manage')
  const b = await readBody(c), id = c.req.param('id')
  if (typeof b.active !== 'boolean') throw bad('active must be true or false.')
  if (id === c.get('staff').id) throw bad('You cannot deactivate your own account.')
  const target = await c.env.DB.prepare('SELECT 1 FROM ehr_staff WHERE id = ? AND facility_id = ?').bind(id, c.get('staff').facility_id).first()
  if (!target) throw new ApiError(404, 'not_found', 'Staff member not found.')
  await commit(c.env.DB, [c.env.DB.prepare('UPDATE ehr_staff SET active = ?, token_version = token_version + 1 WHERE id = ?').bind(b.active ? 1 : 0, id)],
    entry(c, b.active ? 'activate' : 'deactivate', 'staff', { resourceId: id }))
  return ok(c, null)
})

// --- Patients -------------------------------------------------------------------------

const PATIENT_LIST = 'id, mrn, given_name, middle_name, family_name, birth_date, sex, phone, restricted, vip'

ehrRoutes.get('/patients', async (c) => {
  need(c, 'patient:read')
  const f = c.get('staff').facility_id
  const q = (c.req.query('q') ?? '').trim().slice(0, 100)
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  const rows = q
    ? await all(c, `SELECT ${PATIENT_LIST} FROM ehr_patients p WHERE facility_id = ?1 AND (
         mrn LIKE ?2 ESCAPE '\\' OR given_name || ' ' || family_name LIKE ?2 ESCAPE '\\' OR family_name || ' ' || given_name LIKE ?2 ESCAPE '\\'
         OR birth_date = ?3 OR EXISTS (SELECT 1 FROM ehr_identifiers i WHERE i.patient_id = p.id AND i.value = ?4))
         ORDER BY family_name, given_name LIMIT 50`, f, like, q, q.toUpperCase().replace(/[\s-]/g, ''))
    : await all(c, `SELECT ${PATIENT_LIST} FROM ehr_patients WHERE facility_id = ? ORDER BY updated_at DESC LIMIT 50`, f)
  await commit(c.env.DB, [], entry(c, 'search', 'patient', { detail: `${rows.length} results` }))
  return ok(c, rows)
})

function demographics(b: Row): Row {
  const email = text(b, 'email')
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('email is not valid.')
  const nationality = text(b, 'nationality', 2)?.toUpperCase() ?? null
  if (nationality && !/^[A-Z]{2}$/.test(nationality)) throw bad('nationality must be a two-letter country code.')
  return {
    given_name: must(b, 'givenName', 100), middle_name: text(b, 'middleName', 100), family_name: must(b, 'familyName', 100),
    birth_date: dateField(b, 'birthDate', true), sex: oneOf(b, 'sex', ['male', 'female', 'other', 'unknown'] as const),
    nationality, phone: text(b, 'phone', 40), email, address: text(b, 'address', 300),
    language: oneOf(b, 'language', ['en', 'de', 'ar', 'fr'] as const, 'en'),
    emergency_name: text(b, 'emergencyName'), emergency_phone: text(b, 'emergencyPhone', 40),
  }
}
function identifiers(b: Row): { type: IdentifierType; value: string }[] {
  const given = b.identifiers ?? []
  if (!Array.isArray(given) || given.length > 8) throw bad('identifiers must be a list.')
  return given.map((i: Row) => {
    const type = oneOf(i ?? {}, 'type', IDENTIFIER_TYPES)
    const value = normaliseIdentifier(type, must(i, 'value', 40))
    if (!value) throw bad(`The ${type.replace(/_/g, ' ')} number has the wrong format.`)
    return { type, value }
  })
}

ehrRoutes.post('/patients', async (c) => {
  need(c, 'patient:write')
  const b = await readBody(c), s = c.get('staff')
  const d = demographics(b), ids = identifiers(b)
  for (const i of ids) {
    const hit = await c.env.DB.prepare('SELECT patient_id FROM ehr_identifiers WHERE facility_id = ? AND type = ? AND value = ?').bind(s.facility_id, i.type, i.value).first<Row>()
    if (hit) throw new ApiError(409, 'duplicate_identifier', 'A patient with this ID number is already registered.', { patientId: hit.patient_id })
  }
  if (b.confirmNotDuplicate !== true) {
    const similar = await all(c, `SELECT ${PATIENT_LIST} FROM ehr_patients WHERE facility_id = ? AND birth_date = ?
      AND (lower(family_name) = lower(?) OR lower(given_name) = lower(?)) LIMIT 5`, s.facility_id, d.birth_date, d.family_name, d.given_name)
    if (similar.length) throw new ApiError(409, 'possible_duplicate', 'A similar patient with the same birth date exists.', { similar })
  }
  const id = uuid()
  // Random, so an MRN does not reveal patient numbers. The unique index catches a collision.
  const mrn = `GS${String(crypto.getRandomValues(new Uint32Array(1))[0] % 100_000_000).padStart(8, '0')}`
  await commit(c.env.DB, [
    insert(c, 'ehr_patients', { id, facility_id: s.facility_id, mrn, ...d, created_by: s.id, created_at: now(), updated_at: now() }),
    ...ids.map((i) => insert(c, 'ehr_identifiers', { facility_id: s.facility_id, patient_id: id, ...i })),
  ], entry(c, 'create', 'patient', { resourceId: id, patientId: id }))
  return ok(c, { id, mrn }, 201)
})

ehrRoutes.put('/patients/:id', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'patient:write')
  const b = await readBody(c), s = c.get('staff')
  const d: Row = { ...demographics(b), updated_at: now() }
  const ids = b.identifiers === undefined ? null : identifiers(b)
  for (const i of ids ?? []) {
    const hit = await c.env.DB.prepare('SELECT patient_id FROM ehr_identifiers WHERE facility_id = ? AND type = ? AND value = ? AND patient_id <> ?').bind(s.facility_id, i.type, i.value, a.p.id).first<Row>()
    if (hit) throw new ApiError(409, 'duplicate_identifier', 'Another patient already has this ID number.')
  }
  const changed = Object.keys(d).filter((k) => k !== 'updated_at' && (d[k] ?? null) !== a.p[k])
  await save(c, a, [
    c.env.DB.prepare(`UPDATE ehr_patients SET ${Object.keys(d).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...Object.values(d).map((v) => v ?? null), a.p.id),
    ...(ids ? [
      c.env.DB.prepare('DELETE FROM ehr_identifiers WHERE patient_id = ?').bind(a.p.id),
      ...ids.map((i) => insert(c, 'ehr_identifiers', { facility_id: s.facility_id, patient_id: a.p.id, ...i })),
    ] : []),
  ], 'update', 'patient', a.p.id, [...changed, ...(ids ? ['identifiers'] : [])].join(',') || 'no change')
  return ok(c, null)
})

ehrRoutes.get('/patients/:id', async (c) => {
  const clinical = can(c.get('staff').role, 'clinical:read')
  const a = await openPatient(c, c.req.param('id'), clinical ? 'clinical:read' : 'patient:read')
  const id = a.p.id, me = c.get('staff').id
  const ids = await all(c, 'SELECT type, value FROM ehr_identifiers WHERE patient_id = ?', id)
  const encounters = await all(c, 'SELECT e.*, s.name AS clinician FROM ehr_encounters e JOIN ehr_staff s ON s.id = e.clinician_id WHERE patient_id = ? ORDER BY started_at DESC', id)
  const consents = await all(c, 'SELECT n.*, s.name AS recorded_by_name FROM ehr_consents n JOIN ehr_staff s ON s.id = n.recorded_by WHERE patient_id = ? ORDER BY recorded_at DESC', id)

  const coverages = await all(c, 'SELECT * FROM ehr_coverages WHERE patient_id = ? AND withdrawn_at IS NULL ORDER BY recorded_at DESC', id)

  let chart: Row = {}
  if (clinical) {
    const [allergies, problems, prescriptions, orders, observations, notes, devices, history, immunizations, procedures] = await Promise.all([
      all(c, 'SELECT * FROM ehr_allergies WHERE patient_id = ? AND withdrawn_at IS NULL ORDER BY recorded_at DESC', id),
      all(c, 'SELECT * FROM ehr_problems WHERE patient_id = ? AND withdrawn_at IS NULL ORDER BY status, recorded_at DESC', id),
      all(c, 'SELECT r.*, s.name AS prescriber FROM ehr_prescriptions r JOIN ehr_staff s ON s.id = r.prescriber_id WHERE patient_id = ? ORDER BY r.status, prescribed_at DESC', id),
      all(c, 'SELECT o.*, s.name AS ordered_by_name FROM ehr_orders o JOIN ehr_staff s ON s.id = o.ordered_by WHERE patient_id = ? ORDER BY ordered_at DESC', id),
      all(c, 'SELECT * FROM ehr_observations WHERE patient_id = ? ORDER BY recorded_at DESC LIMIT 400', id),
      all(c, 'SELECT n.*, s.name AS author FROM ehr_notes n JOIN ehr_staff s ON s.id = n.author_id WHERE patient_id = ? ORDER BY created_at DESC', id),
      all(c, 'SELECT * FROM ehr_devices WHERE patient_id = ? ORDER BY used_on DESC', id),
      all(c, 'SELECT * FROM ehr_history WHERE patient_id = ? AND withdrawn_at IS NULL ORDER BY kind, recorded_at DESC', id),
      all(c, 'SELECT * FROM ehr_immunizations WHERE patient_id = ? AND withdrawn_at IS NULL ORDER BY occurred_on DESC', id),
      all(c, 'SELECT * FROM ehr_procedures WHERE patient_id = ? AND withdrawn_at IS NULL ORDER BY performed_on DESC', id),
    ])
    chart = {
      allergies, problems, observations, devices, history, immunizations, procedures,
      prescriptions: prescriptions.map((r) => ({ ...r, alerts: JSON.parse(r.alerts) })), orders,
      // Psychotherapy notes and other people's drafts: shown as existing, content withheld.
      notes: notes.map((n) => (n.author_id !== me && (n.type === 'psychotherapy' || n.status === 'draft') ? { ...n, body: null } : n)),
    }
  }
  await save(c, a, [], 'view', clinical ? 'chart' : 'demographics', id)
  return ok(c, { patient: a.p, identifiers: ids, encounters: clinical ? encounters : encounters.map(({ reason: _, ...e }) => e), consents, coverages, clinical, breakGlass: a.breakGlass, ...chart })
})

ehrRoutes.post('/patients/:id/break-glass', async (c) => {
  need(c, 'break_glass')
  const b = await readBody(c), s = c.get('staff')
  const reason = must(b, 'reason', 500)
  if (reason.length < 10) throw bad('Please describe the reason (at least 10 characters).')
  const p = await c.env.DB.prepare('SELECT * FROM ehr_patients WHERE id = ? AND facility_id = ?').bind(c.req.param('id'), s.facility_id).first<Row>()
  if (!p) throw new ApiError(404, 'not_found', 'Patient not found.')
  const id = uuid(), expires_at = new Date(Date.now() + 4 * 3600_000).toISOString()
  await save(c, { p, breakGlass: true }, [insert(c, 'ehr_break_glass', { id, patient_id: p.id, staff_id: s.id, reason, created_at: now(), expires_at })], 'break_glass', 'patient', p.id, reason)
  return ok(c, { expiresAt: expires_at }, 201)
})

ehrRoutes.post('/patients/:id/privacy', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write')
  const b = await readBody(c)
  const vip = b.vip ?? !!a.p.vip
  if (typeof b.restricted !== 'boolean' || typeof b.hieOptOut !== 'boolean' || typeof vip !== 'boolean') throw bad('restricted, vip and hieOptOut must be true or false.')
  // A VIP record is always limited to the people providing care.
  const restricted = b.restricted || vip
  // Emergency access is temporary: it must not be turned into permanent access here.
  if (a.breakGlass) throw new ApiError(403, 'forbidden', 'Not possible with emergency access.')
  await save(c, a, [
    c.env.DB.prepare('UPDATE ehr_patients SET restricted = ?, vip = ?, hie_opt_out = ?, updated_at = ? WHERE id = ?').bind(restricted ? 1 : 0, vip ? 1 : 0, b.hieOptOut ? 1 : 0, now(), a.p.id),
    // Whoever restricts the record keeps access to it.
    c.env.DB.prepare('INSERT OR IGNORE INTO ehr_care_team (patient_id, staff_id) VALUES (?, ?)').bind(a.p.id, c.get('staff').id),
    // Drafts made before the flag was set have never been sent, and now must not be.
    ...(vip ? [c.env.DB.prepare('DELETE FROM ehr_hie_messages WHERE patient_id = ?').bind(a.p.id)] : []),
  ], 'update', 'privacy', a.p.id, `restricted=${restricted} vip=${vip} hie_opt_out=${b.hieOptOut}`)
  return ok(c, null)
})

ehrRoutes.post('/patients/:id/care-team', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write')
  if (a.breakGlass) throw new ApiError(403, 'forbidden', 'Not possible with emergency access.')
  const staffId = must(await readBody(c), 'staffId', 40)
  const colleague = await c.env.DB.prepare("SELECT 1 FROM ehr_staff WHERE id = ? AND facility_id = ? AND active = 1 AND role IN ('physician','nurse')").bind(staffId, c.get('staff').facility_id).first()
  if (!colleague) throw bad('Choose an active physician or nurse.')
  await save(c, a, [c.env.DB.prepare('INSERT OR IGNORE INTO ehr_care_team (patient_id, staff_id) VALUES (?, ?)').bind(a.p.id, staffId)], 'add', 'care_team', staffId)
  return ok(c, null, 201)
})

const CONSENT_METHODS = ['written', 'electronic', 'verbal'] as const
ehrRoutes.post('/patients/:id/consents', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'patient:write')
  const b = await readBody(c), id = uuid()
  const type = oneOf(b, 'type', ['treatment', 'telehealth', 'procedure', 'photography', 'recording', 'cross_border_sharing', 'marketing'] as const)
  const status = oneOf(b, 'status', ['granted', 'withdrawn'] as const)
  await save(c, a, [insert(c, 'ehr_consents', {
    id, patient_id: a.p.id, type, status, method: oneOf(b, 'method', CONSENT_METHODS), detail: text(b, 'detail', 500), recorded_by: c.get('staff').id, recorded_at: now(),
  })], 'create', 'consent', id, `${type} ${status}`)
  return ok(c, { id }, 201)
})

// --- Visits -----------------------------------------------------------------------------

ehrRoutes.post('/patients/:id/encounters', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'patient:write')
  const b = await readBody(c), s = c.get('staff'), id = uuid()
  const type = oneOf(b, 'type', ['outpatient', 'telehealth', 'inpatient', 'procedure', 'follow_up'] as const)
  const clinician = await c.env.DB.prepare("SELECT id FROM ehr_staff WHERE id = ? AND facility_id = ? AND active = 1 AND role IN ('physician','nurse')")
    .bind(must(b, 'clinicianId', 40), s.facility_id).first<Row>()
  if (!clinician) throw bad('Choose an active physician or nurse.')
  if (a.p.restricted) {
    // Otherwise anyone could put themselves on the care team by opening a visit.
    const member = await c.env.DB.prepare('SELECT 1 FROM ehr_care_team WHERE patient_id = ? AND staff_id = ?').bind(a.p.id, clinician.id).first()
    if (!member) throw new ApiError(403, 'restricted', 'This record is restricted. The clinician must already be on the care team.')
  }
  if (type === 'telehealth' && b.consentConfirmed !== true) throw new ApiError(409, 'consent_required', 'Telehealth needs the patient\'s consent and an identity check for every visit.')
  const e = { id, patient_id: a.p.id, clinician_id: clinician.id, type, reason: must(b, 'reason', 300), started_at: now(), status: 'open' }
  await save(c, a, [
    insert(c, 'ehr_encounters', e),
    c.env.DB.prepare('INSERT OR IGNORE INTO ehr_care_team (patient_id, staff_id) VALUES (?, ?)').bind(a.p.id, clinician.id),
    ...(type === 'telehealth' ? [insert(c, 'ehr_consents', {
      id: uuid(), patient_id: a.p.id, encounter_id: id, type: 'telehealth', status: 'granted', method: oneOf(b, 'consentMethod', CONSENT_METHODS, 'verbal'),
      detail: 'Identity checked, consent given for this visit', recorded_by: s.id, recorded_at: now(),
    })] : []),
    ...(await hieDraft(c, a.p, 'ADT^A04', e)),
  ], 'create', 'encounter', id, type)
  return ok(c, { id }, 201)
})

ehrRoutes.post('/encounters/:id/finish', async (c) => {
  const { row: e, access } = await openVia(c, 'ehr_encounters', 'clinical:write')
  if (e.status !== 'open') throw new ApiError(409, 'visit_closed', 'That visit is already finished.')
  const drafts = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM ehr_notes WHERE encounter_id = ? AND status = 'draft'").bind(e.id).first<Row>()
  if (drafts!.n > 0) throw new ApiError(409, 'unsigned_notes', 'Sign all notes of this visit first.')
  const ended_at = now()
  await save(c, access, [
    c.env.DB.prepare("UPDATE ehr_encounters SET status = 'finished', ended_at = ? WHERE id = ? AND status = 'open'").bind(ended_at, e.id),
    ...(await hieDraft(c, access.p, 'ADT^A03', { ...e, ended_at })),
  ], 'finish', 'encounter', e.id)
  return ok(c, null)
})

// --- Allergies, problems, vitals -----------------------------------------------------------

ehrRoutes.post('/patients/:id/allergies', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write')
  const b = await readBody(c), id = uuid()
  if (b.noneKnown === true) {
    // Conditional, so a "none known" can never overwrite a recorded allergy.
    const [r] = await save(c, a, [c.env.DB.prepare(
      "UPDATE ehr_patients SET allergy_status = 'none_known', updated_at = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM ehr_allergies WHERE patient_id = ? AND withdrawn_at IS NULL)",
    ).bind(now(), a.p.id, a.p.id)], 'update', 'allergy_status', a.p.id, 'none known')
    if (!r.meta.changes) throw new ApiError(409, 'has_allergies', 'This patient has recorded allergies.')
    return ok(c, null)
  }
  await save(c, a, [
    insert(c, 'ehr_allergies', {
      id, patient_id: a.p.id, substance: must(b, 'substance'), reaction: text(b, 'reaction'),
      severity: oneOf(b, 'severity', ['mild', 'moderate', 'severe', 'unknown'] as const, 'unknown'), recorded_by: c.get('staff').id, recorded_at: now(),
    }),
    c.env.DB.prepare("UPDATE ehr_patients SET allergy_status = 'recorded', updated_at = ? WHERE id = ?").bind(now(), a.p.id),
  ], 'create', 'allergy', id)
  return ok(c, { id }, 201)
})

ehrRoutes.post('/patients/:id/problems', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write')
  const b = await readBody(c), id = uuid(), e = await encounterOf(c, a.p.id, b)
  const icd10 = must(b, 'icd10', 10).toUpperCase()
  if (!isIcd10(icd10)) throw bad('icd10 is not a valid ICD-10 code, for example E66.01.')
  await save(c, a, [insert(c, 'ehr_problems', {
    id, patient_id: a.p.id, encounter_id: e?.id, icd10, description: must(b, 'description', 300), onset_date: dateField(b, 'onsetDate'), recorded_by: c.get('staff').id, recorded_at: now(),
  })], 'create', 'problem', id, icd10)
  return ok(c, { id }, 201)
})

ehrRoutes.post('/problems/:id/resolve', async (c) => {
  const { row, access } = await openVia(c, 'ehr_problems', 'clinical:write')
  if (row.status !== 'active' || row.withdrawn_at) throw new ApiError(409, 'not_active', 'This diagnosis is not active.')
  await save(c, access, [c.env.DB.prepare("UPDATE ehr_problems SET status = 'resolved' WHERE id = ?").bind(row.id)], 'resolve', 'problem', row.id)
  return ok(c, null)
})

// --- History, vaccinations, procedures, insurance ------------------------------------------

ehrRoutes.post('/patients/:id/history', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write')
  const b = await readBody(c), id = uuid(), icd10 = text(b, 'icd10', 10)?.toUpperCase() ?? null
  if (icd10 && !isIcd10(icd10)) throw bad('icd10 is not a valid ICD-10 code, for example E11.9.')
  await save(c, a, [insert(c, 'ehr_history', {
    id, patient_id: a.p.id, kind: oneOf(b, 'kind', ['family', 'social'] as const), topic: must(b, 'topic', 100), detail: must(b, 'detail', 500), icd10, recorded_by: c.get('staff').id, recorded_at: now(),
  })], 'create', 'history', id)
  return ok(c, { id }, 201)
})

ehrRoutes.post('/patients/:id/immunizations', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write')
  const b = await readBody(c), id = uuid(), e = await encounterOf(c, a.p.id, b)
  const cvx = text(b, 'cvx', 4)
  if (cvx && !/^\d{1,3}$/.test(cvx)) throw bad('cvx is a number with up to three digits.')
  const row = {
    id, patient_id: a.p.id, encounter_id: e?.id ?? null, vaccine: must(b, 'vaccine'), cvx, status: oneOf(b, 'status', ['given', 'refused'] as const, 'given'), occurred_on: dateField(b, 'occurredOn', true),
    given_here: b.givenHere === true ? 1 : 0, lot: text(b, 'lot', 80), manufacturer: text(b, 'manufacturer'), body_site: text(b, 'bodySite'), recorded_by: c.get('staff').id, recorded_at: now(),
  }
  if (row.given_here && row.status === 'given' && !row.lot) throw bad('lot is required for a vaccine given here.')
  await save(c, a, [insert(c, 'ehr_immunizations', row), ...(await hieDraft(c, a.p, 'VXU^V04', e, { immunization: row }))], 'create', 'immunization', id)
  return ok(c, { id }, 201)
})

ehrRoutes.post('/patients/:id/procedures', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write')
  const b = await readBody(c), id = uuid(), e = await encounterOf(c, a.p.id, b)
  const system = oneOf(b, 'codeSystem', ['cpt', 'cdt', 'ops', 'none'] as const, 'none'), code = text(b, 'code', 12)?.toUpperCase() ?? null
  if (!isProcedureCode(system, code)) throw bad(system === 'none' ? 'Choose the code system for this code.' : `That is not a valid ${system.toUpperCase()} code.`)
  await save(c, a, [insert(c, 'ehr_procedures', {
    id, patient_id: a.p.id, encounter_id: e?.id, code_system: system, code, description: must(b, 'description', 300), performed_on: dateField(b, 'performedOn', true), performer: text(b, 'performer'), recorded_by: c.get('staff').id, recorded_at: now(),
  })], 'create', 'procedure', id)
  return ok(c, { id }, 201)
})

ehrRoutes.post('/patients/:id/coverages', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'patient:write')
  const b = await readBody(c), id = uuid(), valid_from = dateField(b, 'validFrom'), valid_to = text(b, 'validTo', 10)
  if (valid_to && !isDate(valid_to)) throw bad('validTo must be a real date (YYYY-MM-DD).')
  if (valid_from && valid_to && valid_to < valid_from) throw bad('validTo is before validFrom.')
  await save(c, a, [insert(c, 'ehr_coverages', {
    id, patient_id: a.p.id, payer: must(b, 'payer'), payer_code: text(b, 'payerCode', 40), member_no: text(b, 'memberNo', 60), plan: text(b, 'plan'), valid_from, valid_to, recorded_by: c.get('staff').id, recorded_at: now(),
  })], 'create', 'coverage', id)
  return ok(c, { id }, 201)
})

/** Withdraws a wrong entry. The row and the reason stay in the database. */
const WITHDRAWABLE = {
  allergies: 'ehr_allergies', problems: 'ehr_problems', history: 'ehr_history', immunizations: 'ehr_immunizations', procedures: 'ehr_procedures', coverages: 'ehr_coverages',
} as const
for (const [path, table] of Object.entries(WITHDRAWABLE)) {
  ehrRoutes.post(`/${path}/:id/withdraw`, async (c) => {
    const { row, access } = await openVia(c, table, path === 'coverages' ? 'patient:write' : 'clinical:write')
    const reason = must(await readBody(c), 'reason', 300)
    if (row.withdrawn_at) throw new ApiError(409, 'withdrawn', 'Already withdrawn.')
    await save(c, access, [
      c.env.DB.prepare(`UPDATE ${table} SET withdrawn_at = ?, withdrawn_by = ?, withdrawn_reason = ? WHERE id = ? AND withdrawn_at IS NULL`).bind(now(), c.get('staff').id, reason, row.id),
      // Without a remaining allergy the status is open again and has to be asked anew.
      ...(path === 'allergies' ? [c.env.DB.prepare(
        "UPDATE ehr_patients SET allergy_status = 'unknown', updated_at = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM ehr_allergies WHERE patient_id = ? AND withdrawn_at IS NULL)",
      ).bind(now(), row.patient_id, row.patient_id)] : []),
    ], 'withdraw', path, row.id, reason)
    return ok(c, null)
  })
}

ehrRoutes.post('/patients/:id/vitals', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write')
  const b = await readBody(c), e = await encounterOf(c, a.p.id, b)
  const at = now(), set_id = uuid(), adult = ageOn(a.p.birth_date, at) >= 16
  const base = { patient_id: a.p.id, encounter_id: e?.id ?? null, category: 'vital', set_id, recorded_by: c.get('staff').id, recorded_at: at }
  const rows: Row[] = [], v: Record<string, number> = {}
  for (const [key, spec] of Object.entries(VITALS)) {
    if (b[key] === undefined || b[key] === null || b[key] === '') continue
    const n = typeof b[key] === 'number' ? b[key] : Number(String(b[key]).replace(',', '.'))
    if (!Number.isFinite(n) || n < spec.plausible[0] || n > spec.plausible[1]) throw bad(`${spec.label} must be between ${spec.plausible[0]} and ${spec.plausible[1]} ${spec.unit}.`)
    v[key] = n
    const flag = adult && spec.normal ? (n < spec.normal[0] ? 'low' : n > spec.normal[1] ? 'high' : null) : null
    rows.push({ id: uuid(), ...base, code: spec.code, label: spec.label, value: String(n), unit: spec.unit, ref_range: adult && spec.normal ? spec.normal.join('-') : null, flag })
  }
  if (!rows.length) throw bad('Enter at least one value.')
  if (v.systolic !== undefined && v.diastolic !== undefined && v.diastolic >= v.systolic) throw bad('Diastolic pressure must be lower than systolic.')
  if (v.weight && v.height) {
    rows.push({ id: uuid(), ...base, code: '39156-5', label: 'BMI', value: (v.weight / (v.height / 100) ** 2).toFixed(1), unit: 'kg/m2', flag: null })
  }
  const consciousness = b.consciousness ? oneOf(b, 'consciousness', CONSCIOUSNESS) : null
  if (consciousness) rows.push({ id: uuid(), ...base, code: 'local:acvpu', label: 'Consciousness (ACVPU)', value: consciousness, unit: null, flag: consciousness === 'alert' ? null : 'critical' })
  const hasOxygen = typeof b.onOxygen === 'boolean'
  if (hasOxygen) rows.push({ id: uuid(), ...base, code: 'local:oxygen', label: 'Supplemental oxygen', value: b.onOxygen ? 'yes' : 'no', unit: null, flag: null })

  // Only scored when every input is present. A partial score would look falsely safe.
  let score = null
  const complete = ['respiratoryRate', 'spo2', 'systolic', 'heartRate', 'temperature'].every((k) => v[k] !== undefined) && consciousness && hasOxygen
  if (adult && complete && b.pregnant !== true) {
    score = news2({ ...(v as any), onOxygen: b.onOxygen, consciousness: consciousness as Consciousness })
    rows.push({ id: uuid(), ...base, code: 'local:news2', label: 'NEWS2', value: String(score.score), unit: null, flag: score.risk === 'low' ? null : score.risk === 'high' ? 'critical' : 'abnormal' })
  }
  await save(c, a, [...rows.map((r) => insert(c, 'ehr_observations', r)), ...(await hieDraft(c, a.p, 'ORU^R01', e, { observations: rows.filter((r) => !r.code.startsWith('local:')) }))], 'create', 'vitals', set_id)
  return ok(c, { news2: score }, 201)
})

// --- Notes --------------------------------------------------------------------------------

const NOTE_TYPES = ['consultation', 'progress', 'operative', 'nursing', 'discharge', 'psychotherapy'] as const

ehrRoutes.post('/patients/:id/notes', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write')
  const b = await readBody(c), id = uuid(), e = await encounterOf(c, a.p.id, b), type = oneOf(b, 'type', NOTE_TYPES)
  await save(c, a, [insert(c, 'ehr_notes', { id, patient_id: a.p.id, encounter_id: e?.id, type, body: must(b, 'body', 50_000), author_id: c.get('staff').id, created_at: now(), updated_at: now() })], 'create', 'note', id, type)
  return ok(c, { id, version: 1 }, 201)
})

async function ownDraft(c: Ctx) {
  const r = await openVia(c, 'ehr_notes', 'clinical:write')
  if (r.row.author_id !== c.get('staff').id) throw new ApiError(403, 'forbidden', 'Only the author can change or sign this note.')
  if (r.row.status !== 'draft') throw new ApiError(409, 'signed', 'This note is signed. Add an addendum instead.')
  return r
}

ehrRoutes.put('/notes/:id', async (c) => {
  const { row: n, access } = await ownDraft(c)
  const b = await readBody(c)
  const [r] = await save(c, access, [
    c.env.DB.prepare("UPDATE ehr_notes SET body = ?, version = version + 1, updated_at = ? WHERE id = ? AND status = 'draft' AND version = ?").bind(must(b, 'body', 50_000), now(), n.id, Number(b.version)),
  ], 'update', 'note', n.id)
  if (!r.meta.changes) throw new ApiError(409, 'changed_elsewhere', 'This note was changed in another window. Reload before saving.')
  return ok(c, { version: n.version + 1 })
})

ehrRoutes.post('/notes/:id/sign', async (c) => {
  const { row: n, access } = await ownDraft(c)
  const b = await readBody(c), signed_at = now()
  // The version check makes sure that the text signed is the text the author saw.
  const [r] = await save(c, access, [
    c.env.DB.prepare("UPDATE ehr_notes SET status = 'signed', signed_at = ?, content_hash = ? WHERE id = ? AND status = 'draft' AND version = ?")
      .bind(signed_at, await sha256(JSON.stringify([n.id, n.author_id, signed_at, n.body])), n.id, n.version === Number(b.version) ? n.version : -1),
  ], 'sign', 'note', n.id)
  if (!r.meta.changes) throw new ApiError(409, 'changed_elsewhere', 'This note was changed in another window. Reload before signing.')
  return ok(c, { signedAt: signed_at })
})

ehrRoutes.post('/notes/:id/addendum', async (c) => {
  const { row: n, access } = await openVia(c, 'ehr_notes', 'clinical:write')
  if (n.status !== 'signed' || n.parent_id) throw new ApiError(409, 'not_signed', 'Addenda can only be added to a signed note.')
  if (n.type === 'psychotherapy' && n.author_id !== c.get('staff').id) throw new ApiError(403, 'forbidden', 'Only the author can add to this note.')
  const b = await readBody(c), id = uuid(), at = now(), body = must(b, 'body', 20_000), author_id = c.get('staff').id
  await save(c, access, [insert(c, 'ehr_notes', {
    // Addenda to psychotherapy notes keep that type, so they stay just as private.
    id, patient_id: n.patient_id, encounter_id: n.encounter_id, parent_id: n.id, type: n.type === 'psychotherapy' ? 'psychotherapy' : 'addendum', body, status: 'signed',
    author_id, created_at: at, updated_at: at, signed_at: at, content_hash: await sha256(JSON.stringify([id, author_id, at, body])),
  })], 'addendum', 'note', id)
  return ok(c, { id }, 201)
})

// --- Prescriptions -----------------------------------------------------------------------------

async function assess(c: Ctx, p: Row, b: Row) {
  const e = await encounterOf(c, p.id, b)
  const [allergies, activeDrugs] = await Promise.all([
    all(c, 'SELECT substance FROM ehr_allergies WHERE patient_id = ? AND withdrawn_at IS NULL', p.id),
    all(c, "SELECT drug_name FROM ehr_prescriptions WHERE patient_id = ? AND status = 'active'", p.id),
  ])
  return { e, ...checkPrescription({
    drugName: must(b, 'drugName'), controlled: b.controlled === true, allergyStatus: p.allergy_status,
    allergies: allergies as any, activeDrugs: activeDrugs as any, telehealth: e?.type === 'telehealth', country: c.get('staff').country,
  }) }
}

ehrRoutes.post('/patients/:id/prescriptions', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'prescribe')
  const b = await readBody(c), id = uuid()
  const { e, drug, controlled, alerts } = await assess(c, a.p, b)
  // Every prescription names its visit, so the telehealth rule cannot be skipped by leaving it out.
  if (!e) throw bad('Open a visit first. Prescriptions belong to a visit.')
  const days = b.durationDays === undefined || b.durationDays === null || b.durationDays === '' ? null : Number(b.durationDays)
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > 365)) throw bad('durationDays must be a whole number from 1 to 365.')
  const row = {
    id, patient_id: a.p.id, encounter_id: e.id, drug_name: must(b, 'drugName'), drug_key: drug?.id, drug_code: text(b, 'drugCode', 40), dose: must(b, 'dose', 100), route: must(b, 'route', 60),
    frequency: must(b, 'frequency', 100), duration_days: days, instructions: text(b, 'instructions', 500), controlled: controlled ? 1 : 0, alerts: JSON.stringify(alerts),
    override_reason: text(b, 'overrideReason', 500), prescriber_id: c.get('staff').id, prescribed_at: now(),
  }
  if (alerts.some((x) => x.level === 'block')) throw new ApiError(409, 'blocked', 'This prescription is not allowed.', { alerts })
  if (alerts.some((x) => x.level === 'override') && (row.override_reason?.length ?? 0) < 10) {
    throw new ApiError(409, 'safety_alert', 'Safety alerts need a documented reason (at least 10 characters).', { alerts })
  }
  await save(c, a, [insert(c, 'ehr_prescriptions', row)], 'create', 'prescription', id, alerts.some((x) => x.level === 'override') ? 'alert overridden' : undefined)
  return ok(c, { id, alerts }, 201)
})

ehrRoutes.post('/prescriptions/:id/stop', async (c) => {
  const { row, access } = await openVia(c, 'ehr_prescriptions', 'prescribe')
  const reason = must(await readBody(c), 'reason', 300)
  if (row.status !== 'active') throw new ApiError(409, 'stopped', 'Already stopped.')
  await save(c, access, [c.env.DB.prepare("UPDATE ehr_prescriptions SET status = 'stopped', stopped_at = ?, stop_reason = ? WHERE id = ? AND status = 'active'").bind(now(), reason, row.id)], 'stop', 'prescription', row.id)
  return ok(c, null)
})

// --- Orders and results ----------------------------------------------------------------------------

ehrRoutes.post('/patients/:id/orders', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'order')
  const b = await readBody(c), id = uuid(), e = await encounterOf(c, a.p.id, b)
  await save(c, a, [insert(c, 'ehr_orders', {
    id, patient_id: a.p.id, encounter_id: e?.id, category: oneOf(b, 'category', ['lab', 'imaging', 'procedure', 'referral'] as const), code: text(b, 'code', 40),
    description: must(b, 'description', 300), indication: text(b, 'indication', 300), priority: oneOf(b, 'priority', ['routine', 'urgent', 'stat'] as const, 'routine'),
    ordered_by: c.get('staff').id, ordered_at: now(),
  })], 'create', 'order', id)
  return ok(c, { id }, 201)
})

ehrRoutes.post('/orders/:id/result', async (c) => {
  const { row: o, access } = await openVia(c, 'ehr_orders', 'clinical:write')
  if (o.status !== 'ordered') throw new ApiError(409, 'resulted', 'This order already has a result.')
  const b = await readBody(c), at = now(), set_id = uuid(), report = text(b, 'report', 20_000)
  const values = b.values ?? []
  if (!Array.isArray(values) || values.length > 60) throw bad('values must be a list.')
  if (!values.length && !report) throw bad('Enter values or a report.')
  const rows: Row[] = values.map((v: Row) => {
    const loinc = text(v, 'loinc', 12)
    if (loinc && !/^\d{1,7}-\d$/.test(loinc)) throw bad('loinc is not a valid LOINC code, for example 718-7.')
    return {
      id: uuid(), patient_id: o.patient_id, encounter_id: o.encounter_id, order_id: o.id, category: 'lab', code: loinc ?? 'local:result', label: must(v, 'label'), value: must(v, 'value', 500),
      unit: text(v, 'unit', 30), ref_range: text(v, 'refRange', 60), flag: v.flag ? oneOf(v, 'flag', ['low', 'high', 'critical', 'abnormal'] as const) : null, set_id, recorded_by: c.get('staff').id, recorded_at: at,
    }
  })
  const critical = rows.some((r) => r.flag === 'critical') || b.critical === true
  // The first statement claims the order; the unique primary keys of the rest cannot clash.
  const encounter = o.encounter_id ? await c.env.DB.prepare('SELECT * FROM ehr_encounters WHERE id = ?').bind(o.encounter_id).first<Row>() : null
  await save(c, access, [
    c.env.DB.prepare("UPDATE ehr_orders SET status = 'resulted', report = ?, has_critical = ?, resulted_at = ? WHERE id = ? AND status = 'ordered'").bind(report, critical ? 1 : 0, at, o.id),
    ...rows.map((r) => insert(c, 'ehr_observations', r)),
    ...(rows.length ? await hieDraft(c, access.p, 'ORU^R01', encounter, { observations: rows }) : []),
  ], 'result', 'order', o.id, critical ? 'critical' : undefined)
  return ok(c, null, 201)
})

ehrRoutes.post('/orders/:id/review', async (c) => {
  const { row: o, access } = await openVia(c, 'ehr_orders', 'order')
  if (o.status !== 'resulted') throw new ApiError(409, 'not_resulted', 'There is no result waiting for review.')
  await save(c, access, [c.env.DB.prepare("UPDATE ehr_orders SET status = 'reviewed', reviewed_by = ?, reviewed_at = ? WHERE id = ? AND status = 'resulted'").bind(c.get('staff').id, now(), o.id)], 'review', 'order', o.id)
  return ok(c, null)
})

// --- Implants and batches ------------------------------------------------------------------------------

ehrRoutes.post('/patients/:id/devices', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write')
  const b = await readBody(c), id = uuid(), e = await encounterOf(c, a.p.id, b)
  await save(c, a, [insert(c, 'ehr_devices', {
    id, patient_id: a.p.id, encounter_id: e?.id, kind: oneOf(b, 'kind', ['implant', 'injectable', 'stapler', 'mesh', 'other'] as const), name: must(b, 'name'), manufacturer: must(b, 'manufacturer'),
    lot: must(b, 'lot', 80), serial: text(b, 'serial', 80), udi: text(b, 'udi'), body_site: text(b, 'bodySite'), used_on: dateField(b, 'usedOn', true), recorded_by: c.get('staff').id, recorded_at: now(),
  })], 'create', 'device', id)
  return ok(c, { id }, 201)
})

ehrRoutes.get('/devices/recall', async (c) => {
  need(c, 'clinical:read')
  const lot = (c.req.query('lot') ?? '').trim()
  if (!lot) throw bad('lot is required.')
  // A recall must find everyone, so restricted patients are listed too, for contact only.
  const rows = await all(c, `SELECT d.name, d.manufacturer, d.lot, d.serial, d.used_on, p.id AS patient_id, p.mrn, p.given_name, p.family_name, p.phone, p.email, p.language
    FROM ehr_devices d JOIN ehr_patients p ON p.id = d.patient_id WHERE p.facility_id = ? AND d.lot = ? ORDER BY d.used_on DESC`, c.get('staff').facility_id, lot)
  await commit(c.env.DB, [], entry(c, 'recall_search', 'device', { detail: `lot ${lot}: ${rows.length}` }))
  return ok(c, rows)
})

// --- Worklist --------------------------------------------------------------------------------------------

ehrRoutes.get('/worklist', async (c) => {
  need(c, 'clinical:read')
  const me = c.get('staff').id, who = 'p.id AS patient_id, p.mrn, p.given_name, p.family_name'
  const [results, notes, visits] = await Promise.all([
    all(c, `SELECT o.id, o.description, o.has_critical, o.resulted_at, ${who} FROM ehr_orders o JOIN ehr_patients p ON p.id = o.patient_id WHERE o.ordered_by = ? AND o.status = 'resulted' ORDER BY o.has_critical DESC, o.resulted_at`, me),
    all(c, `SELECT n.id, n.type, n.updated_at, ${who} FROM ehr_notes n JOIN ehr_patients p ON p.id = n.patient_id WHERE n.author_id = ? AND n.status = 'draft' ORDER BY n.updated_at`, me),
    all(c, `SELECT e.id, e.type, e.reason, e.started_at, ${who} FROM ehr_encounters e JOIN ehr_patients p ON p.id = e.patient_id WHERE e.clinician_id = ? AND e.status = 'open' ORDER BY e.started_at`, me),
  ])
  await commit(c.env.DB, [], entry(c, 'view', 'worklist'))
  return ok(c, { results, notes, visits })
})

// --- Exchange and audit -------------------------------------------------------------------------------------

ehrRoutes.get('/patients/:id/fhir', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:read')
  const id = a.p.id
  const get = (t: string) => all(c, `SELECT * FROM ${t} WHERE patient_id = ?`, id)
  const current = (t: string) => all(c, `SELECT * FROM ${t} WHERE patient_id = ? AND withdrawn_at IS NULL`, id)
  const [facility, identifiers, allergies, problems, encounters, observations, prescriptions, devices, history, immunizations, procedures, coverages] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM ehr_facilities WHERE id = ?').bind(a.p.facility_id).first<Row>(),
    get('ehr_identifiers'), current('ehr_allergies'), current('ehr_problems'), get('ehr_encounters'), get('ehr_observations'), get('ehr_prescriptions'), get('ehr_devices'),
    current('ehr_history'), current('ehr_immunizations'), current('ehr_procedures'), current('ehr_coverages'),
  ])
  await save(c, a, [], 'export', 'fhir_bundle', id)
  c.header('Content-Type', 'application/fhir+json')
  c.header('Content-Disposition', `attachment; filename="${a.p.mrn}.fhir.json"`)
  return c.body(JSON.stringify(toFhir({ facility: facility!, patient: a.p, identifiers, allergies, problems, encounters, observations, prescriptions, devices, history, immunizations, procedures, coverages }), null, 2))
})

ehrRoutes.get('/hie/messages', async (c) => {
  need(c, 'hie:read')
  const f = c.get('staff').facility_id
  // No payload here: this list is for checking completeness, not for reading charts.
  const rows = await all(c, 'SELECT m.id, m.message_type, m.status, m.issues, m.created_at, p.mrn FROM ehr_hie_messages m JOIN ehr_patients p ON p.id = m.patient_id WHERE m.facility_id = ? ORDER BY m.created_at DESC LIMIT 200', f)
  await commit(c.env.DB, [], entry(c, 'view', 'hie_messages'))
  return ok(c, rows.map((r) => ({ ...r, issues: JSON.parse(r.issues) })))
})

ehrRoutes.get('/audit', async (c) => {
  need(c, 'audit:read')
  const f = c.get('staff').facility_id, mrn = c.req.query('mrn')?.trim(), only = c.req.query('only') ?? ''
  const FILTERS: Record<string, string> = {
    '': '1', emergency: 'a.break_glass = 1', sensitive: 'a.sensitive = 1', denied: "a.action IN ('access_denied','login_failed')",
    outside_care: "a.action IN ('view','export') AND a.resource IN ('chart','fhir_bundle') AND NOT EXISTS (SELECT 1 FROM ehr_care_team t WHERE t.patient_id = a.patient_id AND t.staff_id = a.staff_id)",
  }
  if (!(only in FILTERS)) throw bad('Unknown filter.')
  const rows = await all(c, `SELECT a.seq, a.at, a.action, a.resource, a.break_glass, a.sensitive, a.detail, a.ip, a.staff_role, s.name AS staff, p.mrn
    FROM ehr_audit a LEFT JOIN ehr_staff s ON s.id = a.staff_id LEFT JOIN ehr_patients p ON p.id = a.patient_id
    WHERE a.facility_id = ?1 AND (?2 IS NULL OR p.mrn = ?2) AND (?3 IS NULL OR a.staff_id = ?3) AND ${FILTERS[only]} ORDER BY a.seq DESC LIMIT 300`, f, mrn || null, c.req.query('staffId') || null)
  await commit(c.env.DB, [], entry(c, 'view', 'audit_log'))
  return ok(c, rows)
})

ehrRoutes.get('/audit/emergencies', async (c) => {
  need(c, 'audit:read')
  const rows = await all(c, `SELECT b.id, b.reason, b.created_at, b.expires_at, b.reviewed_at, b.review_outcome, b.review_note, s.name AS staff, r.name AS reviewer, p.mrn,
    (SELECT COUNT(*) FROM ehr_audit a WHERE a.patient_id = b.patient_id AND a.staff_id = b.staff_id AND a.break_glass = 1 AND a.at BETWEEN b.created_at AND b.expires_at) AS actions
    FROM ehr_break_glass b JOIN ehr_patients p ON p.id = b.patient_id JOIN ehr_staff s ON s.id = b.staff_id LEFT JOIN ehr_staff r ON r.id = b.reviewed_by
    WHERE p.facility_id = ? ORDER BY b.reviewed_at IS NOT NULL, b.created_at DESC LIMIT 100`, c.get('staff').facility_id)
  await commit(c.env.DB, [], entry(c, 'view', 'emergency_access'))
  return ok(c, rows)
})

ehrRoutes.post('/audit/emergencies/:id/review', async (c) => {
  need(c, 'audit:review')
  const b = await readBody(c), s = c.get('staff')
  const g = await c.env.DB.prepare('SELECT b.* FROM ehr_break_glass b JOIN ehr_patients p ON p.id = b.patient_id WHERE b.id = ? AND p.facility_id = ?').bind(c.req.param('id'), s.facility_id).first<Row>()
  if (!g) throw new ApiError(404, 'not_found', 'Emergency access not found.')
  if (g.reviewed_at) throw new ApiError(409, 'reviewed', 'Already reviewed.')
  const outcome = oneOf(b, 'outcome', ['justified', 'not_justified'] as const)
  await commit(c.env.DB, [
    c.env.DB.prepare('UPDATE ehr_break_glass SET reviewed_by = ?, reviewed_at = ?, review_outcome = ?, review_note = ? WHERE id = ? AND reviewed_at IS NULL').bind(s.id, now(), outcome, must(b, 'note', 500), g.id),
  ], entry(c, 'review', 'emergency_access', { resourceId: g.id, patientId: g.patient_id, detail: outcome }))
  return ok(c, null)
})

ehrRoutes.get('/audit/verify', async (c) => {
  need(c, 'audit:read')
  return ok(c, await verifyChain(c.env.DB, c.get('staff').facility_id))
})
