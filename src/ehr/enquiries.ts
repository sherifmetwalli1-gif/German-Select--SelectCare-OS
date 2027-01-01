import { Hono } from 'hono'
import { commit } from './audit'
import { entry, need, openPatient, type Ctx, type Env } from './context'
import { all, ApiError, bad, emailField, insert, must, now, ok, oneOf, readBody, text, uuid, type Row } from './http'
import { can } from './rules'
import type { Vault } from './vault'
import { dayField, localAt } from '../platform/schedule'

/** People who ask before they are patients: from the website, by phone, at an event. Mounted by routes.ts behind the staff login. */
export const enquiryRoutes = new Hono<Env>()

export const TOPICS = ['surgery', 'weight', 'aesthetic', 'dental', 'checkup', 'retreat', 'second_opinion', 'other'] as const
export const LANGUAGES = ['de', 'en', 'ar', 'fr'] as const
const SOURCES = ['phone', 'email', 'message', 'person', 'event', 'recommendation', 'other'] as const
const REASONS = ['not_suitable', 'too_expensive', 'chose_another', 'no_answer', 'not_now', 'duplicate', 'other'] as const
const MONTHS_KEPT = 12

/** What both the website and the staff form write. */
export async function newEnquiry(v: Vault, facility: string, b: Row, more: Row): Promise<Row> {
  const id = uuid(), email = b.email ? emailField(b) : null, phone = text(b, 'phone', 40)
  if (!email && !phone) throw bad('Please give a phone number or an email address.')
  const plain = { name: must(b, 'name', 120), email, phone, country: text(b, 'country', 60), message: text(b, 'message', 2000) }
  return { id, facility_id: facility, topic: oneOf(b, 'topic', TOPICS), language: oneOf(b, 'language', LANGUAGES, 'de'), details: await v.seal('enquiry:' + id, JSON.stringify(plain)), created_at: now(), updated_at: now(), ...more }
}

/** Finished enquiries go after twelve months. What matters medically is in the patient record by then. */
export const purgeEnquiries = (db: D1Database) => {
  const limit = new Date(); limit.setUTCMonth(limit.getUTCMonth() - MONTHS_KEPT)
  return [
    db.prepare('DELETE FROM enquiry_notes WHERE enquiry_id IN (SELECT id FROM enquiries WHERE closed_at < ?)').bind(limit.toISOString()),
    db.prepare('DELETE FROM enquiries WHERE closed_at < ?').bind(limit.toISOString()),
  ]
}

const today = (c: Ctx) => localAt(c.get('staff').country).slice(0, 10)
const OPEN = "('new','contacted','booked')"
const show = async (c: Ctx, e: Row) => ({
  id: e.id, source: e.source, campaign: e.campaign, topic: e.topic, language: e.language, stage: e.stage, ownerId: e.owner_id, owner: e.owner ?? null, nextOn: e.next_on,
  createdAt: e.created_at, firstAnswerAt: e.first_answer_at, closeReason: e.close_reason, closedAt: e.closed_at, patientId: e.patient_id, version: e.updated_at,
  ...JSON.parse(await c.get('vault').open('enquiry:' + e.id, e.details)),
})
const SELECT = 'SELECT e.*, s.name AS owner FROM enquiries e LEFT JOIN ehr_staff s ON s.id = e.owner_id'

async function find(c: Ctx, open = false): Promise<Row> {
  need(c, 'patient:write')
  const e = await c.env.DB.prepare(`${SELECT} WHERE e.id = ? AND e.facility_id = ?`).bind(c.req.param('id'), c.get('staff').facility_id).first<Row>()
  if (!e) throw new ApiError(404, 'not_found', 'Not found.')
  if (open && e.closed_at) throw new ApiError(409, 'closed', 'This enquiry is closed.')
  return e
}
/** Writes only if nobody else changed the enquiry since it was read, by this request or by the screen that sends its version. */
async function change(c: Ctx, e: Row, version: unknown, set: Row, action: string, more: D1PreparedStatement[] = []) {
  const at = new Date(Math.max(Date.now(), Date.parse(e.updated_at) + 1)).toISOString(), keys = Object.keys(set)
  const claim = (!version || version === e.updated_at) && await c.env.DB.prepare('UPDATE enquiries SET updated_at = ? WHERE id = ? AND updated_at = ?').bind(at, e.id, e.updated_at).run()
  if (!claim || !claim.meta.changes) throw new ApiError(409, 'changed', 'Someone else has just changed this enquiry. Open it again.')
  await commit(c.env.DB, [...(keys.length ? [c.env.DB.prepare(`UPDATE enquiries SET ${keys.map((k) => k + ' = ?').join(', ')} WHERE id = ?`).bind(...Object.values(set).map((x) => x ?? null), e.id)] : []), ...more],
    entry(c, action, 'enquiry', { resourceId: e.id, ...(set.patient_id ? { patientId: set.patient_id } : {}), detail: set.stage ?? undefined }))
}
async function owner(c: Ctx, id: string | null): Promise<string | null> {
  if (!id) return null
  const s = await c.env.DB.prepare('SELECT role FROM ehr_staff WHERE id = ? AND facility_id = ? AND active = 1').bind(id, c.get('staff').facility_id).first<Row>()
  if (!s || !can(s.role, 'patient:write')) throw bad('This colleague cannot work on enquiries.')
  return id
}
function nextDay(c: Ctx, b: Row): string | null {
  if (!b.nextOn) return null
  const d = dayField(b, 'nextOn')
  if (d < today(c)) throw bad('The next contact is in the past.')
  return d
}

