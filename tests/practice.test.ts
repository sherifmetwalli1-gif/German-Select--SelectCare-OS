import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PASSWORD, person, setup } from './harness'
import { addDays, freeSlots, localAt, openTimes } from '../src/platform/schedule'
import { iceServers } from '../src/platform/video'

vi.spyOn(console, 'log').mockImplementation(() => {})
let t: Awaited<ReturnType<typeof setup>>, doc: any, other: any, nurse: any, desk: any, first: any, control: any, video: any
const D = 'dr-metwalli', today = () => localAt('DE').slice(0, 10)
/** The nth Monday from next week on. */
const monday = (n = 0) => { let d = addDays(today(), 3); while (new Date(d + 'T00:00Z').getUTCDay() !== 1) d = addDays(d, 1); return addDays(d, n * 7) }
beforeAll(async () => {
  t = await setup({ country: 'DE' }); doc = await t.member('physician', 'Doc'); other = await t.member('physician', 'Second'); nurse = await t.member('nurse', 'Nurse'); desk = await t.member('reception', 'Desk')
  const { types } = (await desk.get('/calendar')).data
  first = types.find((x: any) => x.minutes === 30); control = types.find((x: any) => x.minutes === 15); video = types.find((x: any) => x.mode === 'telemedicine')
  await desk.put(`/doctors/${D}/hours`, { hours: [{ weekday: 1, from: '09:00', to: '11:00' }] })
})
afterAll(() => t.mf.dispose())
const book = (more = {}) => ({ doctorId: D, visitTypeId: first.id, date: monday(), time: '09:00', patientName: 'Greta Guest', patientEmail: 'greta@secret.example', patientPhone: '+49 170 5550101', ...more })
const starts = async (type: any, date: string) => (await t.patient().get(`/bookings/times?doctor=${D}&type=${type.id}&from=${date}`)).data.times.filter((x: any) => x.date === date).map((x: any) => x.time)

describe('calendar', () => {
  it('offers only doctors with hours, and times that fit the visit', async () => {
    const o = (await t.patient().get('/bookings/options')).data
    expect(o.doctors.map((d: any) => d.id)).toEqual([D]); expect(o.types).toHaveLength(3); expect(JSON.stringify(o)).not.toContain('email'); expect(o.doctors[0].location).toBe((await t.DB.prepare('SELECT name FROM ehr_facilities').first<any>())!.name)
    expect(await starts(first, monday(1))).toEqual(['09:00', '09:30', '10:00', '10:30']); expect(await starts(control, monday(1))).toHaveLength(8)
    expect(await starts(first, addDays(monday(1), 1))).toEqual([])
  })
  it('a booking blocks every overlap, whatever its length', async () => {
    const m = monday(2)
    expect((await desk.post('/bookings', { ...book({ date: m, time: '09:15', visitTypeId: control.id }) })).status).toBe(201)
    expect(await starts(first, m)).toEqual(['09:30', '10:00', '10:30'])
    expect((await t.patient().post('/bookings', book({ date: m, time: '09:00' }))).json.error).toBe('slot_taken')
    expect((await desk.post('/bookings', book({ date: m, time: '09:20' }))).json.error).toBe('slot_taken')
    const race = await Promise.all(['10:00', '10:10', '10:20', '10:15'].map((time) => desk.post('/bookings', book({ date: m, time }))))
    expect(race.map((r: any) => r.status).sort()).toEqual([201, 409, 409, 409])
  })
  it('absences close the days and count the appointments they hit', async () => {
    const m = monday(3); await desk.post('/bookings', book({ date: m }))
    const r = await desk.post(`/doctors/${D}/absences`, { from: addDays(m, -1), to: m })
    expect(r.data.affected).toBe(1); expect(await starts(first, m)).toEqual([])
    expect((await t.patient().post('/bookings', book({ date: m, time: '10:00' }))).status).toBe(400)
    await desk.post(`/absences/${r.data.id}/delete`); expect(await starts(first, m)).toEqual(['09:30', '10:00', '10:30'])
  })
  it('refuses broken set-ups', async () => {
    for (const hours of [[{ weekday: 1, from: '10:00', to: '09:00' }], [{ weekday: 8, from: '09:00', to: '10:00' }], [{ weekday: 1, from: '09:00', to: '11:00' }, { weekday: 1, from: '10:30', to: '12:00' }], [{ weekday: 1, from: '9', to: '11:00' }], 'x']) expect((await desk.put(`/doctors/${D}/hours`, { hours })).status).toBe(400)
    expect((await desk.post('/visit-types', { nameDe: 'x', nameEn: 'x', minutes: 10, mode: 'onsite' })).status).toBe(403)
    expect((await t.admin.post('/visit-types', { nameDe: 'x', nameEn: 'x', minutes: 0, mode: 'onsite' })).status).toBe(400)
    for (const x of [{ date: '2020-01-06' }, { time: '23:50' }, { repeat: 99 }, { date: '2027-02-30' }]) expect((await desk.post('/bookings', book(x))).status, JSON.stringify(x)).toBe(400)
  })
  it('series skip taken days and say so', async () => {
    const m = monday(5); await desk.post('/bookings', book({ date: addDays(m, 7), time: '15:00' }))
    const r = await desk.post('/bookings', book({ date: m, time: '15:00', repeat: 3, everyDays: 7 }))
    expect(r.data.booked).toHaveLength(2); expect(r.data.taken).toEqual([addDays(m, 7)])
  })
  it('clocks: clinic time in summer and winter, across the change', async () => {
    expect(localAt('DE', Date.parse('2027-01-10T23:30Z'))).toBe('2027-01-11 00:30'); expect(localAt('DE', Date.parse('2027-07-10T22:30Z'))).toBe('2027-07-11 00:30'); expect(localAt('AE', Date.parse('2027-07-10T22:30Z'))).toBe('2027-07-11 02:30')
    vi.useFakeTimers({ now: Date.parse('2027-03-25T12:00Z'), toFake: ['Date'] })
    try { // Summer time starts on 28 March 2027; Monday the 29th keeps its hours.
      expect((await openTimes(t.DB, 'DE', D, 30, '2027-03-22', 14)).map((x) => x.date + ' ' + x.time)).toEqual(['09:00', '09:30', '10:00', '10:30'].map((x) => '2027-03-29 ' + x))
      expect((await freeSlots(t.DB, { id: D, location: '' })).map((s) => s.startTime)[0]).toBe('09:00')
    } finally { vi.useRealTimers() }
  })
})

