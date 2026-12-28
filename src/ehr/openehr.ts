import { commit } from './audit'
import { all, ApiError, now, uuid, type Row, type Secrets } from './http'
import { toOpenEhr } from './openehr-summary'
import { ask, openEhrServer } from './outside'

/**
 * Keeps an openEHR server (such as EHRbase) up to date with a summary of each chart. The server knows a random number
 * per patient, no name. VIP and restricted records and patients who object are never sent, and removed if they were.
 */
type Server = NonNullable<ReturnType<typeof openEhrServer>>
const NAMESPACE = 'global-select-ehr'
/** Changes that can alter the summary. Reading a chart or sending it is not one of them. */
const RELEVANT = ['allergy', 'allergy_status', 'problem', 'prescription', 'vitals', 'order', 'immunization', 'procedure', 'device', 'privacy', 'import', 'outside_medicine', 'allergies', 'problems', 'immunizations', 'procedures', 'medicines']
const LATEST = `(SELECT MAX(a.seq) FROM ehr_audit a WHERE a.patient_id = p.id AND a.resource IN (${RELEVANT.map((x) => `'${x}'`).join(',')}) AND a.action NOT IN ('view','export'))`

export const excluded = (p: Row) => (p.hie_opt_out ? 'opted_out' : p.vip ? 'vip' : p.restricted ? 'restricted' : null)

const call = (s: Server, method: string, path: string, body?: unknown, more: Record<string, string> = {}) =>
  ask(s.url + path, { method, headers: { Authorization: s.auth, Accept: 'application/json', 'Content-Type': 'application/json', Prefer: 'return=representation', ...more }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })

function refused(status: number): ApiError {
  if (status === 401 || status === 403) return new ApiError(502, 'openehr_login', 'The openEHR server refused our login.')
  if (status === 422 || status === 400) return new ApiError(502, 'openehr_content', 'The openEHR server refused the content. Is the template installed there?')
  return new ApiError(502, 'openehr_failed', 'The openEHR server could not store the summary.')
}

async function openEhrOf(s: Server, subject: string): Promise<string> {
  const status = {
    _type: 'EHR_STATUS', archetype_node_id: 'openEHR-EHR-EHR_STATUS.generic.v1', name: { _type: 'DV_TEXT', value: 'EHR status' }, is_modifiable: true, is_queryable: true,
    subject: { _type: 'PARTY_SELF', external_ref: { _type: 'PARTY_REF', namespace: NAMESPACE, type: 'PERSON', id: { _type: 'GENERIC_ID', value: subject, scheme: NAMESPACE } } },
  }
  let r = await call(s, 'POST', '/ehr', status)
  // Already there, for example because an earlier answer got lost.
  if (r.status === 409) r = await call(s, 'GET', `/ehr?subject_id=${subject}&subject_namespace=${NAMESPACE}`)
  const id = r.body?.ehr_id?.value
  if (r.status > 201 || typeof id !== 'string') throw refused(r.status)
  return id
}
/** "…::server::3" names one version, the part before "::" all of them. */
const object = (uid: string) => uid.split('::')[0]
async function newest(s: Server, ehr: string, uid: string): Promise<string | null> {
  const r = await call(s, 'GET', `/ehr/${ehr}/composition/${object(uid)}`)
  return r.status === 200 && typeof r.body?.uid?.value === 'string' ? r.body.uid.value : null
}

async function store(s: Server, ehr: string, uid: string | null, composition: unknown): Promise<string> {
  let r = uid ? await call(s, 'PUT', `/ehr/${ehr}/composition/${object(uid)}`, composition, { 'If-Match': `"${uid}"` }) : await call(s, 'POST', `/ehr/${ehr}/composition`, composition)
  if (uid && [404, 409, 412].includes(r.status)) {
    // Someone else wrote a version, or it was removed there: go on from what the server has.
    const latest = await newest(s, ehr, uid)
    r = latest ? await call(s, 'PUT', `/ehr/${ehr}/composition/${object(latest)}`, composition, { 'If-Match': `"${latest}"` }) : await call(s, 'POST', `/ehr/${ehr}/composition`, composition)
  }
  const id = r.body?.uid?.value
  if (r.status > 201 || typeof id !== 'string') throw refused(r.status)
  return id
}
async function remove(s: Server, ehr: string, uid: string) {
  let r = await call(s, 'DELETE', `/ehr/${ehr}/composition/${uid}`)
  if (r.status === 409 || r.status === 412) { const latest = await newest(s, ehr, uid); if (latest) r = await call(s, 'DELETE', `/ehr/${ehr}/composition/${latest}`) }
  if (![200, 204, 404].includes(r.status)) throw refused(r.status)
}

const digest = async (x: unknown) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(x))))].map((b) => b.toString(16).padStart(2, '0')).join('')

export interface Outcome { state: 'sent' | 'unchanged' | 'removed' | 'excluded'; uid: string | null }

