import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cents } from '../src/ehr/journeys'
import { PASSWORD, setup } from './harness'

let t: any, desk: any, dr: any, auditor: any, n = 0
const day = (d: number) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10)
beforeAll(async () => { t = await setup({ country: 'DE' }); desk = await t.member('reception', 'Desk'); dr = await t.member('physician', 'Dr One'); auditor = await t.member('auditor', 'Audit') }, 60_000)
afterAll(() => t?.mf.dispose())

const patient = async () => (await desk.post('/patients', { givenName: 'Tara', familyName: 'Travel' + ++n, birthDate: '1980-01-01', sex: 'female', confirmNotDuplicate: true })).data.id as string
const get = async (id: string) => (await desk.get(`/patients/${id}/journey`)).data
async function journey() {
  const id = await patient(), made = await desk.post(`/patients/${id}/journey`, {})
  expect(made.status).toBe(201)
  const j = made.data.id as string, at = async () => (await get(id)).journey.version
  const go = async (path: string, b: object, version?: string) => desk.post(`/journeys/${j}${path}`, { version: version ?? await at(), ...b })
  return { id, j, at, go }
}
async function connect(id: string) {
  const c = t.patient(), { code } = (await desk.post(`/patients/${id}/portal/code`, { identityChecked: true })).data
  expect((await c.post('/account/register', { name: 'Tara', email: `tara${++n}@test.example`, password: PASSWORD })).status).toBe(201)
  expect((await c.post('/account/connect', { code, birthDate: '1980-01-01' })).status).toBe(201)
  return c
}
const seen = async (c: any) => { const r = await c.get('/account/records'); return (r.data ?? r.json.data).records[0].journey }

it('reads amounts only when they are clear', () => {
  for (const [x, y] of [['1250', 125000], ['1.250,50', 125050], ['1,250.50', 125050], ['1250.5', 125050], ['12,50', 1250], ['1.250', 125000], ['1 250,00', 125000], [99, 9900]] as const) expect(cents(x), String(x)).toBe(y)
  for (const x of ['', '0', '-5', 'abc', '1.25.0', '1.250,500', '1.250.50', '12,345,6', '99999999999', null]) expect(() => cents(x), String(x)).toThrow()
})

