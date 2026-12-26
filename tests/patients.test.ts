import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { sign } from 'hono/jwt'
import { PASSWORD, SECRET, person, setup } from './harness'
import { codeAt, matchCode, stepNow } from '../src/ehr/totp'
import { vault } from '../src/ehr/vault'

vi.spyOn(console, 'log').mockImplementation(() => {})
let t: Awaited<ReturnType<typeof setup>>, doc: any, desk: any
beforeAll(async () => { t = await setup(); doc = await t.member('physician', 'Doc'); desk = await t.member('reception', 'Desk') })
afterAll(() => t.mf.dispose())

const workday = (from: number) => { for (let i = from; ; i++) { const d = new Date(Date.now() + i * 86_400_000); if (d.getUTCDay() % 6) return d.toISOString().slice(0, 10) } }
let n = 0
const booking = (more = {}) => ({ doctorId: 'dr-metwalli', date: workday(5 + Math.floor(n / 14)), time: `${String(9 + (n++ % 3)).padStart(2, '0')}:00`, patientName: 'Guest Person', patientEmail: 'guest@secret.example', patientPhone: '+49 170 5550101', notes: 'takes warfarin', symptoms: ['knee'], ...more })
async function account(name = 'Anna Test') {
  const c = t.patient(), email = `p${++n}@secret.example`
  expect((await c.post('/account/register', { name, email, password: PASSWORD, phone: '+20 100 5550102' })).status).toBe(201)
  return Object.assign(c, { email })
}

