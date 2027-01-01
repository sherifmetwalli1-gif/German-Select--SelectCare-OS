import { Hono } from 'hono'
import { commit } from './audit'
import { entry, need, type Ctx, type Env } from './context'
import { all, ApiError, bad, insert, must, now, ok, oneOf, readBody, text, uuid, type Row } from './http'
import { can } from './rules'
import { dayField, localAt } from '../platform/schedule'

/** Tasks of the team that belong to no patient: order material, call a hotel, renew a contract. Mounted by routes.ts behind the staff login. */
export const taskRoutes = new Hono<Env>()

const today = (c: Ctx) => localAt(c.get('staff').country).slice(0, 10)
const SELECT = 'SELECT t.*, a.name AS assignee, b.name AS by_name, x.name AS closed_name FROM staff_tasks t LEFT JOIN ehr_staff a ON a.id = t.assigned_to JOIN ehr_staff b ON b.id = t.created_by LEFT JOIN ehr_staff x ON x.id = t.closed_by'
const show = async (c: Ctx, t: Row) => {
  const open = (kind: string, x: string | null) => (x ? c.get('vault').open(`task-${kind}:${t.id}`, x) : null)
  return {
    id: t.id, title: await open('title', t.title), details: await open('details', t.details), outcome: await open('outcome', t.outcome), dueOn: t.due_on, urgent: !!t.urgent, status: t.status,
    assignedTo: t.assigned_to, assignee: t.assignee ?? null, by: t.by_name, closedBy: t.closed_name ?? null, closedAt: t.closed_at, version: t.updated_at,
  }
}
async function assignee(c: Ctx, id: string | null): Promise<string | null> {
  if (!id) return null
  const s = await c.env.DB.prepare('SELECT role FROM ehr_staff WHERE id = ? AND facility_id = ? AND active = 1').bind(id, c.get('staff').facility_id).first<Row>()
  if (!s || !can(s.role, 'patient:write')) throw bad('This colleague cannot work on tasks.')
  return id
}
function due(c: Ctx, b: Row): string {
  const d = dayField(b, 'dueOn')
  if (d < today(c)) throw bad('The due date is in the past.')
  return d
}
async function change(c: Ctx, action: string, set: (t: Row, b: Row) => Promise<Row>) {
  need(c, 'patient:write')
  const t = await c.env.DB.prepare('SELECT * FROM staff_tasks WHERE id = ? AND facility_id = ?').bind(c.req.param('id'), c.get('staff').facility_id).first<Row>()
  if (!t) throw new ApiError(404, 'not_found', 'Not found.')
  const b = await readBody(c), row = await set(t, b), at = new Date(Math.max(Date.now(), Date.parse(t.updated_at) + 1)).toISOString()
  // Nobody overwrites a change they have not seen.
  const claim = must(b, 'version', 40) === t.updated_at && await c.env.DB.prepare('UPDATE staff_tasks SET updated_at = ? WHERE id = ? AND updated_at = ?').bind(at, t.id, t.updated_at).run()
  if (!claim || !claim.meta.changes) throw new ApiError(409, 'changed', 'Someone else has just changed this task. Open the list again.')
  await commit(c.env.DB, [c.env.DB.prepare(`UPDATE staff_tasks SET ${Object.keys(row).map((k) => k + ' = ?').join(', ')} WHERE id = ?`).bind(...Object.values(row), t.id)], entry(c, action, 'task', { resourceId: t.id }))
  return ok(c, null)
}
const mustBe = (t: Row, open: boolean) => { if ((t.status === 'open') !== open) throw new ApiError(409, 'closed', open ? 'This task is already finished.' : 'This task is still open.') }

taskRoutes.get('/tasks', async (c) => {
  need(c, 'patient:write')
  const which = oneOf({ show: c.req.query('show') }, 'show', ['mine', 'all', 'closed'] as const, 'mine'), me = c.get('staff')
  const rows = which === 'closed' ? await all(c, `${SELECT} WHERE t.facility_id = ? AND t.status <> 'open' ORDER BY t.closed_at DESC LIMIT 200`, me.facility_id)
    : await all(c, `${SELECT} WHERE t.facility_id = ? AND t.status = 'open' AND (? = 1 OR t.assigned_to IS NULL OR t.assigned_to = ?) ORDER BY t.due_on, t.urgent DESC, t.created_at LIMIT 500`, me.facility_id, which === 'all' ? 1 : 0, me.id)
  await commit(c.env.DB, [], entry(c, 'view', 'tasks', { detail: which }))
  return ok(c, { today: today(c), rows: await Promise.all(rows.map((t) => show(c, t))) })
})
taskRoutes.post('/tasks', async (c) => {
  need(c, 'patient:write')
  const b = await readBody(c), v = c.get('vault'), me = c.get('staff'), id = uuid(), details = text(b, 'details', 2000)
  await commit(c.env.DB, [insert(c, 'staff_tasks', {
    id, facility_id: me.facility_id, title: await v.seal('task-title:' + id, must(b, 'title', 200)), details: details && await v.seal('task-details:' + id, details), due_on: due(c, b), urgent: b.urgent === true ? 1 : 0,
    assigned_to: await assignee(c, text(b, 'assignedTo')), created_by: me.id, created_at: now(), updated_at: now(),
  })], entry(c, 'create', 'task', { resourceId: id }))
  return ok(c, { id }, 201)
})
taskRoutes.post('/tasks/:id/move', (c) => change(c, 'update', async (t, b) => { mustBe(t, true); return { due_on: due(c, b), assigned_to: await assignee(c, text(b, 'assignedTo')) } }))
taskRoutes.post('/tasks/:id/close', (c) => change(c, 'close', async (t, b) => {
  mustBe(t, true)
  const status = oneOf(b, 'status', ['done', 'cancelled'] as const), outcome = text(b, 'outcome', 1000)
  if (status === 'cancelled' && !outcome) throw bad('Give a reason.')
  return { status, outcome: outcome && await c.get('vault').seal('task-outcome:' + t.id, outcome), closed_by: c.get('staff').id, closed_at: now() }
}))
taskRoutes.post('/tasks/:id/reopen', (c) => change(c, 'reopen', async (t) => { mustBe(t, false); return { status: 'open', outcome: null, closed_by: null, closed_at: null } }))
