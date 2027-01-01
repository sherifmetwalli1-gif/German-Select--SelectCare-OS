import { afterAll, beforeAll, expect, it } from 'vitest'
import { setup } from './harness'

let t: any, desk: any, dr: any, auditor: any
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
const list = async (who: any, show = 'mine') => (await who.get('/tasks?show=' + show)).data.rows
const add = async (more = {}) => (await desk.post('/tasks', { title: 'SECRET-TITLE', dueOn: day(1), ...more })).data?.id
beforeAll(async () => { t = await setup({ country: 'DE' }); desk = await t.member('reception', 'Desk'); dr = await t.member('physician', 'Dr One'); auditor = await t.member('auditor', 'Audit') }, 60_000)
afterAll(() => t?.mf.dispose())

it('shows each person their own tasks and those of nobody', async () => {
  const mine = await add({ assignedTo: dr.id, details: 'SECRET-DETAIL', urgent: true }), free = await add()
  expect((await list(dr)).map((x: any) => x.id).sort()).toEqual([mine, free].sort()); expect((await list(desk)).map((x: any) => x.id)).toEqual([free]); expect(await list(desk, 'all')).toHaveLength(2)
  expect((await list(dr)).find((x: any) => x.id === mine)).toMatchObject({ title: 'SECRET-TITLE', details: 'SECRET-DETAIL', urgent: true, assignee: 'Dr One', by: 'Desk' })
  expect(JSON.stringify((await t.DB.prepare('SELECT * FROM staff_tasks').all()).results)).not.toContain('SECRET')
})
it('refuses nonsense', async () => {
  for (const x of [{ title: '' }, { dueOn: day(-2) }, { dueOn: 'x' }, { assignedTo: auditor.id }, { assignedTo: 'nope' }, { details: 'x'.repeat(2001) }]) expect((await desk.post('/tasks', { title: 'T', dueOn: day(1), ...x })).status, JSON.stringify(x).slice(0, 50)).toBe(400)
  for (const m of [auditor.get('/tasks'), auditor.post('/tasks', { title: 'x', dueOn: day(1) })]) expect((await m).status).toBe(403)
  expect((await desk.post('/tasks/nope/close', { status: 'done', version: 'x' })).status).toBe(404)
})
it('moves, closes with a reason and opens again, never from an outdated screen', async () => {
  const id = await add(), get = async (show = 'all') => (await list(desk, show)).find((x: any) => x.id === id), go = async (path: string, b = {}, version?: string) => (await desk.post(`/tasks/${id}/${path}`, { version: version ?? (await get() ?? await get('closed')).version, ...b })).status
  const old = (await get()).version
  expect(await go('move', { dueOn: day(4), assignedTo: dr.id })).toBe(200); expect(await get()).toMatchObject({ dueOn: day(4), assignee: 'Dr One' })
  expect(await go('close', { status: 'done' }, old)).toBe(409); expect(await go('reopen')).toBe(409); expect(await go('close', { status: 'cancelled' })).toBe(400); expect(await go('close', { status: 'cancelled', outcome: 'Not needed' })).toBe(200)
  expect(await get('closed')).toMatchObject({ status: 'cancelled', outcome: 'Not needed', closedBy: 'Desk' }); expect(await go('move', { dueOn: day(1) })).toBe(409)
  expect(await go('reopen')).toBe(200); expect(await get()).toMatchObject({ status: 'open', outcome: null, closedBy: null })
})