describe('bookings', () => {
  it('are stored, shown only to who made them, and reach the clinic', async () => {
    const guest = t.patient(), r = await guest.post('/bookings', booking())
    expect(r.status).toBe(201); expect(r.data.booking.status).toBe('requested')
    const path = '/bookings/' + r.data.booking.id
    expect((await guest.get(path)).status).toBe(404)
    expect((await guest.get(path, { 'X-Booking-Code': 'wrong' })).status).toBe(404)
    expect((await (await account()).get(path)).status).toBe(404)
    expect((await guest.get(path, { 'X-Booking-Code': r.data.code })).data.patientName).toBe('Guest Person')

    const office = (await desk.get('/bookings')).data.find((b: any) => b.id === r.data.booking.id)
    expect(office).toMatchObject({ name: 'Guest Person', phone: '+49 170 5550101', hasHealthDetails: true }); expect(JSON.stringify(office)).not.toContain('warfarin')
    expect((await doc.get('/bookings')).data.find((b: any) => b.id === office.id).notes).toBe('takes warfarin')
    expect((await desk.post(`/bookings/${office.id}/status`, { status: 'confirmed' })).status).toBe(200)
    expect((await guest.get(path, { 'X-Booking-Code': r.data.code })).data.status).toBe('confirmed')
  })
  it('one slot goes to one person, also at the same moment', async () => {
    const b = booking({ time: '14:00' })
    const all = await Promise.all(Array.from({ length: 6 }, () => t.patient().post('/bookings', b)))
    expect(all.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409])
    const free = (await t.patient().get(`/doctors/dr-metwalli/availability?week=0`)).data.slots
    expect(free.some((s: any) => s.date === b.date && s.startTime === '14:00')).toBe(false); expect(free.some((s: any) => s.date === b.date && s.startTime === '14:30')).toBe(true)
  })
  it('cancelling frees the slot; moving needs a new confirmation', async () => {
    const a = await account(), b = booking({ time: '15:00' }), id = (await a.post('/bookings', b)).data.booking.id
    await desk.post(`/bookings/${id}/status`, { status: 'confirmed' })
    const moved = await a.post(`/bookings/${id}/reschedule`, { newDate: b.date, newTime: '15:30' })
    expect(moved.data).toMatchObject({ time: '15:30', status: 'requested' })
    expect((await a.post(`/bookings/${id}/cancel`)).status).toBe(200); expect((await a.post(`/bookings/${id}/cancel`)).status).toBe(409)
    expect((await t.patient().post('/bookings', { ...b, time: '15:30' })).status).toBe(201)
    expect((await a.get('/account/me')).data.bookings.map((x: any) => x.status)).toEqual(['cancelled'])
  })
  it('refuses times that are not on offer', async () => {
    for (const x of [{ time: '03:00' }, { date: '2020-01-01' }, { date: '2999-01-01' }, { date: 'x' }, { doctorId: 'nobody' }, { patientEmail: 'x' }]) expect((await t.patient().post('/bookings', booking(x))).status).toBeGreaterThanOrEqual(400)
  })
  it('one address cannot fill the calendar', async () => {
    const codes = []
    for (let i = 0; i < 7; i++) codes.push((await t.patient().post('/bookings', booking({ doctorId: 'dr-weber' }), { 'CF-Connecting-IP': '203.0.113.9' })).status)
    expect(codes.filter((s) => s === 429)).toHaveLength(2)
  })
  it('says it is closed when nobody could read the request', async () => { expect((await t.app.request('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(booking()) }, {})).status).toBe(503) })
})

describe('patient account', () => {
  it('signs in and out, and keeps staff and patient sessions apart', async () => {
    const a = await account(), c = t.patient()
    expect((await c.post('/account/login', { email: a.email, password: 'nope' })).status).toBe(401)
    const r = await c.post('/account/login', { email: a.email.toUpperCase(), password: PASSWORD })
    expect(r.status).toBe(200); expect(r.setCookie).toMatch(/HttpOnly.*Secure.*SameSite=Strict/)
    const token = c.cookie().split('=')[1]
    expect((await t.client('ehr_session=' + token).get('/patients')).status).toBe(401)
    expect((await t.client('patient_session=' + doc.cookie().split('=')[1], '/api').get('/account/me')).status).toBe(401)
    const copy = t.client(c.cookie(), '/api'); await c.post('/account/logout'); expect((await copy.get('/account/me')).status).toBe(401)
  })
  it('refuses a second account for one email and locks after ten misses', async () => {
    const a = await account()
    expect((await t.patient().post('/account/register', { name: 'x', email: a.email, password: PASSWORD })).status).toBe(409)
    for (let i = 0; i < 10; i++) await t.patient().post('/account/login', { email: a.email, password: 'wrong' })
    expect((await t.patient().post('/account/login', { email: a.email, password: PASSWORD })).status).toBe(401)
  })
})

describe('video requests', () => {
  it('needs an account and a doctor who is really there', async () => {
    expect((await t.patient().post('/instant-connect/connect', { reason: 'x' })).status).toBe(401)
    expect((await (await account()).post('/instant-connect/connect', { reason: 'x' })).json.error).toBe('no_doctor')
  })
  it('connects one patient with one doctor', async () => {
    const other = await t.member('physician', 'Second'), a = await account('Berta Test'), b = await account()
    await doc.post('/connect/on-call', { on: true })
    expect((await a.get('/instant-connect/stats')).data.doctorsOnline).toBe(1)
    const id = (await a.post('/instant-connect/connect', { reason: 'rash after tablets' })).data.id
    expect((await b.get('/instant-connect/request/' + id)).status).toBe(404)
    expect((await desk.get('/connect')).status).toBe(403)
    const seen = (await doc.get('/connect')).data.requests[0]
    expect(seen).toMatchObject({ id, name: 'Berta Test', reason: 'rash after tablets', room: null })
    expect((await doc.get('/connect?known=' + id)).data.requests).toEqual([{ id, status: 'waiting' }])

    const both = await Promise.all([doc.post(`/connect/${id}/accept`), other.post(`/connect/${id}/accept`)])
    expect(both.map((r) => r.status).sort()).toEqual([200, 409])
    const room = both.find((r) => r.status === 200)!.data.room
    expect(room).toMatch(/\/selectcare-[0-9a-f]{32}$/); expect(room).not.toContain('Berta')
    expect((await a.get('/instant-connect/request/' + id)).data).toMatchObject({ status: 'accepted', room })
    expect((await b.get('/instant-connect/request/' + id)).status).toBe(404)
    const mine = both[0].status === 200 ? doc : other, not = mine === doc ? other : doc
    expect((await not.post(`/connect/${id}/end`)).status).toBe(404); expect((await mine.post(`/connect/${id}/end`)).status).toBe(200)
    expect((await a.get('/instant-connect/request/' + id)).data).toMatchObject({ status: 'completed', room: null })
    await doc.post('/connect/on-call', { on: false })
  })
})

describe('two-step login', () => {
  it('matches the published test values (RFC 6238)', async () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
    for (const [time, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']] as const) expect(await codeAt(secret, Math.floor(time / 30))).toBe(code)
    expect(await matchCode(secret, await codeAt(secret, stepNow() - 3))).toBeNull()
  })
  it('nothing works before it is set up', async () => {
    await t.admin.post('/staff', { name: 'New', email: 'new@test.example', role: 'nurse', password: PASSWORD })
    const c = t.client(); await c.post('/auth/login', { email: 'new@test.example', password: PASSWORD })
    for (const p of ['/patients', '/staff', '/worklist', '/bookings']) expect((await c.get(p)).json.error).toBe('mfa_setup_needed')
    expect((await c.post('/auth/mfa/confirm', { code: '000000' })).status).toBeGreaterThanOrEqual(400)
    const before = t.client(c.cookie()); await t.enrol(c)
    expect((await c.get('/patients')).status).toBe(200); expect((await before.get('/patients')).status).toBe(401)
  })
  it('the password alone is not enough, and every code works once', async () => {
    const m = await t.member('nurse', 'Coded'), login = (code?: string) => t.client().post('/auth/login', { email: m.email, password: PASSWORD, code })
    expect((await login()).json.error).toBe('code_needed'); expect((await login('123')).json.error).toBe('code_wrong')
    const next = await codeAt(m.secret, stepNow() + 1)
    expect((await Promise.all([login(next), login(next)])).map((r) => r.status).sort()).toEqual([200, 401])
    const rec = m.recovery.pop()!
    expect((await login(rec.toLowerCase())).status).toBe(200); expect((await login(rec)).status).toBe(401)
    expect((await t.client().post('/auth/login', { email: m.email, password: 'wrong password!' })).json.error).toBe('login_failed')
  })
  it('wrong codes lock the account too', async () => {
    const m = await t.member('nurse', 'Guessed')
    for (let i = 0; i < 10; i++) await t.client().post('/auth/login', { email: m.email, password: PASSWORD, code: '000000' })
    expect((await t.signIn(t.client(), m)).status).toBe(401)
  })
  it('only another admin can reset it, and that ends the sessions', async () => {
    const m = await t.member('nurse', 'Lost')
    expect((await doc.post(`/staff/${m.id}/reset-mfa`)).status).toBe(403)
    expect((await t.admin.post(`/staff/${m.id}/reset-mfa`)).status).toBe(200); expect((await m.get('/patients')).status).toBe(401)
  })
})

describe('idle sign-out', () => {
  const token = async (age: number, start: number) => { const s = Math.floor(Date.now() / 1000), v = (await t.DB.prepare('SELECT token_version AS v FROM ehr_staff WHERE id = ?').bind(doc.id).first<any>()).v
    return 'ehr_session=' + await sign({ sub: doc.id, v, mfa: true, aud: 'ehr', iat: s - age, start: s - start, exp: Math.min(s - age + 900, s - start + 28800) }, SECRET, 'HS256') }
  it('ends after 15 minutes, activity extends it, background requests do not', async () => {
    expect((await t.client(await token(901, 1000)).get('/auth/me')).status).toBe(401)
    expect((await t.client(await token(300, 1000)).get('/auth/me')).setCookie).toContain('Max-Age=900')
    expect((await t.client(await token(300, 1000)).get('/auth/me', { 'X-Background': '1' })).setCookie).toBeNull()
  })
  it('never lasts longer than a shift', async () => { expect((await t.client(await token(10, 28801)).get('/auth/me')).status).toBe(401) })
})

describe('stored data', () => {
  it('ID numbers, notes and contact details are unreadable in the database', async () => {
    const id = (await desk.post('/patients', person({ identifiers: [{ type: 'emirates_id', value: '784-1980-1234567-1' }] }))).data.id
    await doc.post(`/patients/${id}/notes`, { type: 'consultation', body: 'very private sentence' })
    const a = await account('Clara Hidden'); await a.post('/bookings', booking({ doctorId: 'dr-koch' }))
    let dump = ''
    for (const { name } of (await t.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '%\\_cf\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'").all<any>()).results) dump += JSON.stringify((await t.DB.prepare(`SELECT * FROM ${name}`).all()).results)
    expect(dump).toContain(id) // the dump is not empty
    for (const s of ['784198012345671', 'very private sentence', 'Clara Hidden', 'secret.example', 'warfarin', '5550101', '5550102', 'rash after', doc.secret, doc.recovery[0]]) expect(dump.includes(s), s).toBe(false)

    const chart = (await doc.get('/patients/' + id)).data
    expect(chart.identifiers[0].value).toBe('784198012345671'); expect(chart.notes[0].body).toBe('very private sentence')
    expect((await desk.get('/patients?q=784-1980-1234567-1')).data.map((p: any) => p.id)).toEqual([id])
    expect((await desk.post('/patients', person({ identifiers: [{ type: 'emirates_id', value: '784198012345671' }] }))).json.error).toBe('duplicate_identifier')
  })
  it('a value moved to another row, or read with another key, does not open', async () => {
    const v = await vault('k'.repeat(40)), s = await v.seal('note:1', 'x')
    expect(await v.open('note:1', s)).toBe('x')
    await expect(v.open('note:2', s)).rejects.toThrow(); await expect((await vault('j'.repeat(40))).open('note:1', s)).rejects.toThrow()
    const long = 'ä'.repeat(50_000); expect(await v.open('n', await v.seal('n', long))).toBe(long)
  })
})

describe('second copy of the access log fingerprint', () => {
  it('finds a log that was cut off, which the log alone cannot', async () => {
    t.env.KV = t.KV
    await t.admin.get('/staff'); await t.admin.get('/audit')
    const good = (await t.admin.get('/audit/verify')).data
    expect(good).toMatchObject({ intact: true, copies: 1 })
    const key = (await t.KV.list()).keys[0]
    await t.DB.batch([t.DB.prepare('DROP TRIGGER IF EXISTS ehr_audit_no_delete'), t.DB.prepare('DROP TRIGGER IF EXISTS ehr_audit_no_update'), t.DB.prepare('DELETE FROM ehr_audit WHERE seq >= ?').bind((key.metadata as any).seq)])
    expect((await t.admin.get('/audit/verify')).data).toMatchObject({ intact: false, brokenAt: (key.metadata as any).seq })
    delete t.env.KV
    expect((await t.admin.get('/audit/verify')).data).toMatchObject({ intact: true, copies: null })
  })
})
