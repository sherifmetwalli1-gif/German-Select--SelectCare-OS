// @ts-ignore This project has no Node types.
import { createServer } from 'node:http'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PASSWORD, setup } from './harness'
import { localAt } from '../src/platform/schedule'
import { render, type AccountKind, type BookingKind } from '../src/platform/mail-texts'
import { mailConfig } from '../src/platform/mail'
// @ts-ignore Plain JavaScript, deployed on its own.
import cron from '../deploy/cron-worker/index.js'

vi.spyOn(console, 'log').mockImplementation(() => {})
const errors = vi.spyOn(console, 'error').mockImplementation(() => {})

const JOB = 'job-secret-for-tests-0123456789abcdef', SITE = 'https://care.example', NEXT = 'another long password'
let t: Awaited<ReturnType<typeof setup>>, doc: any, desk: any, auditor: any, far: any, types: any[], server: any
let got: any[] = [], answer: (n: number) => number = () => 200
const week = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, from: '08:00', to: '18:00' }))
beforeAll(async () => {
  server = createServer((q: any, r: any) => {
    let s = ''; q.on('data', (d: any) => (s += d)); q.on('end', () => { got.push({ headers: q.headers, ...JSON.parse(s) }); r.statusCode = answer(got.length); r.end(JSON.stringify({ id: 'x', message: 'refused ' + s })) })
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  t = await setup({ country: 'DE' })
  Object.assign(t.env, { MAIL_URL: `http://127.0.0.1:${(server.address() as any).port}/emails`, MAIL_KEY: 'mail-key', MAIL_FROM: 'Praxis <termine@care.example>', SITE_URL: SITE, JOB_SECRET: JOB })
  doc = await t.member('physician', 'Doc'); desk = await t.member('reception', 'Desk'); auditor = await t.member('auditor', 'Auditor'); far = await t.member('reception', 'Far')
  await t.DB.prepare("INSERT INTO ehr_facilities (id, name, country, created_at) VALUES ('facility-2', 'Other Clinic', 'DE', '2099')").run()
  await t.DB.prepare("UPDATE ehr_staff SET facility_id = 'facility-2' WHERE id = ?").bind(far.id).run()
  await desk.put('/doctors/dr-metwalli/hours', { hours: week })
  types = (await desk.get('/calendar')).data.types
})
beforeEach(() => { got = []; answer = () => 200; errors.mockClear() })
afterAll(async () => { server.close(); await t.mf.dispose() })

let n = 0
const day = (i: number) => new Date(Date.now() + i * 86_400_000).toISOString().slice(0, 10)
const typeId = (video: boolean) => types.find((x) => (x.mode === 'telemedicine') === video && x.minutes >= 20).id
const slot = async (video = false) => { const x = (await t.patient().get(`/bookings/times?doctor=dr-metwalli&type=${typeId(video)}&from=${day(3)}`)).data.times; return { newDate: x[0].date, newTime: x[0].time } }
const book = async (c: any = t.patient(), more: any = {}, video = false) => {
  const s = await slot(video)
  return c.post('/bookings', { doctorId: 'dr-metwalli', visitTypeId: typeId(video), date: s.newDate, time: s.newTime, patientName: 'Gerda Geheim', patientEmail: `g${++n}@private.example`, patientPhone: '+49 170 777', notes: 'Knoten in der Brust', language: 'de', ...more })
}
const register = async (more = {}) => { const c = t.patient(), email = `a${++n}@private.example`; expect((await c.post('/account/register', { name: 'Anna Konto', email, password: PASSWORD, language: 'en', ...more })).status).toBe(201); return Object.assign(c, { email }) }
const outbox = async (where = '1=1', ...a: any[]) => (await t.DB.prepare(`SELECT * FROM mail_outbox WHERE ${where} ORDER BY created_at`).bind(...a).all<any>()).results
const job = async (key = JOB) => { const r = await t.app.request('/api/jobs/mail', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: '{}' }, t.env); return { status: r.status, data: ((await r.json()) as any).data } }
const due = () => t.DB.prepare("UPDATE mail_outbox SET next_at = '2020' WHERE status IN ('waiting','sending')").run()
const linkIn = (m: any) => { const x = /#booking=([\w-]+)\.(\w+)/.exec(m.text)!; return { id: x[1], code: { 'X-Booking-Code': x[2] } } }
const tokenIn = (m: any, kind = 'reset') => new RegExp(`${SITE.replace(/\./g, '\\.')}/account\\?lang=\\w+#${kind}=(\\w+)`).exec(m.text)![1]
/** Everything a mailbox must never show. */
const PRIVATE = /Knoten|Brust|Gerda|Geheim|Metwalli|Erstgespräch|consultation|Kontrolltermin|\+49|surg|chirurg/i

describe('set-up', () => {
  it('needs all four settings, HTTPS and a clean sender', () => {
    const good = { MAIL_URL: 'https://api.mail.example/emails', MAIL_KEY: 'k', MAIL_FROM: 'Praxis Süd <a@b.example>', SITE_URL: 'https://x.example/ignored' }
    expect(mailConfig(good)).toMatchObject({ site: 'https://x.example' })
    for (const bad of [{ MAIL_URL: 'http://api.mail.example' }, { MAIL_URL: '' }, { MAIL_KEY: '' }, { MAIL_KEY: 'a\nb' }, { MAIL_FROM: 'x' }, { MAIL_FROM: 'a <a@b.example>\r\nBcc: c <c@d.example>' }, { SITE_URL: 'http://x.example' }, { SITE_URL: undefined }]) expect(mailConfig({ ...good, ...bad }), JSON.stringify(bad)).toBeNull()
  })
  it('without it nothing is promised, queued or sent, and bookings work as before', async () => {
    const { MAIL_KEY } = t.env, before = (await outbox()).length; t.env.MAIL_KEY = ''
    try {
      const r = await book(undefined, { reminder: true }); expect(r.status).toBe(201); expect(r.data.mailed).toBe(false); expect(r.data.booking).toMatchObject({ mail: false, reminder: false })
      expect((await t.patient().get('/bookings/options')).data.mail).toBe(false); expect((await desk.get('/calendar')).data.mail).toBe(false)
      expect((await desk.post(`/bookings/${r.data.booking.id}/status`, { status: 'confirmed' })).data.mailed).toBe(false)
      expect((await desk.post(`/bookings/${r.data.booking.id}/message`)).status).toBe(409)
      const a = await register(); expect((await t.patient().post('/account/forgot', { email: a.email })).json.error).toBe('mail_off')
      expect((await job()).data).toMatchObject({ sent: 0, reminders: 0 }); expect(got).toEqual([]); expect((await outbox()).length).toBe(before)
    } finally { t.env.MAIL_KEY = MAIL_KEY }
  })
})

describe('messages about bookings', () => {
  it('received, confirmed, moved and cancelled each arrive once, without health details', async () => {
    const r = await book(), id = r.data.booking.id; expect(r.data.mailed).toBe(true)
    await desk.post(`/bookings/${id}/status`, { status: 'confirmed' })
    const s = await slot(); await desk.post(`/bookings/${id}/move`, { date: s.newDate, time: s.newTime })
    await desk.post(`/bookings/${id}/status`, { status: 'cancelled' })
    expect(got.map((m) => m.subject)).toEqual(['Ihre Terminanfrage', 'Ihr Termin ist bestätigt', 'Ihr Termin wurde verschoben', 'Ihr Termin wurde abgesagt'])
    for (const m of got) {
      expect(m.to).toEqual([r.data.booking.patientEmail]); expect(m.from).toBe('Praxis <termine@care.example>'); expect(m.headers.authorization).toBe('Bearer mail-key')
      expect(m.text).toContain('Test Clinic'); expect(m.text).toContain(`${SITE}/account?lang=de#booking=${id}.`); expect(m.subject).not.toContain('Test Clinic')
      expect(JSON.stringify([m.subject, m.text, m.html])).not.toMatch(PRIVATE)
    }
    expect(got[0].text).toContain(r.data.booking.time); expect(got[2].text).toContain(s.newTime)
    expect(new Set(got.map((m) => m.headers['idempotency-key'])).size).toBe(4)
    await due(); await job(); expect(got).toHaveLength(4)
    const rows = await outbox('booking_id = ?', id); expect(rows.map((x) => x.status)).toEqual(['sent', 'sent', 'sent', 'sent']); expect(rows.every((x) => x.recipient === null && x.content === null)).toBe(true)
  })
  it('the emailed link opens the booking, and a new link from staff stops it', async () => {
    const r = await book(), { id, code } = linkIn(got[0]), guest = t.patient()
    expect(code['X-Booking-Code']).not.toBe(r.data.code)
    expect((await guest.get('/bookings/' + id, code)).status).toBe(200); expect((await guest.get('/bookings/' + id, { 'X-Booking-Code': r.data.code })).status).toBe(200)
    const other = (await book()).data.booking.id; expect((await guest.get('/bookings/' + other, code)).status).toBe(404)
    await desk.post(`/bookings/${id}/link`); expect((await guest.get('/bookings/' + id, code)).status).toBe(404)
  })
  it('a patient moving and cancelling is told too, and two clicks give one email', async () => {
    await book(); const { id, code } = linkIn(got[0]), c = t.patient(), s = await slot()
    expect((await c.post(`/bookings/${id}/reschedule`, s, code)).status).toBe(200); expect(got[1].text).toContain('Wir bestätigen Ihnen die neue Zeit noch.')
    expect((await Promise.all([1, 2, 3].map(() => c.post(`/bookings/${id}/cancel`, {}, code)))).map((x) => x.status).sort()).toEqual([200, 409, 409])
    expect(got).toHaveLength(3)
  })
  it('speaks the language of the patient; Arabic runs from right to left', async () => {
    await book(undefined, { language: 'ar' }); await book(undefined, { language: 'en' })
    expect(got[0].html).toContain('<html lang="ar" dir="rtl">'); expect(got[0].subject).toBe('طلب الموعد'); expect(got[1].html).toContain('<html lang="en" dir="ltr">'); expect(got[1].subject).toBe('Your appointment request')
  })
  it('a series is one email with every time', async () => {
    const s = await slot(), r = await desk.post('/bookings', { doctorId: 'dr-metwalli', visitTypeId: typeId(false), date: s.newDate, time: '19:00', repeat: 3, everyDays: 7, patientName: 'Serie', patientEmail: 'serie@private.example', language: 'en' })
    expect(r.data).toMatchObject({ mailed: true, taken: [] }); expect(got).toHaveLength(1); expect(got[0].text.match(/#booking=/g)).toHaveLength(3)
    const list = (await desk.get(`/bookings?from=${s.newDate}&days=31`)).data.bookings.filter((b: any) => b.name === 'Serie'); expect(list.map((b: any) => b.message.status)).toEqual(['sent', 'sent', 'sent'])
    await desk.post('/bookings', { doctorId: 'dr-metwalli', visitTypeId: typeId(false), date: s.newDate, time: '20:00', patientName: 'Still', patientEmail: 'still@private.example', inform: false }); expect(got).toHaveLength(1)
  })
  it('from the waiting list: the agreed time is confirmed by email', async () => {
    await t.patient().post('/bookings/waitlist', { doctorId: 'dr-metwalli', visitTypeId: typeId(false), patientName: 'Willi', patientEmail: 'willi@private.example', patientPhone: '1', note: 'Knoten', language: 'ar', reminder: true }); expect(got).toHaveLength(0)
    const w = (await desk.get('/waitlist')).data[0], s = await slot(), r = await desk.post(`/waitlist/${w.id}/book`, { date: s.newDate, time: s.newTime })
    expect(r.data.mailed).toBe(true); expect(got[0].subject).toBe('تم تأكيد موعدك'); expect(got[0].text).not.toMatch(PRIVATE)
    expect((await t.DB.prepare('SELECT language, reminder FROM bookings WHERE id = ?').bind(r.data.id).first())).toEqual({ language: 'ar', reminder: 1 })
  })
  it('names and addresses can add neither markup nor recipients', async () => {
    const odd = await book(undefined, { patientEmail: 'a,victim@private.example' }); expect(odd.status).toBe(201); expect(odd.data.mailed).toBe(false); expect(got).toHaveLength(0)
    expect((await outbox('booking_id = ?', odd.data.booking.id))[0]).toMatchObject({ status: 'failed', reason: 'address', recipient: null })
    const m = render('confirmed', { language: 'en', clinic: 'A & B <script>x</script>\r\nBcc: v@x.example', items: [{ id: '1', date: '2030-01-02', time: '09:00', video: false, pending: false, link: 'https://x.example/"><b>', join: '' }] })
    expect(m.html).not.toMatch(/<script|<b>/); expect(m.html).toContain('A &#38; B &#60;script&#62;'); expect(m.text).not.toMatch(/\nBcc/)
    for (const k of ['received', 'confirmed', 'moved', 'cancelled', 'reminder', 'video', 'reset', 'changed', 'code', 'confirm'] as (BookingKind | AccountKind)[]) for (const language of ['de', 'en', 'ar'] as const) { const x = render(k, { language, clinic: 'C', link: 'https://x.example' }); expect(x.subject).not.toMatch(/[\r\n]|undefined/); expect(x.text + x.html).not.toContain('undefined') }
  })
})

describe('failure and retry', () => {
  it('a broken mail service never breaks a booking; the retry is the same message', async () => {
    answer = () => 500; const r = await book(), id = r.data.booking.id; expect(r.status).toBe(201)
    let [x] = await outbox('booking_id = ?', id); expect(x).toMatchObject({ status: 'waiting', attempts: 1, reason: 'busy' }); expect(x.next_at > new Date().toISOString()).toBe(true)
    // Sealed while it waits, and neither address nor text in the log.
    expect(JSON.stringify(x)).not.toContain(r.data.booking.patientEmail); expect(x.recipient).toMatch(/^v1\./); expect(x.content).toMatch(/^v1\./)
    expect(JSON.stringify(errors.mock.calls)).not.toMatch(/private\.example|booking=/)
    await job(); expect(got).toHaveLength(1) // not due yet
    answer = () => 200; await due(); expect((await job()).data.sent).toBe(1)
    expect(got).toHaveLength(2); expect(got[1].headers['idempotency-key']).toBe(got[0].headers['idempotency-key']); expect(got[1].text).toBe(got[0].text)
    ;[x] = await outbox('booking_id = ?', id); expect(x).toMatchObject({ status: 'sent', attempts: 2 })
  })
  it('gives up after six attempts, at once when refused, and when it took too long', async () => {
    answer = () => 503; const a = (await book()).data.booking.id; for (let i = 0; i < 8; i++) { await due(); await job() }
    expect(got).toHaveLength(6); expect((await outbox('booking_id = ?', a))[0]).toMatchObject({ status: 'failed', reason: 'busy', recipient: null })
    answer = () => 422; const b = (await book()).data.booking.id; expect((await outbox('booking_id = ?', b))[0]).toMatchObject({ status: 'failed', reason: 'rejected' })
    answer = () => 401; const c = (await book()).data.booking.id; await t.DB.prepare("UPDATE mail_outbox SET expires_at = '2020' WHERE booking_id = ?").bind(c).run(); await job()
    expect((await outbox('booking_id = ?', c))[0]).toMatchObject({ status: 'failed', reason: 'settings', content: null })
  })
  it('an unreachable service counts as failed attempt', async () => {
    const { MAIL_URL } = t.env; t.env.MAIL_URL = 'http://127.0.0.1:1/'
    try { const r = await book(); expect(r.status).toBe(201); expect((await outbox('booking_id = ?', r.data.booking.id))[0].reason).toBe('network') } finally { t.env.MAIL_URL = MAIL_URL; await t.DB.prepare("DELETE FROM mail_outbox WHERE status = 'waiting'").run() }
  })
  it('workers running at the same moment send once', async () => {
    answer = () => 500; await book(); answer = () => 200; got = []; await due()
    await Promise.all(Array.from({ length: 6 }, () => job())); expect(got).toHaveLength(1)
  })
  it('an outdated message is dropped, not sent late', async () => {
    answer = () => 500; const id = (await book()).data.booking.id; answer = () => 200
    await desk.post(`/bookings/${id}/status`, { status: 'confirmed' }); await due(); await job()
    expect(got.map((m) => m.subject)).toEqual(['Ihre Terminanfrage', 'Ihr Termin ist bestätigt']); expect((await outbox('booking_id = ?', id))[0].status).toBe('skipped')
  })
})

describe('reminders', () => {
  const at = async (id: string, hours: number) => { const x = localAt('DE', Date.now() + hours * 3_600_000 - 60_000 * (n % 40)); await t.DB.prepare('UPDATE bookings SET date = ?, time = ?, end_time = ? WHERE id = ?').bind(x.slice(0, 10), x.slice(11), '24:00', id).run() }
  const make = async (reminder: boolean, hours: number, video = false) => { const id = (await book(undefined, { reminder }, video)).data.booking.id; await desk.post(`/bookings/${id}/status`, { status: 'confirmed' }); await at(id, hours); return id }
  it('go out once, only with agreement, and can be turned off', async () => {
    const yes = await make(true, 20), no = await make(false, 21), early = await make(true, 30); got = []
    expect((await job()).data.reminders).toBe(1); expect(got).toHaveLength(1); expect(got[0].subject).toBe('Erinnerung an Ihren Termin'); expect(got[0].text).not.toMatch(PRIVATE)
    await job(); await job(); expect(got).toHaveLength(1); expect(linkIn(got[0]).id).toBe(yes); expect(await outbox("kind = 'reminder' AND booking_id IN (?, ?)", no, early)).toEqual([])
    const { code } = linkIn(got[0]); await at(early, 22)
    const own = (await desk.post(`/bookings/${early}/link`)).data.code
    expect((await t.patient().post(`/bookings/${early}/reminder`, { on: false }, { 'X-Booking-Code': own })).data.reminder).toBe(false); expect((await t.patient().post(`/bookings/${early}/reminder`, { on: true }, code)).status).toBe(404)
    await job(); expect(got).toHaveLength(1)
  })
  it('a video appointment gets the link to the waiting room, an hour before again', async () => {
    const id = await make(true, 20, true); got = []; await job(); expect(got[0].text).toContain(`${SITE}/video?lang=de#booking=${id}.`)
    await at(id, 0.95); await job(); await job()
    expect(got.map((m) => m.subject)).toEqual(['Erinnerung an Ihren Termin', 'Ihr Videotermin beginnt bald'])
  })
  it('the job needs its secret; the cron Worker brings it', async () => {
    for (const k of ['', 'wrong', JOB + 'x', JOB.slice(1)]) expect((await job(k)).status).toBe(403)
    const { JOB_SECRET } = t.env; t.env.JOB_SECRET = 'short'; expect((await job('short')).status).toBe(503); t.env.JOB_SECRET = JOB_SECRET
    const real = globalThis.fetch, seen: string[] = []
    globalThis.fetch = (async (u: any, o: any) => { if (!String(u).startsWith(SITE)) return real(u, o); seen.push(String(u)); return t.app.request(new URL(u).pathname, o, t.env) }) as any
    try { await cron.scheduled({}, { SITE_URL: SITE, JOB_SECRET: JOB }); await expect(cron.scheduled({}, { SITE_URL: SITE, JOB_SECRET: 'no' })).rejects.toThrow('403') } finally { globalThis.fetch = real }
    expect(seen[0]).toBe(SITE + '/api/jobs/mail')
  })
})

describe('what staff see', () => {
  it('sent, waiting, failed, and a button that does not double', async () => {
    answer = () => 500; const b = (await book()).data.booking, see = async () => (await desk.get(`/bookings?from=${b.date}`)).data.bookings.find((x: any) => x.id === b.id).message
    expect(await see()).toMatchObject({ status: 'waiting', reason: 'busy' }); answer = () => 200
    expect((await desk.post(`/bookings/${b.id}/message`)).status).toBe(200); expect(await see()).toMatchObject({ status: 'sent' }); expect(got).toHaveLength(2); expect(got[1].headers['idempotency-key']).toBe(got[0].headers['idempotency-key'])
    await t.DB.prepare("UPDATE mail_outbox SET dedupe = id WHERE booking_id = ?").bind(b.id).run(); answer = () => 500; await desk.post(`/bookings/${b.id}/message`); expect(await see()).toMatchObject({ status: 'waiting' }); answer = () => 200; await due(); await job(); expect(await see()).toMatchObject({ status: 'sent' }); await t.DB.prepare('UPDATE mail_outbox SET dedupe = id WHERE booking_id = ?').bind(b.id).run(); got.length = 2
    // A double click is one new email.
    await Promise.all([1, 2, 3].map(() => desk.post(`/bookings/${b.id}/message`))); expect(got.length).toBeLessThanOrEqual(4); expect(got.length).toBeGreaterThanOrEqual(3)
    answer = () => 400; await desk.post(`/bookings/${b.id}/status`, { status: 'confirmed' }); expect(await see()).toMatchObject({ status: 'failed', reason: 'rejected' })
    expect((await t.DB.prepare("SELECT COUNT(*) AS n FROM ehr_audit WHERE action = 'send_message' AND resource_id = ?").bind(b.id).first<any>()).n).toBeGreaterThanOrEqual(2)
    expect((await doc.get(`/bookings?from=${b.date}`)).data.bookings.find((x: any) => x.id === b.id).message.status).toBe('failed')
  })
  it('only roles that manage appointments, and only their own clinic', async () => {
    const b = (await book()).data.booking; got = []
    expect((await auditor.post(`/bookings/${b.id}/message`)).status).toBe(403); expect((await auditor.post('/account-codes', { email: 'x@y.example', identityChecked: true })).status).toBe(403)
    expect((await far.post(`/bookings/${b.id}/message`)).status).toBe(404); expect((await far.get(`/bookings?from=${b.date}`)).data.bookings).toEqual([])
    expect((await t.client().post(`/bookings/${b.id}/message`)).status).toBe(401); expect(got).toHaveLength(0)
  })
})

describe('forgotten password by email', () => {
  it('link, new password, all other sessions end, the owner is told; the link works once', async () => {
    const a = await register(); got = []
    expect((await t.patient().post('/account/forgot', { email: a.email.toUpperCase(), language: 'de' })).status).toBe(200)
    expect(got).toHaveLength(1); expect(got[0].to).toEqual([a.email]); expect(got[0].subject).toBe('Set a new password'); expect(got[0].text).not.toContain('Anna')
    const token = tokenIn(got[0]); expect(got[0].text).not.toMatch(/[?&](token|reset)=/)
    expect(JSON.stringify((await t.DB.prepare('SELECT * FROM account_tokens').all()).results)).not.toContain(token)
    expect((await t.patient().post('/account/reset', { token, password: 'short' })).status).toBe(400)
    const tries = await Promise.all([NEXT, NEXT + '2'].map((password) => t.patient().post('/account/reset', { token, password }))); expect(tries.map((r) => r.status).sort()).toEqual([200, 400])
    const now = tries[0].status === 200 ? NEXT : NEXT + '2'
    expect((await a.get('/account/me')).status).toBe(401); expect((await t.patient().post('/account/login', { email: a.email, password: PASSWORD })).status).toBe(401)
    const c = t.patient(); expect((await c.post('/account/login', { email: a.email, password: now })).status).toBe(200); expect((await c.get('/account/me')).data).toMatchObject({ emailConfirmed: true })
    expect(got.map((m) => m.subject)).toEqual(['Set a new password', 'Your password was changed']); expect((await t.patient().post('/account/reset', { token, password: NEXT })).status).toBe(400)
  })
  it('expires after 30 minutes, opens a locked account, and voids the other links', async () => {
    const a = await register(); got = []; await t.patient().post('/account/forgot', { email: a.email }); await t.patient().post('/account/forgot', { email: a.email })
    const [one, two] = got.map((m) => tokenIn(m)), row = await t.DB.prepare('SELECT created_at, expires_at FROM account_tokens WHERE account_id = (SELECT account_id FROM mail_outbox WHERE id = ?) AND purpose = ? LIMIT 1').bind(got[0].headers['idempotency-key'], 'reset').first<any>()
    expect(Date.parse(row.expires_at) - Date.parse(row.created_at)).toBeLessThanOrEqual(30 * 60_000 + 50)
    for (let i = 0; i < 10; i++) await t.patient().post('/account/login', { email: a.email, password: 'wrong' })
    expect((await t.patient().post('/account/reset', { token: one, password: NEXT })).status).toBe(200); expect((await t.patient().post('/account/login', { email: a.email, password: NEXT })).status).toBe(200)
    expect((await t.patient().post('/account/reset', { token: two, password: NEXT })).status).toBe(400)
    got = []; await t.patient().post('/account/forgot', { email: a.email }); const late = tokenIn(got[0]); await t.DB.prepare("UPDATE account_tokens SET expires_at = '2020' WHERE purpose = 'reset'").run()
    expect((await t.patient().post('/account/reset', { token: late, password: NEXT })).status).toBe(400)
  })
  it('answers the same for unknown addresses, before anything is looked up', async () => {
    const a = await register(); got = []
    const ask = async (email: string) => {
      // The clinic's real server hands the work to waitUntil. Count what happens before the answer.
      const jobs: Promise<any>[] = [], sql: string[] = [], DB = new Proxy(t.env.DB, { get: (o, k) => (k === 'prepare' ? (s: string) => { if (!jobs.length) sql.push(s); return o.prepare(s) } : typeof o[k] === 'function' ? o[k].bind(o) : o[k]) })
      const r = await t.app.request('/api/account/forgot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) }, { ...t.env, DB }, { waitUntil: (p: any) => jobs.push(p), passThroughOnException() {} } as any)
      const body = await r.text(), mails = got.length; await Promise.all(jobs); return { status: r.status, body, sql: sql.join('\n'), mails }
    }
    const known = await ask(a.email), unknown = await ask('nobody@private.example')
    expect({ ...unknown, mails: 0 }).toEqual(known); expect(got).toHaveLength(1); expect(known.status).toBe(200)
  })
  it('is limited per address of the visitor and per account', async () => {
    const a = await register(), ip = { 'CF-Connecting-IP': '203.0.113.77' }; got = []
    const s = []; for (let i = 0; i < 6; i++) s.push((await t.patient().post('/account/forgot', { email: `no${i}@private.example` }, ip)).status); expect(s).toEqual([200, 200, 200, 200, 200, 429])
    for (let i = 0; i < 5; i++) expect((await t.patient().post('/account/forgot', { email: a.email })).status).toBe(200); expect(got).toHaveLength(3)
    // The first link still works, so nobody can lock the owner out by asking again and again.
    expect((await t.patient().post('/account/reset', { token: tokenIn(got[0]), password: NEXT })).status).toBe(200)
  })
  it('the owner hears about a normal change of password too', async () => {
    const a = await register(); got = []; expect((await a.post('/account/password', { current: PASSWORD, next: NEXT })).status).toBe(200); expect(got[0].subject).toBe('Your password was changed'); expect((await a.get('/account/me')).status).toBe(200)
  })
})

describe('forgotten password with a code from the clinic', () => {
  const ask = (c: any, email: string, more = {}) => c.post('/account-codes', { email, identityChecked: true, ...more })
  it('needs the identity check, is logged, works once, also written by hand and without email', async () => {
    const a = await register(), { MAIL_KEY } = t.env; t.env.MAIL_KEY = ''
    try {
      expect((await ask(desk, a.email, { identityChecked: false })).status).toBe(400)
      const { code } = (await ask(desk, a.email)).data; expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/)
      const log = await t.DB.prepare("SELECT * FROM ehr_audit WHERE resource = 'password_code' ORDER BY seq DESC LIMIT 1").first<any>(); expect(log).toMatchObject({ action: 'create', staff_id: desk.id, detail: 'identity checked' }); expect(JSON.stringify(log)).not.toContain(code)
      const use = (x: string, email = a.email) => t.patient().post('/account/reset', { email, code: x, password: NEXT })
      expect((await use(code, 'other@private.example')).status).toBe(400); expect((await use('AAAAA-AAAAA')).status).toBe(400)
      expect((await use(` ${code.toLowerCase().replace('-', ' ')} `)).status).toBe(200); expect((await use(code)).status).toBe(400)
      expect((await a.get('/account/me')).status).toBe(401); expect((await t.patient().post('/account/login', { email: a.email, password: NEXT })).status).toBe(200)
    } finally { t.env.MAIL_KEY = MAIL_KEY }
  })
  it('ten wrong guesses or a newer code end it, and the owner is told', async () => {
    const a = await register(); got = []; const first = (await ask(desk, a.email)).data.code; expect(got[0].subject).toBe('Code for a new password'); expect(got[0].text).not.toContain(first)
    const { code } = (await ask(desk, a.email)).data, use = (x: string) => t.patient().post('/account/reset', { email: a.email, code: x, password: NEXT })
    expect((await use(first)).status).toBe(400); await Promise.all(Array.from({ length: 9 }, () => use('AAAAA-AAAAB'))); expect((await use(code)).status).toBe(400)
    const again = (await ask(desk, a.email)).data.code; await t.DB.prepare("UPDATE account_tokens SET expires_at = '2020' WHERE purpose = 'code'").run(); expect((await use(again)).status).toBe(400)
  })
  it('another clinic cannot get one', async () => {
    const a = await register(); expect((await ask(far, a.email)).status).toBe(404); await book(a); expect((await ask(far, a.email)).status).toBe(404); expect((await ask(desk, a.email)).status).toBe(200)
    const other = await register(), id = (await book(other)).data.booking.id; await t.DB.prepare("UPDATE bookings SET facility_id = 'facility-2' WHERE id = ?").bind(id).run()
    expect((await ask(desk, other.email)).status).toBe(404); expect((await ask(desk, 'nobody@private.example')).status).toBe(404); expect((await ask(far, other.email)).status).toBe(200)
  })
})

describe('email address and deletion', () => {
  it('the address can be confirmed; nobody needs it to sign in', async () => {
    got = []; const a = await register(); expect(got[0].subject).toBe('Please confirm your email address'); expect((await a.get('/account/me')).data).toMatchObject({ mail: true, emailConfirmed: false })
    expect((await t.patient().post('/account/login', { email: a.email, password: PASSWORD })).status).toBe(200)
    expect((await t.patient().post('/account/confirm', { token: 'nope' })).status).toBe(400); expect((await t.patient().post('/account/reset', { token: tokenIn(got[0], 'confirm'), password: NEXT })).status).toBe(400)
    const s = []; for (let i = 0; i < 3; i++) s.push((await a.post('/account/confirm/send', { language: 'de' })).status); expect(s).toEqual([200, 200, 429]); expect((await t.patient().post('/account/confirm/send')).status).toBe(401)
    expect((await t.patient().post('/account/confirm', { token: tokenIn(got[0], 'confirm') })).status).toBe(200); expect((await a.get('/account/me')).data.emailConfirmed).toBe(true)
  })
  it('messages go with the account and with the booking, and old ones after 90 days', async () => {
    const a = await register(); answer = () => 500; const id = (await book(a, { reminder: true })).data.booking.id, account = (await outbox('booking_id = ?', id))[0].account_id
    expect((await (await t.app.request('/api/account/export', { headers: { Cookie: a.cookie() } }, t.env)).json() as any).emails.map((x: any) => x.about)).toEqual(['confirm', 'received'])
    answer = () => 200; got = []; expect((await a.post('/account/delete', { password: PASSWORD })).status).toBe(200); expect(await outbox('account_id = ? OR booking_id = ?', account, id)).toEqual([]); await due(); await job(); expect(got.filter((m) => m.to[0] === a.email)).toEqual([])
    expect(await t.DB.prepare('SELECT reminder FROM bookings WHERE id = ?').bind(id).first()).toEqual({ reminder: 0 }); expect((await t.DB.prepare('SELECT COUNT(*) AS n FROM account_tokens WHERE account_id = ?').bind(account).first<any>()).n).toBe(0)
    const b = (await book()).data.booking.id; expect(await outbox('booking_id = ?', b)).toHaveLength(1); await t.DB.prepare('DELETE FROM bookings WHERE id = ?').bind(b).run(); expect(await outbox('booking_id = ?', b)).toEqual([])
    const c = (await book()).data.booking.id; await t.DB.prepare('UPDATE mail_outbox SET created_at = ? WHERE booking_id = ?').bind(new Date(Date.now() - 91 * 86_400_000).toISOString(), c).run(); await job(); expect(await outbox('booking_id = ?', c)).toEqual([])
  })
})
