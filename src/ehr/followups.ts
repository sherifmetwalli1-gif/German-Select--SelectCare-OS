import { Hono } from 'hono'
import { commit } from './audit'
import { entry, need, openPatient, save, type Ctx, type Env } from './context'
import { ApiError, all, bad, insert, must, now, ok, oneOf, readBody, text, uuid, type Row } from './http'
import { can } from './rules'
import { dayField, localAt } from '../platform/schedule'

/** Who has to be seen, called or asked again, and when. Mounted by routes.ts behind the staff login. */
export const followUpRoutes = new Hono<Env>()

const KINDS = ['checkup', 'call', 'result', 'document', 'other'] as const
const today = (c: Ctx) => localAt(c.get('staff').country).slice(0, 10)
const clinical = (c: Ctx) => can(c.get('staff').role, 'clinical:read')

const show = async (c: Ctx, r: Row) => {
  const v = c.get('vault')
  return {
    id: r.id, patientId: r.patient_id, kind: r.kind, title: await v.open('followup:' + r.id, r.title), dueOn: r.due_on, assignedTo: r.assigned_to, assignee: r.assignee ?? null, forDesk: !!r.for_desk, status: r.status,
    outcome: r.outcome ? await v.open('followup-outcome:' + r.id, r.outcome) : null, by: r.by_name, closedBy: r.closed_name ?? null, closedAt: r.closed_at,
    ...(r.mrn ? { mrn: r.mrn, given_name: r.given_name, family_name: r.family_name, phone: r.phone } : {}),
  }
}
const COLUMNS = `t.*, a.name AS assignee, b.name AS by_name, x.name AS closed_name`
const PEOPLE = `LEFT JOIN ehr_staff a ON a.id = t.assigned_to JOIN ehr_staff b ON b.id = t.created_by LEFT JOIN ehr_staff x ON x.id = t.closed_by`

/** Restricted records: only their care team sees clinical entries. What is meant for the reception is visible to all. */
async function list(c: Ctx, more: string, ...args: unknown[]) {
  const s = c.get('staff')
  const rows = await all(c, `SELECT ${COLUMNS}, p.mrn, p.given_name, p.family_name, p.phone FROM ehr_followups t JOIN ehr_patients p ON p.id = t.patient_id ${PEOPLE}
    WHERE t.facility_id = ? AND (t.for_desk = 1 OR (? = 1 AND (p.restricted = 0 OR EXISTS (SELECT 1 FROM ehr_care_team m WHERE m.patient_id = p.id AND m.staff_id = ?)))) ${more} LIMIT 500`,
  s.facility_id, clinical(c) ? 1 : 0, s.id, ...args)
  return Promise.all(rows.map((r) => show(c, r)))
}
/** For "My work": due, and mine or nobody's. */
export const dueFollowUps = (c: Ctx) => list(c, "AND t.status = 'open' AND t.due_on <= ? AND (t.assigned_to IS NULL OR t.assigned_to = ?) ORDER BY t.due_on, t.created_at", today(c), c.get('staff').id)

followUpRoutes.get('/follow-ups', async (c) => {
  need(c, 'patient:read')
  const which = oneOf({ show: c.req.query('show') }, 'show', ['due', 'later', 'closed'] as const, 'due'), day = today(c)
  const rows = which === 'closed' ? await list(c, "AND t.status <> 'open' ORDER BY t.closed_at DESC")
    : await list(c, `AND t.status = 'open' AND t.due_on ${which === 'due' ? '<=' : '>'} ? ORDER BY t.due_on, t.created_at`, day)
  await commit(c.env.DB, [], entry(c, 'view', 'followups', { detail: which }))
  return ok(c, { today: day, rows })
})

followUpRoutes.get('/patients/:id/follow-ups', async (c) => {
  const all_ = clinical(c), a = await openPatient(c, c.req.param('id'), all_ ? 'clinical:read' : 'patient:read')
  const rows = await all(c, `SELECT ${COLUMNS} FROM ehr_followups t ${PEOPLE} WHERE t.patient_id = ? AND (? = 1 OR t.for_desk = 1) ORDER BY t.status <> 'open', CASE t.status WHEN 'open' THEN t.due_on END, t.closed_at DESC`, a.p.id, all_ ? 1 : 0)
  await save(c, a, [], 'view', 'followups', a.p.id)
  return ok(c, { today: today(c), rows: await Promise.all(rows.map((r) => show(c, r))) })
})

