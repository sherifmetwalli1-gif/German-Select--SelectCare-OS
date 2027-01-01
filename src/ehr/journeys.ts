import { Hono } from 'hono'
import { commit } from './audit'
import { entry, need, openPatient, save, type Ctx, type Env } from './context'
import { all, ApiError, bad, insert, must, now, ok, oneOf, readBody, text, uuid, type Row } from './http'
import { can } from './rules'
import type { Vault } from './vault'
import { addDays, dayField, localAt } from '../platform/schedule'

/** Organisation of a treatment stay, from the first plan to the way home. Nothing medical. Mounted by routes.ts behind the staff login. */
export const journeyRoutes = new Hono<Env>()

const STAGES = ['planning', 'offer', 'confirmed', 'travel', 'arrived', 'aftercare'] as const
const TRAVEL = { arrival: 200, departure: 200, hotel: 200, transfer: 200, companion: 200, contact: 200, message: 1000 } as const
const CURRENCIES = ['EUR', 'USD', 'GBP', 'AED', 'EGP', 'CHF'] as const
const SOON = 14, STALLED = 7

const today = (c: Ctx) => localAt(c.get('staff').country).slice(0, 10)
const showItem = async (v: Vault, i: Row) => ({ id: i.id, kind: i.kind, title: await v.open('journey-item:' + i.id, i.title), dueOn: i.due_on, amount: i.amount, currency: i.currency, forPatient: !!i.for_patient, status: i.status, doneAt: i.done_at })
const openDetails = async (v: Vault, j: Row): Promise<Row> => JSON.parse(await v.open('journey:' + j.id, j.details))

/** What the patient's own account shows: released journeys only, without notes, names of staff or internal items. */
export async function forPatient(db: D1Database, v: Vault, patientId: string) {
  const j = await db.prepare('SELECT * FROM journeys WHERE patient_id = ? AND visible = 1 AND closed_at IS NULL').bind(patientId).first<Row>()
  if (!j) return null
  const d = await openDetails(v, j), { results } = await db.prepare("SELECT * FROM journey_items WHERE journey_id = ? AND for_patient = 1 AND status <> 'dropped' ORDER BY status = 'done', COALESCE(due_on, '9999'), created_at").bind(j.id).all<Row>()
  return {
    stage: j.stage as string, arrivesOn: j.arrives_on, leavesOn: j.leaves_on, ...Object.fromEntries(Object.keys(TRAVEL).map((k) => [k, d[k] ?? null])),
    items: await Promise.all(results.map(async (i) => { const { kind, title, dueOn, amount, currency, status } = await showItem(v, i); return { kind, title, dueOn, amount, currency, done: status === 'done' } })),
  }
}

/** Why somebody should look at it now. Only dates and open points, no judgement about the patient. */
function attention(j: Row, items: Row[], day: string): string[] {
  const open = items.filter((i) => i.status === 'open'), late = (kind: string) => open.some((i) => i.kind === kind && i.due_on && i.due_on < day)
  const before = !['arrived', 'aftercare'].includes(j.stage)
  return [
    late('payment') && 'payment_late', late('document') && 'document_late', late('booking') && 'booking_late',
    before && j.arrives_on && j.arrives_on < day && 'arrival_passed',
    before && open.length > 0 && j.arrives_on && j.arrives_on >= day && j.arrives_on <= addDays(day, SOON) && 'arrives_soon',
    before && j.updated_at.slice(0, 10) < addDays(day, -STALLED) && 'stalled',
  ].filter((x): x is string => !!x)
}

journeyRoutes.get('/journeys', async (c) => {
  need(c, 'patient:write')
  const closed = oneOf({ show: c.req.query('show') }, 'show', ['open', 'closed'] as const, 'open') === 'closed', f = c.get('staff').facility_id, day = today(c)
  const rows = await all(c, `SELECT j.*, p.given_name, p.family_name, p.mrn, s.name AS owner FROM journeys j JOIN ehr_patients p ON p.id = j.patient_id LEFT JOIN ehr_staff s ON s.id = j.owner_id
    WHERE j.facility_id = ? AND j.closed_at IS ${closed ? 'NOT NULL ORDER BY j.closed_at DESC LIMIT 200' : "NULL ORDER BY COALESCE(j.arrives_on, '9999'), j.created_at LIMIT 500"}`, f)
  const items = closed ? [] : await all(c, "SELECT i.journey_id, i.kind, i.status, i.due_on FROM journey_items i JOIN journeys j ON j.id = i.journey_id WHERE j.facility_id = ? AND j.closed_at IS NULL AND i.status = 'open'", f)
  await commit(c.env.DB, [], entry(c, 'view', 'journeys', { detail: closed ? 'closed' : 'open' }))
  return ok(c, { today: day, rows: rows.map((j) => {
    const own = items.filter((i) => i.journey_id === j.id)
    return { patientId: j.patient_id, given_name: j.given_name, family_name: j.family_name, mrn: j.mrn, stage: j.stage, arrivesOn: j.arrives_on, leavesOn: j.leaves_on, owner: j.owner, open: own.length, closedAt: j.closed_at, attention: closed ? [] : attention(j, own, day) }
  }) })
})