/** Brings the server up to date for one patient. `who` is the person who asked, or nobody for the timer. */
export async function sync(env: Secrets, p: Row, who: { staffId?: string | null; staffRole?: string | null; ip?: string | null; requestId?: string | null } = {}): Promise<Outcome> {
  const s = openEhrServer(env), db = env.DB, c = { env: { DB: db } }
  if (!s) throw new ApiError(503, 'not_configured', 'No openEHR server is set up.')
  await db.prepare('INSERT INTO ehr_openehr (patient_id, subject) VALUES (?, ?) ON CONFLICT(patient_id) DO NOTHING').bind(p.id, uuid()).run()
  const o = (await db.prepare(`SELECT o.*, COALESCE(${LATEST}, 0) AS latest FROM ehr_openehr o JOIN ehr_patients p ON p.id = o.patient_id WHERE o.patient_id = ?`).bind(p.id).first<Row>())!
  const at = now(), log = (action: string, detail: string) => ({ facilityId: p.facility_id, action, resource: 'openehr', resourceId: p.id, patientId: p.id, sensitive: !!p.restricted, detail, ...who })
  const done = (uid: string | null, hash: string | null, ehr: string | null) =>
    db.prepare('UPDATE ehr_openehr SET ehr_id = ?, composition_uid = ?, content_hash = ?, audit_seq = ?, sent_at = ?, tried_at = ?, error = NULL WHERE patient_id = ?').bind(ehr, uid, hash, o.latest, at, at, p.id)
  try {
    if (excluded(p)) {
      if (!o.composition_uid) return { state: 'excluded', uid: null }
      await remove(s, o.ehr_id, o.composition_uid)
      await commit(db, [done(null, null, o.ehr_id)], log('withdraw', `removed from ${s.host}`))
      return { state: 'removed', uid: null }
    }
    const current = (t: string) => all(c, `SELECT * FROM ${t} WHERE patient_id = ? AND withdrawn_at IS NULL ORDER BY recorded_at, id`, p.id), get = (t: string, by: string) => all(c, `SELECT * FROM ${t} WHERE patient_id = ? ORDER BY ${by}, id`, p.id)
    const [facility, allergies, problems, immunizations, procedures, outsideMedicines, observations, prescriptions, devices] = await Promise.all([
      db.prepare('SELECT * FROM ehr_facilities WHERE id = ?').bind(p.facility_id).first<Row>(),
      current('ehr_allergies'), current('ehr_problems'), current('ehr_immunizations'), current('ehr_procedures'), current('ehr_outside_medicines'), get('ehr_observations', 'recorded_at'), get('ehr_prescriptions', 'prescribed_at'), get('ehr_devices', 'used_on'),
    ])
    const build = (time: string) => toOpenEhr({ facility: facility!, patient: p, allergies, problems, immunizations, procedures, outsideMedicines, observations, prescriptions, devices }, time)
    const hash = await digest(build('-'))
    if (o.composition_uid && o.content_hash === hash) { await done(o.composition_uid, hash, o.ehr_id).run(); return { state: 'unchanged', uid: o.composition_uid } }
    const ehr = o.ehr_id ?? await openEhrOf(s, o.subject)
    // Kept at once: if the next step fails, the next try uses the same record there.
    if (!o.ehr_id) await db.prepare('UPDATE ehr_openehr SET ehr_id = ? WHERE patient_id = ?').bind(ehr, p.id).run()
    const uid = await store(s, ehr, o.composition_uid, build(at))
    await commit(db, [done(uid, hash, ehr)], log('export', `summary to ${s.host}`))
    return { state: 'sent', uid }
  } catch (e) {
    await db.prepare('UPDATE ehr_openehr SET tried_at = ?, error = ? WHERE patient_id = ?').bind(at, e instanceof ApiError ? e.message : 'Unexpected error', p.id).run()
    throw e
  }
}

const DUE = `FROM ehr_patients p LEFT JOIN ehr_openehr o ON o.patient_id = p.id
  WHERE ((p.vip = 0 AND p.restricted = 0 AND p.hie_opt_out = 0 AND ${LATEST} > COALESCE(o.audit_seq, 0)) OR ((p.vip = 1 OR p.restricted = 1 OR p.hie_opt_out = 1) AND o.composition_uid IS NOT NULL))`

/** The timer's share: a few charts per round. After an error a chart waits an hour. */
export async function syncDue(env: Secrets, limit: number): Promise<{ openehr: number; openehrFailed: number }> {
  if (!openEhrServer(env)) return { openehr: 0, openehrFailed: 0 }
  const rows = await all({ env }, `SELECT p.* ${DUE} AND (o.error IS NULL OR o.tried_at < ?) ORDER BY o.tried_at LIMIT ?`, new Date(Date.now() - 3600_000).toISOString(), limit)
  let openehr = 0, openehrFailed = 0
  // One after the other. If the server is down, one failed try is enough for this round.
  for (const p of rows) { try { await sync(env, p); openehr++ } catch { openehrFailed++; break } }
  return { openehr, openehrFailed }
}
export async function openEhrStatus(env: Secrets, facility: string) {
  const s = openEhrServer(env)
  if (!s) return null
  const [due, x] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS n ${DUE} AND p.facility_id = ?`).bind(facility).first<Row>(),
    env.DB.prepare('SELECT COUNT(o.composition_uid) AS there, SUM(o.error IS NOT NULL) AS failed, MAX(o.sent_at) AS last FROM ehr_openehr o JOIN ehr_patients p ON p.id = o.patient_id WHERE p.facility_id = ?').bind(facility).first<Row>(),
  ])
  return { host: s.host, waiting: due?.n ?? 0, there: x?.there ?? 0, failed: x?.failed ?? 0, last: x?.last ?? null }
}