/** An active colleague who may open this patient's record, or anybody at the desk for entries meant for the desk. */
async function assignee(c: Ctx, p: Row, id: string | null, forDesk: boolean): Promise<string | null> {
  if (!id) return null
  const s = await c.env.DB.prepare('SELECT s.role, EXISTS (SELECT 1 FROM ehr_care_team m WHERE m.patient_id = ? AND m.staff_id = s.id) AS team FROM ehr_staff s WHERE s.id = ? AND s.facility_id = ? AND s.active = 1').bind(p.id, id, p.facility_id).first<Row>()
  if (!s || !can(s.role, forDesk ? 'patient:write' : 'clinical:write') || (!forDesk && p.restricted && !s.team)) throw bad('This colleague cannot open this follow-up.')
  return id
}
function dueField(c: Ctx, b: Row): string {
  const due = dayField(b, 'dueOn'), day = today(c)
  if (due < day) throw bad('The due date is in the past.')
  if (due > `${Number(day.slice(0, 4)) + 11}`) throw bad('The due date is more than ten years away.')
  return due
}
/** The same day some months later. The last day of a month stays the last day. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number), last = new Date(Date.UTC(y, m + months, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10)
}

followUpRoutes.post('/patients/:id/follow-ups', async (c) => {
  const isClinical = can(c.get('staff').role, 'clinical:write'), a = await openPatient(c, c.req.param('id'), isClinical ? 'clinical:write' : 'patient:write')
  // The reception can only write entries that it can also see.
  const b = await readBody(c), v = c.get('vault'), forDesk = !isClinical || b.forDesk === true, due = dueField(c, b), title = must(b, 'title', 300), kind = oneOf(b, 'kind', KINDS)
  const every = Number(b.everyMonths || 0), times = Number(b.times || 1)
  if (!Number.isInteger(every) || every < 0 || every > 24 || !Number.isInteger(times) || times < 1 || times > 12) throw bad('Repeat at most 12 times, at most 24 months apart.')
  if (times > 1 && !every) throw bad('Say how many months lie between the dates.')
  const assigned_to = await assignee(c, a.p, text(b, 'assignedTo', 40), forDesk)
  const rows = await Promise.all(Array.from({ length: times }, async (_, i) => {
    const id = uuid()
    return { id, facility_id: a.p.facility_id, patient_id: a.p.id, kind, title: await v.seal('followup:' + id, title), due_on: addMonths(due, every * i), assigned_to, for_desk: forDesk ? 1 : 0, created_by: c.get('staff').id, created_at: now() }
  }))
  await save(c, a, rows.map((r) => insert(c, 'ehr_followups', r)), 'create', 'followup', rows[0].id, times > 1 ? `${times} dates` : undefined)
  return ok(c, { ids: rows.map((r) => r.id) }, 201)
})

async function openFollowUp(c: Ctx) {
  const r = await c.env.DB.prepare('SELECT * FROM ehr_followups WHERE id = ? AND facility_id = ?').bind(c.req.param('id'), c.get('staff').facility_id).first<Row>()
  if (!r) throw new ApiError(404, 'not_found', 'Record not found.')
  const access = await openPatient(c, r.patient_id, r.for_desk ? 'patient:write' : 'clinical:write')
  if (r.status !== 'open') throw new ApiError(409, 'closed', 'This follow-up is already closed.')
  return { r, access }
}
for (const [path, status] of [['done', 'done'], ['cancel', 'cancelled']] as const) {
  followUpRoutes.post(`/follow-ups/:id/${path}`, async (c) => {
    const { r, access } = await openFollowUp(c), b = await readBody(c), outcome = status === 'done' ? text(b, 'outcome', 1000) : must(b, 'outcome', 1000)
    await save(c, access, [c.env.DB.prepare("UPDATE ehr_followups SET status = ?, outcome = ?, closed_by = ?, closed_at = ? WHERE id = ? AND status = 'open'")
      .bind(status, outcome && await c.get('vault').seal('followup-outcome:' + r.id, outcome), c.get('staff').id, now(), r.id)], status === 'done' ? 'finish' : 'cancel', 'followup', r.id)
    return ok(c, null)
  })
}
followUpRoutes.post('/follow-ups/:id/move', async (c) => {
  const { r, access } = await openFollowUp(c), b = await readBody(c), due = dueField(c, b)
  const to = 'assignedTo' in b ? await assignee(c, access.p, text(b, 'assignedTo', 40), !!r.for_desk) : r.assigned_to
  await save(c, access, [c.env.DB.prepare("UPDATE ehr_followups SET due_on = ?, assigned_to = ? WHERE id = ? AND status = 'open'").bind(due, to, r.id)], 'update', 'followup', r.id, `${r.due_on} > ${due}`)
  return ok(c, null)
})