journeyRoutes.get('/patients/:id/journey', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'patient:read'), v = c.get('vault'), day = today(c)
  const [js, connected] = await Promise.all([
    all(c, 'SELECT * FROM journeys WHERE patient_id = ? ORDER BY closed_at IS NOT NULL, created_at DESC', a.p.id), c.env.DB.prepare('SELECT 1 FROM portal_links WHERE patient_id = ?').bind(a.p.id).first(),
  ])
  const j = js.find((x) => !x.closed_at), items = j ? await all(c, "SELECT * FROM journey_items WHERE journey_id = ? AND status <> 'dropped' ORDER BY status = 'done', COALESCE(due_on, '9999'), created_at", j.id) : []
  await save(c, a, [], 'view', 'journey', j?.id ?? a.p.id)
  return ok(c, {
    today: day, connected: !!connected,
    journey: j ? { id: j.id, version: j.updated_at, stage: j.stage, arrivesOn: j.arrives_on, leavesOn: j.leaves_on, visible: !!j.visible, ownerId: j.owner_id, ...(await openDetails(v, j)), attention: attention(j, items, day), items: await Promise.all(items.map((i) => showItem(v, i))) } : null,
    earlier: await Promise.all(js.filter((x) => x.closed_at).map(async (x) => ({ stage: x.stage, arrivesOn: x.arrives_on, leavesOn: x.leaves_on, closedAt: x.closed_at, reason: x.close_reason ? await v.open('journey-reason:' + x.id, x.close_reason) : null }))),
  })
})

journeyRoutes.post('/patients/:id/journey', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'patient:write'), id = uuid(), at = now(), me = c.get('staff').id
  const row = { id, facility_id: a.p.facility_id, patient_id: a.p.id, details: await c.get('vault').seal('journey:' + id, '{}'), owner_id: me, created_by: me, created_at: at, updated_at: at }
  try { await save(c, a, [insert(c, 'journeys', row)], 'create', 'journey', id) } catch (e) {
    if (/UNIQUE|constraint/i.test(String((e as Error).message))) throw new ApiError(409, 'exists', 'This patient already has an open journey.')
    throw e
  }
  return ok(c, { id }, 201)
})

/** The open journey, if the sender has seen its newest state. Every change gives it a new version. */
async function take(c: Ctx, id: string, b: Row) {
  const j = await c.env.DB.prepare('SELECT * FROM journeys WHERE id = ? AND facility_id = ?').bind(id, c.get('staff').facility_id).first<Row>()
  if (!j) { need(c, 'patient:write'); throw new ApiError(404, 'not_found', 'Not found.') }
  const a = await openPatient(c, j.patient_id, 'patient:write')
  if (j.closed_at) throw new ApiError(409, 'closed', 'This journey is finished.')
  const claim = async () => {
    const at = new Date(Math.max(Date.now(), Date.parse(j.updated_at) + 1)).toISOString()
    const r = must(b, 'version', 40) === j.updated_at && await c.env.DB.prepare('UPDATE journeys SET updated_at = ? WHERE id = ? AND updated_at = ? AND closed_at IS NULL').bind(at, j.id, j.updated_at).run()
    if (!r || !r.meta.changes) throw new ApiError(409, 'changed', 'Someone else has just changed this journey. Open it again.')
  }
  return { j, a, claim }
}