describe('running the day', () => {
  it('status moves only forward, with undo, and cancelled stays cancelled', async () => {
    const id = (await desk.post('/bookings', book({ date: monday(4) }))).data.booked[0].id, to = (status: string) => desk.post(`/bookings/${id}/status`, { status }).then((r: any) => r.status)
    expect([await to('arrived'), await to('done'), await to('cancelled'), await to('arrived'), await to('done')]).toEqual([200, 200, 409, 200, 200])
    const x = (await desk.post('/bookings', book({ date: monday(4), time: '10:00' }))).data.booked[0].id
    expect((await desk.post(`/bookings/${x}/status`, { status: 'cancelled' })).status).toBe(200); expect((await desk.post(`/bookings/${x}/status`, { status: 'confirmed' })).json.error).toBe('cancelled')
    expect((await other.post('/bookings/nope/status', { status: 'done' })).status).toBe(404)
  })
  it('a new patient link replaces the old one', async () => {
    const b = (await desk.post('/bookings', book({ date: monday(4), time: '10:30' }))).data.booked[0], g = t.patient(), see = async (code: string) => (await g.get('/bookings/' + b.id, { 'X-Booking-Code': code })).status
    expect(await see(b.code)).toBe(200); const { code } = (await desk.post(`/bookings/${b.id}/link`)).data
    expect([await see(b.code), await see(code)]).toEqual([404, 200])
  })
  it('a freed time reaches the waiting list, and booking from it removes the entry', async () => {
    const m = monday(6), b = (await desk.post('/bookings', book({ date: m }))).data.booked[0]
    expect((await t.patient().post('/bookings/waitlist', { doctorId: D, visitTypeId: control.id, patientName: 'Willi Wait', patientEmail: 'w@secret.example', patientPhone: '1', notes: 'pain at night' })).status).toBe(201)
    expect((await desk.post(`/bookings/${b.id}/status`, { status: 'cancelled' })).data.waiting).toBe(1)
    const w = (await desk.get('/waitlist')).data[0]; expect(w.name).toBe('Willi Wait'); expect(JSON.stringify(w)).not.toContain('night'); expect((await doc.get('/waitlist')).data[0].note).toBe('pain at night')
    await desk.post('/bookings', book({ date: m, time: '10:00' })); expect((await desk.post(`/waitlist/${w.id}/book`, { date: m, time: '10:15' })).status).toBe(409); expect((await desk.get('/waitlist')).data).toHaveLength(1)
    expect((await desk.post(`/waitlist/${w.id}/book`, { date: m, time: '09:00' })).status).toBe(201); expect((await desk.get('/waitlist')).data).toHaveLength(0)
  })
  it('questionnaire: sealed, needs consent, seen by clinical staff only, and follows the booking into the record', async () => {
    const g = t.patient(), r = (await g.post('/bookings', book({ date: monday(7) }))).data, code = { 'X-Booking-Code': r.code }, path = `/bookings/${r.booking.id}/questionnaire`
    expect((await g.post(path, { medication: 'Warfarin', consent: true })).status).toBe(404); expect((await g.post(path, { medication: 'Warfarin' }, code)).status).toBe(400)
    expect((await g.post(path, { medication: 'Warfarin 5 mg', hacker: 'x', consent: true }, code)).status).toBe(200)
    expect(JSON.stringify((await t.DB.prepare('SELECT * FROM bookings').all()).results)).not.toMatch(/Warfarin|Greta|secret\.example/)
    const day = `/bookings?from=${monday(7)}`; expect(JSON.stringify((await desk.get(day)).data)).not.toContain('Warfarin'); expect((await nurse.get(day)).data.bookings[0].questionnaire).toEqual({ medication: 'Warfarin 5 mg' })
    const p = (await desk.post('/patients', person())).data
    expect((await desk.post(`/bookings/${r.booking.id}/patient`, { mrn: p.mrn.toLowerCase() })).data.patientId).toBe(p.id)
    expect((await doc.get('/patients/' + p.id)).data.questionnaires[0].answers.medication).toBe('Warfarin 5 mg')
    const office = (await desk.get('/patients/' + p.id)).data; expect(office.appointments).toHaveLength(1); expect(JSON.stringify(office)).not.toMatch(/Warfarin|"questionnaire"/)
  })
})

