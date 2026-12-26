import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import {
  ApiError, ago, all, bad, emailField, insert, must, now, ok, onError, oneOf, password, readBody, requireJson, requireSetup, text, uuid,
  type Row, type Secrets,
} from '../ehr/http'
import { DUMMY_HASH, IDLE_SECONDS, checkPassword, countMiss, createSession, hashPassword, readSession } from '../ehr/security'
import { vault, type Vault } from '../ehr/vault'

/** Accounts, bookings and video requests of patients. Staff handle them in the clinical record (/ehr). */

export interface Doctor { id: string; name: string; specialization: string; location: string; consultation_fee: number }
type Env = { Bindings: Secrets; Variables: { vault: Vault; account: Row | null; requestId: string } }
type Ctx = Context<Env>

const HOUR = 3_600_000
const SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00']
const WEEKS = 12
const day = (offset: number) => new Date(Date.now() + offset * 24 * HOUR).toISOString().slice(0, 10)
const weekday = (date: string) => { const d = new Date(date + 'T00:00Z').getUTCDay(); return d !== 0 && d !== 6 }

/** The week's free slots of a doctor: office hours minus stored bookings. */
export async function freeSlots(db: D1Database | undefined, doctor: Doctor, week = 0) {
  const w = Number.isInteger(week) && week >= 0 && week < WEEKS ? week : 0
  const days = Array.from({ length: 7 }, (_, i) => day(1 + w * 7 + i))
  // Without the table (a site that is not set up yet) everything looks free, and booking itself says it is closed.
  const taken = db ? await db.prepare("SELECT date, time FROM bookings WHERE doctor_id = ? AND date BETWEEN ? AND ? AND status <> 'cancelled'").bind(doctor.id, days[0], days[6]).all<Row>().then((r) => r.results, () => []) : []
  const busy = new Set(taken.map((t) => `${t.date} ${t.time}`))
  return days.filter(weekday).flatMap((date) => SLOTS.filter((t) => !busy.has(`${date} ${t}`)).map((t) => ({
    id: `${doctor.id}-${date}-${t}`, doctorId: doctor.id, date, startTime: t, endTime: t.endsWith(':00') ? t.replace(':00', ':30') : String(Number(t.slice(0, 2)) + 1).padStart(2, '0') + ':00',
    duration: 30, available: true, type: 'onsite', location: doctor.location,
  })))
}