enquiryRoutes.get('/enquiries', async (c) => {
  need(c, 'patient:write')
  const which = oneOf({ show: c.req.query('show') }, 'show', ['due', 'later', 'closed'] as const, 'due'), day = today(c), f = c.get('staff').facility_id
  await c.env.DB.batch(purgeEnquiries(c.env.DB))
  const later = `e.stage <> 'new' AND e.next_on > ?`
  const rows = which === 'closed' ? await all(c, `${SELECT} WHERE e.facility_id = ? AND e.closed_at IS NOT NULL ORDER BY e.closed_at DESC LIMIT 200`, f)
    : await all(c, `${SELECT} WHERE e.facility_id = ? AND e.stage IN ${OPEN} AND ${which === 'later' ? later : `COALESCE(NOT (${later}), 1)`} ORDER BY e.stage = 'new' DESC, COALESCE(e.next_on, ''), e.created_at LIMIT 500`, f, day)
  await commit(c.env.DB, [], entry(c, 'view', 'enquiries', { detail: which }))
  return ok(c, { today: day, rows: await Promise.all(rows.map((e) => show(c, e))) })
})

/** Which way people come and what becomes of it. Numbers only, no names. */
enquiryRoutes.get('/enquiries/numbers', async (c) => {
  need(c, 'patient:write')
  const f = c.get('staff').facility_id, since = new Date(Date.now() - 90 * 86_400_000).toISOString()
  const rows = await all(c, `SELECT source, campaign, COUNT(*) AS n, SUM(stage = 'patient') AS patients, SUM(stage = 'closed') AS closed, SUM(stage = 'new') AS waiting FROM enquiries WHERE facility_id = ? AND created_at > ? GROUP BY source, campaign ORDER BY n DESC LIMIT 50`, f, since)
  const reasons = await all(c, "SELECT close_reason AS reason, COUNT(*) AS n FROM enquiries WHERE facility_id = ? AND created_at > ? AND stage = 'closed' GROUP BY close_reason ORDER BY n DESC", f, since)
  return ok(c, { days: 90, rows, reasons })
})

enquiryRoutes.get('/enquiries/:id', async (c) => {
  const e = await find(c), v = c.get('vault')
  const notes = await all(c, 'SELECT n.id, n.body, n.created_at, s.name FROM enquiry_notes n JOIN ehr_staff s ON s.id = n.created_by WHERE n.enquiry_id = ? ORDER BY n.created_at DESC', e.id)
  await commit(c.env.DB, [], entry(c, 'view', 'enquiry', { resourceId: e.id }))
  return ok(c, { ...(await show(c, e)), notes: await Promise.all(notes.map(async (n) => ({ at: n.created_at, by: n.name, body: await v.open('enquiry-note:' + n.id, n.body) }))) })
})

enquiryRoutes.post('/enquiries', async (c) => {
  need(c, 'patient:write')
  const b = await readBody(c), me = c.get('staff')
  const row = await newEnquiry(c.get('vault'), me.facility_id, b, { source: oneOf(b, 'source', SOURCES), owner_id: await owner(c, text(b, 'ownerId')), next_on: nextDay(c, b) })
  await commit(c.env.DB, [insert(c, 'enquiries', row)], entry(c, 'create', 'enquiry', { resourceId: row.id }))
  return ok(c, { id: row.id }, 201)
})

/** One step: what was said, how far it is, who goes on and when. */
enquiryRoutes.post('/enquiries/:id/step', async (c) => {
  const e = await find(c, true), b = await readBody(c), body = text(b, 'note', 2000), id = uuid()
  const stage = oneOf(b, 'stage', ['new', 'contacted', 'booked'] as const, e.stage), next = nextDay(c, b)
  if (stage !== 'new' && !next) throw bad('Say when to get in touch again, or close the enquiry.')
  await change(c, e, b.version, { stage, owner_id: await owner(c, text(b, 'ownerId')), next_on: next, first_answer_at: e.first_answer_at ?? (stage === 'new' ? null : now()) }, 'update',
    body ? [insert(c, 'enquiry_notes', { id, enquiry_id: e.id, body: await c.get('vault').seal('enquiry-note:' + id, body), created_by: c.get('staff').id, created_at: now() })] : [])
  return ok(c, null)
})
enquiryRoutes.post('/enquiries/:id/close', async (c) => {
  const e = await find(c, true), b = await readBody(c)
  await change(c, e, b.version, { stage: 'closed', close_reason: oneOf(b, 'reason', REASONS), closed_at: now(), next_on: null }, 'close')
  return ok(c, null)
})
enquiryRoutes.post('/enquiries/:id/reopen', async (c) => {
  const e = await find(c), b = await readBody(c)
  if (e.stage !== 'closed') throw bad('Only a closed enquiry can be opened again.')
  await change(c, e, b.version, { stage: 'contacted', close_reason: null, closed_at: null, next_on: today(c) }, 'reopen')
  return ok(c, null)
})
/** Ends the enquiry with a patient record, a new or an existing one. The message goes nowhere by itself. */
enquiryRoutes.post('/enquiries/:id/patient', async (c) => {
  const e = await find(c, true), b = await readBody(c), a = await openPatient(c, must(b, 'patientId', 64), 'patient:write')
  await change(c, e, b.version, { stage: 'patient', patient_id: a.p.id, closed_at: now(), next_on: null, first_answer_at: e.first_answer_at ?? now() }, 'link')
  return ok(c, null)
})
/** Somebody asked us to forget them. Gone at once, only the log says that there was an enquiry. */
enquiryRoutes.post('/enquiries/:id/delete', async (c) => {
  const e = await find(c)
  await commit(c.env.DB, [c.env.DB.prepare('DELETE FROM enquiry_notes WHERE enquiry_id = ?').bind(e.id), c.env.DB.prepare('DELETE FROM enquiries WHERE id = ?').bind(e.id)], entry(c, 'delete', 'enquiry', { resourceId: e.id }))
  return ok(c, null)
})