describe('the last 24 hours', () => {
  it('patients are told to call, and the server agrees', async () => {
    const soon = localAt('DE', Date.now() + 20 * 3600_000).slice(0, 10), b = (await desk.post('/bookings', { ...book({ date: soon, time: '00:05', visitTypeId: control.id, doctorId: 'dr-weber' }) })).data, late = (await desk.post('/bookings', book({ date: monday(8), time: '09:00' }))).data
    const g = t.patient()
    for (const [x, tooLate] of [[b, true], [late, false]] as const) {
      const y = x.booked[0], key = { 'X-Booking-Code': y.code }; expect((await g.get('/bookings/' + y.id, key)).data.tooLate).toBe(tooLate); expect((await g.post(`/bookings/${y.id}/cancel`, {}, key)).status).toBe(tooLate ? 409 : 200)
    }
  })
})

describe('video consultations', () => {
  const ask = (more = {}) => ({ name: 'Berta Test', phone: '+49 1', reason: 'rash after tablets', consent: true, ...more })
  it('without an appointment: only with consent and while a doctor takes requests', async () => {
    const p = t.patient()
    expect((await p.post('/video/join', ask())).json.error).toBe('no_doctor'); expect((await p.post('/video/join', ask({ consent: 'yes' }))).status).toBe(400)
    expect((await t.admin.post(`/staff/${doc.id}/doctor`, { doctorId: D })).status).toBe(200)
    expect((await t.admin.post(`/staff/${other.id}/doctor`, { doctorId: D })).status).toBe(409); expect((await t.admin.post(`/staff/${desk.id}/doctor`, { doctorId: D })).status).toBe(400)
    await other.post('/connect/on-call', { on: true }); expect((await p.get('/video/status?doctor=' + D)).data.doctorsOnline).toBe(0); expect((await p.post('/video/join', ask({ doctorId: D }))).json.error).toBe('no_doctor')
    await doc.post('/connect/on-call', { on: true }); expect((await p.get('/video/status?doctor=' + D)).data.doctorsOnline).toBe(1)
  })
  it('introduces exactly two browsers and then forgets the connection data', async () => {
    const p = t.patient(), { id, token } = (await p.post('/video/join', ask())).data, key = { 'X-Video-Token': token }, at = '/video/' + id
    expect((await p.get(at)).status).toBe(404); expect((await p.get(at, key)).data).toMatchObject({ status: 'waiting', ahead: 0, signals: [] })
    for (const c of [desk, nurse]) expect((await c.get('/connect')).status).toBe(403)
    expect((await doc.get('/connect')).data.requests[0]).toMatchObject({ id, name: 'Berta Test', reason: 'rash after tablets', booked: false }); expect((await doc.get('/connect?known=' + id)).data.requests).toEqual([{ id, status: 'waiting' }])
    expect((await p.post(at + '/signal', { message: { type: 'hello' } }, key)).status).toBe(400)
    const both = await Promise.all([doc.post(`/connect/${id}/accept`), other.post(`/connect/${id}/accept`)]); expect(both.map((r: any) => r.status).sort()).toEqual([200, 409])
    const mine = both[0].status === 200 ? doc : other, not = mine === doc ? other : doc
    for (const m of [{ type: 'offer', sdp: 'secret-sdp' }, { type: 'ice' }]) expect((await mine.post(`/connect/${id}/signal`, { message: m })).status).toBe(200)
    expect((await not.get('/connect/' + id)).status).toBe(404); expect((await not.post(`/connect/${id}/signal`, { message: {} })).status).toBe(404)
    const got = (await p.get(at + '?after=0', key)).data.signals; expect(got.map((s: any) => s.message.type)).toEqual(['offer', 'ice']); expect((await p.get(`${at}?after=${got[0].id}`, key)).data.signals).toHaveLength(1)
    await p.post(at + '/signal', { message: { type: 'answer' } }, key); expect((await mine.get('/connect/' + id)).data.signals.map((s: any) => s.message.type)).toEqual(['answer'])
    expect(JSON.stringify((await t.DB.prepare('SELECT * FROM video_signals').all()).results)).not.toContain('secret-sdp')
    expect((await p.post(at + '/signal', { message: { x: 'x'.repeat(30_000) } }, key)).status).toBe(400)
    expect((await not.post(`/connect/${id}/end`)).status).toBe(404); expect((await mine.post(`/connect/${id}/end`)).status).toBe(200)
    expect((await t.DB.prepare('SELECT COUNT(*) AS n FROM video_signals').first<any>())!.n).toBe(0); expect((await p.get(at, key)).data.status).toBe('completed')
  })
  it('by appointment: on the day, once confirmed, and the consent reaches the record', async () => {
    const p = (await desk.post('/patients', person())).data, at = localAt('DE').slice(11) < '23:00' ? '23:20' : '23:39'
    const b = (await desk.post('/bookings', { doctorId: D, visitTypeId: video.id, date: today(), time: at, patientId: p.id })).data.booked[0], code = { 'X-Booking-Code': b.code }, g = t.patient()
    expect((await g.post('/video/join', { bookingId: b.id, consent: true })).status).toBe(404)
    const a = (await g.post('/video/join', { bookingId: b.id, consent: true }, code)).data, c = (await g.post('/video/join', { bookingId: b.id, consent: true }, code)).data
    expect((await g.get('/video/' + a.id, { 'X-Video-Token': a.token })).data.status).toBe('cancelled') // came back, replaces the first
    expect((await desk.get('/bookings')).data.bookings.find((x: any) => x.id === b.id).status).toBe('arrived')
    await doc.post('/connect/on-call', { on: false }); expect((await doc.get('/connect')).data.requests.find((r: any) => r.id === c.id)).toMatchObject({ booked: true, patientId: p.id })
    expect((await doc.post(`/connect/${c.id}/accept`)).status).toBe(200); await doc.post(`/connect/${c.id}/end`)
    expect((await doc.get('/patients/' + p.id)).data.consents[0]).toMatchObject({ type: 'telehealth', method: 'electronic' }); expect((await desk.get('/bookings')).data.bookings.find((x: any) => x.id === b.id).status).toBe('done')
    for (const x of [{ date: monday(8), visitTypeId: video.id }, { date: today(), time: '22:00', visitTypeId: first.id }]) { const y = (await desk.post('/bookings', book(x))).data.booked[0]; expect((await g.post('/video/join', { bookingId: y.id, consent: true }, { 'X-Booking-Code': y.code })).status).toBeGreaterThanOrEqual(400) }
  })
  it('one address cannot flood the waiting room', async () => {
    await other.post('/connect/on-call', { on: true }); const codes = []
    for (let i = 0; i < 7; i++) codes.push((await t.patient().post('/video/join', ask(), { 'CF-Connecting-IP': '203.0.113.7' })).status)
    expect(codes.filter((x) => x === 429)).toHaveLength(2)
  })
  it('relay passwords follow the coturn scheme and expire', async () => {
    expect(await iceServers({} as any)).toEqual([])
    const [s]: any = await iceServers({ TURN_URLS: 'turn:a.example, turns:b.example', TURN_SECRET: 'north' } as any, 0)
    expect(s.urls).toEqual(['turn:a.example', 'turns:b.example']); expect(s.username).toBe('14400'); expect(s.credential).toMatch(/^[\w+/]{27}=$/)
  })
})