journeyRoutes.post('/journeys/:id', async (c) => {
  const b = await readBody(c), { j, a, claim } = await take(c, c.req.param('id'), b)
  const arrives = b.arrivesOn ? dayField(b, 'arrivesOn') : null, leaves = b.leavesOn ? dayField(b, 'leavesOn') : null, owner = text(b, 'ownerId')
  if (arrives && leaves && leaves < arrives) throw bad('The departure is before the arrival.')
  if (owner) {
    const s = await c.env.DB.prepare('SELECT role FROM ehr_staff WHERE id = ? AND facility_id = ? AND active = 1').bind(owner, a.p.facility_id).first<Row>()
    if (!s || !can(s.role, 'patient:write')) throw bad('This colleague cannot work on journeys.')
  }
  const details = { ...Object.fromEntries(Object.entries(TRAVEL).map(([k, max]) => [k, text(b, k, max)])), note: text(b, 'note', 2000) }
  const stage = oneOf(b, 'stage', STAGES), visible = b.visible === true ? 1 : 0, sealed = await c.get('vault').seal('journey:' + j.id, JSON.stringify(details))
  await claim()
  await save(c, a, [c.env.DB.prepare('UPDATE journeys SET stage = ?, arrives_on = ?, leaves_on = ?, details = ?, visible = ?, owner_id = ? WHERE id = ?').bind(stage, arrives, leaves, sealed, visible, owner, j.id)],
    'update', 'journey', j.id, `${stage}${visible !== j.visible ? (visible ? ', shown to the patient' : ', hidden from the patient') : ''}`)
  return ok(c, null)
})
journeyRoutes.post('/journeys/:id/close', async (c) => {
  const b = await readBody(c), { j, a, claim } = await take(c, c.req.param('id'), b), stage = oneOf(b, 'stage', ['finished', 'cancelled'] as const), reason = text(b, 'reason', 500)
  if (stage === 'cancelled' && !reason) throw bad('Give a reason.')
  const sealed = reason && await c.get('vault').seal('journey-reason:' + j.id, reason)
  await claim()
  await save(c, a, [c.env.DB.prepare('UPDATE journeys SET stage = ?, close_reason = ?, closed_at = ? WHERE id = ?').bind(stage, sealed, now(), j.id)], 'close', 'journey', j.id, stage)
  return ok(c, null)
})

/** "1.250,50", "1,250.50", "1250.5" or 1250 as cents. Anything unclear is refused, because a wrong amount goes to a patient. */
export function cents(x: unknown): number {
  const s = String(x ?? '').replace(/[\s'\u00a0]/g, ''), m = /^(\d{1,3}(?:([.,])\d{3})+|\d{1,9})(?:([.,])(\d{1,2}))?$/.exec(s)
  const groups = m && (m[1].match(/[.,]/g) ?? [])
  if (!m || groups!.some((g) => g !== m[2]) || (m[2] && m[2] === m[3])) throw bad('The amount is not clear. Write it like 1250.50.')
  const n = Number(m[1].replace(/[.,]/g, '')) * 100 + Number((m[4] ?? '').padEnd(2, '0'))
  if (n <= 0 || n > 1e9) throw bad('The amount is not clear. Write it like 1250.50.')
  return n
}
journeyRoutes.post('/journeys/:id/items', async (c) => {
  const b = await readBody(c), { j, a, claim } = await take(c, c.req.param('id'), b), id = uuid(), kind = oneOf(b, 'kind', ['document', 'payment', 'booking'] as const)
  const row = {
    id, journey_id: j.id, kind, title: await c.get('vault').seal('journey-item:' + id, must(b, 'title', 200)), due_on: b.dueOn ? dayField(b, 'dueOn') : null, for_patient: b.forPatient === true ? 1 : 0, created_by: c.get('staff').id, created_at: now(),
    ...(kind === 'payment' ? { amount: cents(b.amount), currency: oneOf(b, 'currency', CURRENCIES, 'EUR') } : {}),
  }
  await claim()
  await save(c, a, [insert(c, 'journey_items', row)], 'create', 'journey_item', id, kind)
  return ok(c, { id }, 201)
})
journeyRoutes.post('/journeys/:id/items/:item', async (c) => {
  const b = await readBody(c), { j, a, claim } = await take(c, c.req.param('id'), b), status = oneOf(b, 'status', ['open', 'done', 'dropped'] as const)
  const i = await c.env.DB.prepare('SELECT * FROM journey_items WHERE id = ? AND journey_id = ?').bind(c.req.param('item'), j.id).first<Row>()
  if (!i || i.status === 'dropped') throw new ApiError(404, 'not_found', 'Not found.')
  await claim()
  await save(c, a, [c.env.DB.prepare('UPDATE journey_items SET status = ?, done_at = ?, done_by = ? WHERE id = ?').bind(status, status === 'open' ? null : now(), status === 'open' ? null : c.get('staff').id, i.id)], 'update', 'journey_item', i.id, status)
  return ok(c, null)
})