export function patientRoutes(doctors: Doctor[]) {
  const r = new Hono<Env>()
  r.onError(onError)

  const guard = async (c: Ctx, next: () => Promise<void>) => {
    c.header('Cache-Control', 'no-store')
    requireSetup(c.env)
    requireJson(c)
    c.set('vault', await vault(c.env.DATA_KEY))
    const s = await readSession('patient', getCookie(c, 'patient_session'), c.env.JWT_SECRET)
    const a = s && await c.env.DB.prepare('SELECT * FROM patient_accounts WHERE id = ? AND token_version = ?').bind(s.sub, s.v).first<Row>()
    c.set('account', a || null)
    if (a && Date.now() / 1000 - s.iat > 60) await startSession(c, s)
    await next()
  }
  for (const p of ['/account/*', '/bookings', '/bookings/*', '/instant-connect/*']) r.use(p, guard)

  const startSession = async (c: Ctx, s: { sub: string; v: number; start?: number }) => setCookie(c, 'patient_session', await createSession('patient', s, c.env.JWT_SECRET), {
    httpOnly: true, secure: true, sameSite: 'Strict', path: '/api', maxAge: IDLE_SECONDS,
  })
  const signedIn = (c: Ctx): Row => {
    const a = c.get('account')
    if (!a) throw new ApiError(401, 'signed_out', 'Please sign in.')
    return a
  }
  const details = async (c: Ctx, a: Row): Promise<Row> => JSON.parse(await c.get('vault').open('account:' + a.id, a.details))

  /** Counts recent rows from the same address, so one visitor cannot fill the calendar or the account list. */
  async function limit(c: Ctx, table: 'patient_accounts' | 'bookings', max: number): Promise<string | null> {
    const ip = c.req.header('CF-Connecting-IP')
    if (!ip) return null
    const hash = await c.get('vault').blind('ip', ip)
    const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ip_hash = ? AND created_at > ?`).bind(hash, ago(HOUR)).first<Row>()
    if (n!.n >= max) throw new ApiError(429, 'too_many', 'Too many requests. Please try again in an hour or call us.')
    return hash
  }
  async function facility(c: Ctx): Promise<string> {
    const f = await c.env.DB.prepare('SELECT id FROM ehr_facilities ORDER BY created_at LIMIT 1').first<Row>()
    // Nobody could read the request yet, so do not accept it.
    if (!f) throw new ApiError(503, 'not_configured', 'This service is not set up yet.')
    return f.id
  }

  // --- Account ---

  r.post('/account/register', async (c) => {
    const b = await readBody(c), email = emailField(b), id = uuid()
    const ip_hash = await limit(c, 'patient_accounts', 5)
    const row = {
      id, email_hash: await c.get('vault').blind('email', email), password_hash: await hashPassword(password(b, 'password')), ip_hash, created_at: now(),
      details: await c.get('vault').seal('account:' + id, JSON.stringify({ name: must(b, 'name', 120), email, phone: text(b, 'phone', 40) })),
    }
    try { await insert(c, 'patient_accounts', row).run() } catch (e) {
      if (String(e).includes('UNIQUE')) throw new ApiError(409, 'exists', 'This email cannot be used for a new account. If it is yours, sign in.')
      throw e
    }
    await startSession(c, { sub: id, v: 1 })
    return ok(c, null, 201)
  })

  r.post('/account/login', async (c) => {
    const b = await readBody(c)
    const a = await c.env.DB.prepare('SELECT * FROM patient_accounts WHERE email_hash = ?').bind(await c.get('vault').blind('email', String(b.email ?? '').trim().toLowerCase().slice(0, 200))).first<Row>()
    const locked = !!a?.locked_until && a.locked_until > now()
    const valid = await checkPassword(String(b.password ?? '').slice(0, 200), a?.password_hash ?? DUMMY_HASH)
    if (!a || locked || !valid) {
      if (a && !locked) await countMiss(c.env.DB, 'patient_accounts', a.id).run()
      throw new ApiError(401, 'login_failed', 'Email or password is wrong, or the account is locked for a few minutes.')
    }
    await c.env.DB.prepare('UPDATE patient_accounts SET failed_logins = 0, locked_until = NULL WHERE id = ?').bind(a.id).run()
    await startSession(c, { sub: a.id, v: a.token_version })
    return ok(c, null)
  })

  r.post('/account/logout', async (c) => {
    await c.env.DB.prepare('UPDATE patient_accounts SET token_version = token_version + 1 WHERE id = ?').bind(signedIn(c).id).run()
    deleteCookie(c, 'patient_session', { path: '/api', secure: true })
    return ok(c, null)
  })

  r.post('/account/password', async (c) => {
    const a = signedIn(c), b = await readBody(c)
    if (!(await checkPassword(String(b.current ?? '').slice(0, 200), a.password_hash))) throw new ApiError(403, 'login_failed', 'The current password is wrong.')
    await c.env.DB.prepare('UPDATE patient_accounts SET password_hash = ?, token_version = token_version + 1 WHERE id = ?').bind(await hashPassword(password(b, 'next')), a.id).run()
    await startSession(c, { sub: a.id, v: a.token_version + 1 })
    return ok(c, null)
  })

  r.get('/account/me', async (c) => {
    const a = signedIn(c)
    const rows = await all(c, 'SELECT * FROM bookings WHERE account_id = ? ORDER BY date DESC, time DESC LIMIT 100', a.id)
    return ok(c, { ...(await details(c, a)), bookings: await Promise.all(rows.map((x) => show(c, x))) })
  })

  // --- Bookings ---

  const show = async (c: Ctx, b: Row) => {
    const { name, email, phone, notes } = JSON.parse(await c.get('vault').open('booking:' + b.id, b.details))
    const d = doctors.find((x) => x.id === b.doctor_id)
    return {
      id: b.id, doctorId: b.doctor_id, doctorName: b.doctor_name, doctorSpecialization: d?.specialization ?? '', location: d?.location ?? '', date: b.date, time: b.time, duration: 30,
      consultationType: b.consultation_type, price: b.price, currency: b.currency, status: b.status, patientName: name, patientEmail: email, patientPhone: phone, notes,
    }
  }
  function slot(b: Row, dateKey: string, timeKey: string) {
    const date = must(b, dateKey, 10), time = must(b, timeKey, 5)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < day(1) || date > day(WEEKS * 7) || !weekday(date) || !SLOTS.includes(time)) throw bad('Please choose one of the times on offer.')
    return { date, time }
  }
  const taken = (e: unknown) => {
    if (String(e).includes('UNIQUE')) return new ApiError(409, 'slot_taken', 'This time has just been taken. Please choose another one.')
    return e
  }
  /** Opens a booking for the account that made it, or for whoever holds its private code. */
  async function mine(c: Ctx): Promise<Row> {
    const b = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(c.req.param('id')).first<Row>()
    const code = c.req.header('X-Booking-Code'), a = c.get('account')
    const allowed = b && ((a && b.account_id === a.id) || (code && b.code_hash === (await c.get('vault').blind('booking:' + b.id, code))))
    // Same answer for "does not exist" and "not yours".
    if (!allowed) throw new ApiError(404, 'not_found', 'Booking not found.')
    return b
  }
  const changeable = (b: Row) => {
    if (b.status === 'cancelled') throw new ApiError(409, 'cancelled', 'This booking is already cancelled.')
    if (new Date(`${b.date}T${b.time}Z`).getTime() - Date.now() < 24 * HOUR) throw new ApiError(409, 'too_late', 'Less than 24 hours are left. Please call us.')
  }

  r.post('/bookings', async (c) => {
    const b = await readBody(c)
    const doctor = doctors.find((d) => d.id === b.doctorId)
    if (!doctor) throw new ApiError(404, 'not_found', 'Doctor not found.')
    const at = slot(b, 'date', 'time'), id = uuid(), code = uuid().replace(/-/g, '')
    const symptoms = Array.isArray(b.symptoms) ? b.symptoms.slice(0, 20).map((s) => String(s).slice(0, 100)) : []
    const row = {
      id, account_id: c.get('account')?.id, code_hash: await c.get('vault').blind('booking:' + id, code), doctor_id: doctor.id, doctor_name: doctor.name, ...at,
      consultation_type: oneOf(b, 'consultationType', ['onsite', 'telemedicine'] as const, 'onsite'), price: doctor.consultation_fee, currency: 'EUR', affiliate_code: text(b, 'affiliateCode', 40),
      details: await c.get('vault').seal('booking:' + id, JSON.stringify({ name: must(b, 'patientName', 120), email: emailField(b, 'patientEmail'), phone: text(b, 'patientPhone', 40), notes: text(b, 'notes', 2000), symptoms })),
      status: 'requested', created_at: now(), updated_at: now(),
    }
    const ip_hash = await limit(c, 'bookings', 5)
    const stored = { ...row, facility_id: await facility(c), ip_hash }
    try { await insert(c, 'bookings', stored).run() } catch (e) { throw taken(e) }
    return ok(c, {
      booking: await show(c, stored),
      // Shown once. Only its hash is stored.
      code,
    }, 201)
  })

  r.get('/bookings/:id', async (c) => ok(c, await show(c, await mine(c))))

  r.post('/bookings/:id/cancel', async (c) => {
    const b = await mine(c)
    changeable(b)
    await c.env.DB.prepare("UPDATE bookings SET status = 'cancelled', updated_at = ? WHERE id = ?").bind(now(), b.id).run()
    return ok(c, { ...(await show(c, b)), status: 'cancelled' })
  })

  r.post('/bookings/:id/reschedule', async (c) => {
    const b = await mine(c)
    changeable(b)
    const at = slot(await readBody(c), 'newDate', 'newTime')
    try {
      // The clinic confirmed the old time, not this one.
      await c.env.DB.prepare("UPDATE bookings SET date = ?, time = ?, status = 'requested', updated_at = ? WHERE id = ? AND status <> 'cancelled'").bind(at.date, at.time, now(), b.id).run()
    } catch (e) { throw taken(e) }
    return ok(c, { ...(await show(c, b)), ...at, status: 'requested' })
  })

  // --- Video requests ---

  const doctorsOnline = async (c: Ctx) => (await c.env.DB.prepare('SELECT COUNT(*) AS n FROM ehr_staff WHERE active = 1 AND on_call_until > ?').bind(now()).first<Row>())!.n as number

  r.get('/instant-connect/stats', async (c) => {
    const w = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM connect_requests WHERE status = 'waiting' AND last_seen_at > ?").bind(ago(3 * 60_000)).first<Row>()
    return ok(c, { doctorsOnline: await doctorsOnline(c), waiting: w!.n })
  })

  r.post('/instant-connect/connect', async (c) => {
    const a = signedIn(c), b = await readBody(c), id = uuid(), me = await details(c, a)
    if (!(await doctorsOnline(c))) throw new ApiError(409, 'no_doctor', 'No doctor is online right now. Please book an appointment.')
    const row = {
      id, facility_id: await facility(c), account_id: a.id, language: oneOf(b, 'language', ['en', 'de', 'ar', 'fr'] as const, 'en'),
      details: await c.get('vault').seal('connect:' + id, JSON.stringify({ name: me.name, phone: me.phone, reason: must(b, 'reason', 1000) })), requested_at: now(), last_seen_at: now(),
    }
    // A request left behind by a closed page must not block a new one.
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE connect_requests SET status = 'cancelled', room = NULL, ended_at = ? WHERE account_id = ? AND status IN ('waiting','accepted')").bind(now(), a.id),
      insert(c, 'connect_requests', row),
    ])
    return ok(c, { id }, 201)
  })

  r.get('/instant-connect/request/:id', async (c) => {
    const a = signedIn(c), id = c.req.param('id')
    await c.env.DB.prepare("UPDATE connect_requests SET last_seen_at = ? WHERE id = ? AND account_id = ? AND status = 'waiting'").bind(now(), id, a.id).run()
    const q = await c.env.DB.prepare(`SELECT r.*, s.name AS doctor,
      (SELECT COUNT(*) FROM connect_requests o WHERE o.status = 'waiting' AND o.last_seen_at > ? AND o.requested_at < r.requested_at) AS ahead
      FROM connect_requests r LEFT JOIN ehr_staff s ON s.id = r.staff_id WHERE r.id = ? AND r.account_id = ?`).bind(ago(3 * 60_000), id, a.id).first<Row>()
    if (!q) throw new ApiError(404, 'not_found', 'Request not found.')
    return ok(c, { status: q.status, ahead: q.ahead, doctor: q.doctor, room: q.room ? await c.get('vault').open('room:' + q.id, q.room) : null })
  })

  r.post('/instant-connect/request/:id/cancel', async (c) => {
    const x = await c.env.DB.prepare("UPDATE connect_requests SET status = 'cancelled', room = NULL, ended_at = ? WHERE id = ? AND account_id = ? AND status = 'waiting'").bind(now(), c.req.param('id'), signedIn(c).id).run()
    if (!x.meta.changes) throw new ApiError(409, 'not_waiting', 'This request is no longer waiting.')
    return ok(c, null)
  })

  return r
}