describe('texts and letters', () => {
  it('modules are shared by clinical staff', async () => {
    expect((await desk.get('/text-modules')).status).toBe(403)
    await doc.post('/text-modules', { shortcut: 'Wunde', body: 'Wunde reizlos.' }); await nurse.post('/text-modules', { shortcut: 'wunde', body: 'Wunde trocken.' })
    const m = (await doc.get('/text-modules')).data; expect(m).toHaveLength(1); expect(m[0].body).toBe('Wunde trocken.'); expect((await doc.post('/text-modules', { shortcut: 'two words', body: 'x' })).status).toBe(400)
  })
  it('letters are sealed, only physicians write them, and nobody can change them', async () => {
    const p = (await desk.post('/patients', person())).data, l = { recipient: 'Dr. Muster', subject: 'Bericht', body: 'Verlauf unauffällig' }
    for (const c of [desk, nurse]) expect((await c.post(`/patients/${p.id}/letters`, l)).status).toBe(403)
    expect((await doc.post(`/patients/${p.id}/letters`, l)).status).toBe(201); expect((await nurse.get('/patients/' + p.id)).data.letters[0]).toMatchObject(l); expect((await desk.get('/patients/' + p.id)).data.letters).toBeUndefined()
    expect(JSON.stringify((await t.DB.prepare('SELECT * FROM ehr_letters').all()).results)).not.toContain('unauff')
    await expect(t.DB.prepare("UPDATE ehr_letters SET body = 'x'").run()).rejects.toThrow(/locked/); await expect(t.DB.prepare('DELETE FROM ehr_letters').run()).rejects.toThrow(/deleted/)
  })
})