describe('planning', () => {
  it('has one open journey per patient, also when two people start at once', async () => {
    const id = await patient(), two = await Promise.all([desk.post(`/patients/${id}/journey`, {}), dr.post(`/patients/${id}/journey`, {})])
    expect(two.map((r: any) => r.status).sort()).toEqual([201, 409])
  })
  it('keeps the plan, encrypted', async () => {
    const { id, go } = await journey()
    expect((await go('', { stage: 'travel', arrivesOn: day(5), leavesOn: day(12), hotel: 'SECRET-HOTEL', arrival: 'SECRET-FLIGHT', note: 'SECRET-NOTE', visible: false, ownerId: dr.id })).status).toBe(200)
    expect((await go('/items', { kind: 'document', title: 'SECRET-PASSPORT', dueOn: day(1) })).status).toBe(201)
    expect((await get(id)).journey).toMatchObject({ stage: 'travel', arrivesOn: day(5), hotel: 'SECRET-HOTEL', note: 'SECRET-NOTE', visible: false, ownerId: dr.id, items: [{ kind: 'document', title: 'SECRET-PASSPORT', status: 'open' }] })
    for (const table of ['journeys', 'journey_items']) expect(JSON.stringify((await t.DB.prepare(`SELECT * FROM ${table}`).all()).results)).not.toContain('SECRET')
  })
  it('refuses nonsense, strangers and outdated screens', async () => {
    const { id, go, at } = await journey(), old = await at()
    for (const b of [{ stage: 'nope' }, { stage: 'finished' }, { stage: 'offer', arrivesOn: day(5), leavesOn: day(2) }, { stage: 'offer', arrivesOn: '2027-02-30' }, { stage: 'offer', ownerId: auditor.id }, { stage: 'offer', hotel: 'x'.repeat(201) }]) expect((await go('', b)).status, JSON.stringify(b).slice(0, 60)).toBe(400)
    for (const b of [{ kind: 'payment', title: 'x' }, { kind: 'payment', title: 'x', amount: '5', currency: 'XXX' }, { kind: 'document' }, { kind: 'x', title: 'x' }]) expect((await go('/items', b)).status).toBe(400)
    expect((await go('', { stage: 'offer' })).status).toBe(200); expect((await go('', { stage: 'confirmed' }, old)).status).toBe(409); expect((await get(id)).journey.stage).toBe('offer')
    expect((await auditor.get('/journeys')).status).toBe(403); expect((await auditor.post(`/patients/${id}/journey`, {})).status).toBe(403)
    expect((await desk.post('/journeys/nope', { stage: 'offer', version: 'x' })).status).toBe(404)
    const other = await journey(), item = (await other.go('/items', { kind: 'booking', title: 'x' })).data.id
    expect((await go('/items/' + item, { status: 'done' })).status).toBe(404)
  })
  it('closes with a reason, stays readable and makes room for a new one', async () => {
    const { id, go, at } = await journey(), v = await at()
    expect((await go('/close', { stage: 'cancelled' })).status).toBe(400); expect((await go('/close', { stage: 'cancelled', reason: 'Changed plans' })).status).toBe(200)
    expect((await go('/items', { kind: 'booking', title: 'x' }, v)).status).toBe(409)
    expect(await get(id)).toMatchObject({ journey: null, earlier: [{ stage: 'cancelled', reason: 'Changed plans' }] }); expect((await desk.post(`/patients/${id}/journey`, {})).status).toBe(201)
    expect((await desk.get('/journeys?show=closed')).data.rows.some((r: any) => r.patientId === id)).toBe(true)
  })
  it('points out what needs attention', async () => {
    const { id, j, go } = await journey(), row = async () => (await desk.get('/journeys')).data.rows.find((r: any) => r.patientId === id)
    expect((await row()).attention).toEqual([])
    await go('', { stage: 'confirmed', arrivesOn: day(10) }); await go('/items', { kind: 'payment', title: 'Deposit', amount: '500', dueOn: day(-3) })
    expect((await row()).attention).toEqual(['payment_late', 'arrives_soon']); expect((await row()).open).toBe(1)
    await go('/items/' + (await get(id)).journey.items[0].id, { status: 'done' }); expect((await row()).attention).toEqual([])
    await t.DB.prepare('UPDATE journeys SET updated_at = ?, arrives_on = ? WHERE id = ?').bind(new Date(Date.now() - 9 * 864e5).toISOString(), day(-3), j).run(); expect((await row()).attention).toEqual(['arrival_passed', 'stalled'])
  })
})

it('shows the patient only what was released, and nothing internal', async () => {
  const { id, go } = await journey(), c = await connect(id), stranger = await connect(await patient())
  const plan = { stage: 'travel', arrivesOn: day(5), hotel: 'Hotel Spree', message: 'We look forward to you', note: 'INTERNAL', ownerId: dr.id }
  await go('', { ...plan, visible: false }); expect(await seen(c)).toBeNull()
  await go('/items', { kind: 'payment', title: 'Deposit', amount: '1.250,50', currency: 'EUR', dueOn: day(2), forPatient: true }); await go('/items', { kind: 'booking', title: 'INTERNAL-TRANSFER' }); await go('', { ...plan, visible: true })
  const x = await seen(c)
  expect(x).toMatchObject({ stage: 'travel', hotel: 'Hotel Spree', message: 'We look forward to you', items: [{ kind: 'payment', title: 'Deposit', amount: 125050, currency: 'EUR', done: false }] }); expect(x.items).toHaveLength(1)
  expect(JSON.stringify(x)).not.toMatch(/INTERNAL|Dr One|note|owner/i); expect(await seen(stranger)).toBeNull()
  const file = await t.app.request('/api/account/export', { headers: { Cookie: c.cookie() } }, t.env), body = await file.text()
  expect(body).toContain('Hotel Spree'); expect(body).not.toContain('INTERNAL')
  await go('/close', { stage: 'finished' }); expect(await seen(c)).toBeNull()
})