describe('patient data rights', () => {
  it('export holds everything of this account; deletion cancels what is ahead and removes the login', async () => {
    const a = t.patient(), email = 'anna@secret.example'; await a.post('/account/register', { name: 'Anna Test', email, password: PASSWORD })
    const id = (await a.post('/bookings', book({ date: monday(9), notes: 'my knee' }))).data.booking.id; await a.post('/bookings/waitlist', { doctorId: D, visitTypeId: control.id, patientName: 'Anna', patientEmail: email, patientPhone: '1' })
    const e = (await a.get('/account/export')).json; expect(e.bookings[0].details.notes).toBe('my knee'); expect(e.waitingList).toHaveLength(1); expect(JSON.stringify(e)).not.toMatch(/hash/); expect((await t.patient().get('/account/export')).status).toBe(401)
    expect((await a.post('/account/delete', { password: 'wrong' })).status).toBe(403); expect((await a.post('/account/delete', { password: PASSWORD })).status).toBe(200)
    expect((await a.get('/account/me')).status).toBe(401); expect((await t.patient().post('/account/login', { email, password: PASSWORD })).status).toBe(401)
    expect((await desk.get('/bookings?from=' + monday(9))).data.bookings.find((b: any) => b.id === id).status).toBe('cancelled'); expect((await desk.get('/waitlist')).data.filter((w: any) => w.name === 'Anna')).toHaveLength(0)
  })
})
