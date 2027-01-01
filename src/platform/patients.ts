import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import {
  ApiError, ago, all, bad, emailField, insert, must, now, ok, onError, oneOf, password, readBody, requireJson, requireSetup, text, uuid,
  type Row, type Secrets,
} from '../ehr/http'
import { DUMMY_HASH, IDLE_SECONDS, checkPassword, countMiss, createSession, hashPassword, readSession } from '../ehr/security'
import { newEnquiry } from '../ehr/enquiries'
import { vault, type Vault } from '../ehr/vault'
import { accountMailRoutes, sendConfirmation, tellChanged } from './account-mail'
import { DOCTORS } from './doctors'
import { exportRecords, recordRoutes } from './records'
import { bookingMail, later, mailCode, mailReady, same, work } from './mail'
import { langOf } from './mail-texts'
import { addDays, dayField, doctorById, endOf, facilityOf, insertBooking, lengthOf, localAt, moveBooking, openTimes, slotTaken, timeField } from './schedule'
import { iceServers, purgeVideo, readSignals, sendSignal } from './video'

/** Accounts, bookings and video requests of patients. Staff handle them in the clinical record (/ehr). */

type Env = { Bindings: Secrets; Variables: { vault: Vault; account: Row | null; requestId: string } }
type Ctx = Context<Env>

const HOUR = 3_600_000
const LANGUAGES = ['de', 'en', 'ar', 'fr'] as const

export function patientRoutes() {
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
  for (const p of ['/account/*', '/bookings', '/bookings/*', '/video/*', '/enquiries']) r.use(p, guard)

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
  async function limit(c: Ctx, table: 'patient_accounts' | 'bookings' | 'waitlist' | 'video_visits' | 'enquiries', max: number): Promise<string | null> {
    const ip = c.req.header('CF-Connecting-IP')
    if (!ip) return null
    const hash = await c.get('vault').blind('ip', ip)
    const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ip_hash = ? AND ${table === 'video_visits' ? 'requested_at' : 'created_at'} > ?`).bind(hash, ago(HOUR)).first<Row>()
    if (n!.n >= max) throw new ApiError(429, 'too_many', 'Too many requests. Please try again in an hour or call us.')
    return hash
  }
  async function clinic(c: Ctx): Promise<Row> {
    const f = await facilityOf(c.env.DB)
    // Nobody could read the request yet, so do not accept it.
    if (!f) throw new ApiError(503, 'not_configured', 'This service is not set up yet.')
    return f
  }

  // --- Account ---

  r.post('/account/register', async (c) => {
    const b = await readBody(c), email = emailField(b), id = uuid()
    const ip_hash = await limit(c, 'patient_accounts', 5)
    const row = {
      id, email_hash: await c.get('vault').blind('email', email), password_hash: await hashPassword(password(b, 'password')), ip_hash, created_at: now(),
      details: await c.get('vault').seal('account:' + id, JSON.stringify({ name: must(b, 'name', 120), email, phone: text(b, 'phone', 40), language: langOf(b.language) })),
    }
    try { await insert(c, 'patient_accounts', row).run() } catch (e) {
      if (String(e).includes('UNIQUE')) throw new ApiError(409, 'exists', 'This email cannot be used for a new account. If it is yours, sign in.')
      throw e
    }
    await startSession(c, { sub: id, v: 1 })
    await later(c, sendConfirmation(c, row, b.language).then((sent) => (sent ? work(c.env, c.get('vault')) : null)))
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
    await tellChanged(c, a.id, b.language)
    return ok(c, null)
  })

  r.get('/account/me', async (c) => {
    const a = signedIn(c)
    const rows = await all(c, 'SELECT * FROM bookings WHERE account_id = ? ORDER BY date DESC, time DESC LIMIT 100', a.id)
    return ok(c, { ...(await details(c, a)), mail: mailReady(c.env), emailConfirmed: !!a.email_confirmed_at, bookings: await Promise.all(rows.map((x) => show(c, x))) })
  })

  /** Everything this account holds, for the person themselves (Art. 15 and 20 GDPR). */
  r.get('/account/export', async (c) => {
    const a = signedIn(c)
    const [rows, waiting, messages] = await Promise.all([
      all(c, 'SELECT * FROM bookings WHERE account_id = ? ORDER BY date, time', a.id), all(c, 'SELECT * FROM waitlist WHERE account_id = ? ORDER BY created_at', a.id),
      all(c, 'SELECT kind, status, created_at FROM mail_outbox WHERE account_id = ? ORDER BY created_at', a.id),
    ])
    const v = c.get('vault'), open = async (place: string, x: string | null) => (x ? JSON.parse(await v.open(place, x)) : null)
    c.header('Content-Disposition', 'attachment; filename="selectcare-data.json"')
    return c.json({
      account: { ...(await details(c, a)), createdAt: a.created_at },
      bookings: await Promise.all(rows.map(async (b) => ({
        doctor: b.doctor_name, visit: b.visit_name, date: b.date, time: b.time, end: b.end_time, type: b.consultation_type, status: b.status, price: b.price, currency: b.currency, createdAt: b.created_at, language: b.language, emailReminder: !!b.reminder,
        details: await open('booking:' + b.id, b.details), questionnaire: await open('questionnaire:' + b.id, b.questionnaire),
      }))),
      waitingList: await Promise.all(waiting.map(async (w) => ({ doctor: w.doctor_name, createdAt: w.created_at, details: await open('waitlist:' + w.id, w.details) }))),
      documents: await exportRecords(c, a.id),
      emails: messages.map((m) => ({ about: m.kind, status: m.status, createdAt: m.created_at })),
      note: 'Documents can be opened in the account. Your complete medical record at the clinic is separate. Ask the clinic for a copy.',
    })
  })

  /** Deletes the login. Bookings stay with the clinic, future ones are cancelled. */
  r.post('/account/delete', async (c) => {
    const a = signedIn(c), b = await readBody(c)
    if (!(await checkPassword(String(b.password ?? '').slice(0, 200), a.password_hash))) throw new ApiError(403, 'login_failed', 'The current password is wrong.')
    const today = localAt((await clinic(c)).country).slice(0, 10)
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM mail_outbox WHERE account_id = ?1 OR booking_id IN (SELECT id FROM bookings WHERE account_id = ?1)').bind(a.id),
      c.env.DB.prepare("UPDATE bookings SET status = 'cancelled', updated_at = ? WHERE account_id = ? AND date > ? AND status IN ('requested','confirmed')").bind(now(), a.id, today),
      c.env.DB.prepare('UPDATE bookings SET account_id = NULL, reminder = 0 WHERE account_id = ?').bind(a.id),
      c.env.DB.prepare('DELETE FROM waitlist WHERE account_id = ?').bind(a.id),
      c.env.DB.prepare('DELETE FROM patient_accounts WHERE id = ?').bind(a.id),
    ])
    deleteCookie(c, 'patient_session', { path: '/api', secure: true })
    return ok(c, null)
  })

  // --- Bookings ---

  /** Patients can move or cancel online until 24 hours before. After that they have to call. */
  const tooLate = (b: Row, country: string) => `${b.date} ${b.time}` < localAt(country, Date.now() + 24 * HOUR)
  const show = async (c: Ctx, b: Row) => {
    const { name, email, phone, notes } = JSON.parse(await c.get('vault').open('booking:' + b.id, b.details)), d = doctorById(b.doctor_id)
    const f = await clinic(c), place = b.consultation_type === 'onsite' ? f.name : ''
    return {
      id: b.id, doctorId: b.doctor_id, doctorName: b.doctor_name, doctorSpecialization: d?.specialization ?? '', location: place, visitTypeId: b.visit_type_id, visitName: b.visit_name,
      date: b.date, time: b.time, end: b.end_time, duration: lengthOf(b), consultationType: b.consultation_type, price: b.price, currency: b.currency, status: b.status,
      patientName: name, patientEmail: email, patientPhone: phone, notes, questionnaireAt: b.questionnaire_at ?? null, tooLate: tooLate(b, f.country),
      mail: !!email && mailReady(c.env), reminder: !!b.reminder,
    }
  }
  const visitType = async (c: Ctx, facility: string, id: unknown) => {
    const v = await c.env.DB.prepare('SELECT * FROM visit_types WHERE id = ? AND facility_id = ? AND active = 1 AND online = 1').bind(String(id ?? ''), facility).first<Row>()
    if (!v) throw bad('Please choose a type of visit.')
    return v
  }
  const doctorOf = (id: unknown) => {
    const d = doctorById(id)
    if (!d) throw new ApiError(404, 'not_found', 'Doctor not found.')
    return d
  }
  async function offered(c: Ctx, country: string, doctor: string, minutes: number, date: string, time: string) {
    if (!(await openTimes(c.env.DB, country, doctor, minutes, date, 1)).some((t) => t.time === time)) {
      const row = await c.env.DB.prepare("SELECT 1 FROM bookings WHERE doctor_id = ? AND date = ? AND status <> 'cancelled' AND time < ? AND end_time > ?").bind(doctor, date, endOf(time, minutes), time).first()
      throw row ? slotTaken() : bad('Please choose one of the times on offer.')
    }
  }
  /** Runs the write that also checks for overlaps. */
  async function claim(statement: D1PreparedStatement) {
    const done = await statement.run().catch((e) => { if (String(e).includes('UNIQUE')) return null; throw e })
    if (!done?.meta.changes) throw slotTaken()
  }
  /** Opens a booking for the account that made it, or for whoever holds its private code. */
  async function mine(c: Ctx, id = c.req.param('id')): Promise<Row> {
    const b = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(id ?? '').first<Row>()
    const code = c.req.header('X-Booking-Code'), a = c.get('account')
    const allowed = b && ((a && b.account_id === a.id) || (code && (b.code_hash === (await c.get('vault').blind('booking:' + b.id, code)) || await same(c.get('vault'), code, await mailCode(c.get('vault'), b)))))
    // Same answer for "does not exist" and "not yours".
    if (!allowed) throw new ApiError(404, 'not_found', 'Booking not found.')
    return b
  }
  const changeable = (b: Row, country: string) => {
    if (b.status === 'cancelled') throw new ApiError(409, 'cancelled', 'This booking is already cancelled.')
    if (!['requested', 'confirmed'].includes(b.status)) throw new ApiError(409, 'closed', 'This appointment can no longer be changed.')
    if (tooLate(b, country)) throw new ApiError(409, 'too_late', 'Less than 24 hours are left. Please call us.')
  }

  /** What can be booked: only doctors who have set their hours. */
  r.get('/bookings/options', async (c) => {
    const f = await clinic(c)
    const [hours, types] = await Promise.all([
      all(c, 'SELECT DISTINCT doctor_id FROM doctor_hours WHERE facility_id = ?', f.id),
      all(c, 'SELECT id, name_de, name_en, minutes, mode, price FROM visit_types WHERE facility_id = ? AND active = 1 AND online = 1 ORDER BY mode, minutes', f.id),
    ])
    return ok(c, {
      clinic: f.name, types, mail: mailReady(c.env),
      doctors: DOCTORS.filter((d) => hours.some((h) => h.doctor_id === d.id)).map(({ id, name, specialization, languages }) => ({ id, name, specialization, location: f.name, languages })),
    })
  })

  r.get('/bookings/times', async (c) => {
    const f = await clinic(c), d = doctorOf(c.req.query('doctor')), v = await visitType(c, f.id, c.req.query('type')), first = addDays(localAt(f.country).slice(0, 10), 1)
    const from = c.req.query('from') ? dayField({ from: c.req.query('from') }, 'from') : first
    return ok(c, { first, last: addDays(first, 12 * 7 - 1), times: await openTimes(c.env.DB, f.country, d.id, v.minutes, from, 14) })
  })

  r.post('/bookings', async (c) => {
    const f = await clinic(c), b = await readBody(c), doctor = doctorOf(b.doctorId), v = await visitType(c, f.id, b.visitTypeId)
    const date = dayField(b, 'date'), time = timeField(b, 'time'), id = uuid(), code = uuid().replace(/-/g, '')
    const plain = { name: must(b, 'patientName', 120), email: emailField(b, 'patientEmail'), phone: text(b, 'patientPhone', 40), notes: text(b, 'notes', 2000) }
    const ip_hash = await limit(c, 'bookings', 5)
    await offered(c, f.country, doctor.id, v.minutes, date, time)
    const row: Row = {
      id, facility_id: f.id, account_id: c.get('account')?.id, code_hash: await c.get('vault').blind('booking:' + id, code), doctor_id: doctor.id, doctor_name: doctor.name,
      visit_type_id: v.id, visit_name: v.name_de, date, time, end_time: endOf(time, v.minutes), consultation_type: v.mode, price: v.price, currency: 'EUR', affiliate_code: text(b, 'affiliateCode', 40),
      details: await c.get('vault').seal('booking:' + id, JSON.stringify(plain)), status: 'requested', language: langOf(b.language), reminder: b.reminder === true && mailReady(c.env) ? 1 : 0, ip_hash, created_at: now(), updated_at: now(),
    }
    await claim(insertBooking(c.env.DB, row))
    return ok(c, {
      booking: await show(c, row), mailed: await bookingMail(c, 'received', [row]),
      // Shown once. Only its hash is stored.
      code,
    }, 201)
  })

  /** For people who want an earlier time. Staff offer them freed times. */
  r.post('/bookings/waitlist', async (c) => {
    const f = await clinic(c), b = await readBody(c), d = doctorOf(b.doctorId), v = await visitType(c, f.id, b.visitTypeId), id = uuid()
    const plain = { name: must(b, 'patientName', 120), email: emailField(b, 'patientEmail'), phone: must(b, 'patientPhone', 40), note: text(b, 'notes', 500), language: langOf(b.language), reminder: b.reminder === true }
    await insert(c, 'waitlist', {
      id, facility_id: f.id, account_id: c.get('account')?.id, doctor_id: d.id, doctor_name: d.name, visit_type_id: v.id,
      details: await c.get('vault').seal('waitlist:' + id, JSON.stringify(plain)), ip_hash: await limit(c, 'waitlist', 3), created_at: now(),
    }).run()
    return ok(c, null, 201)
  })

  /** A question before booking. Staff answer it under "Enquiries". */
  r.post('/enquiries', async (c) => {
    const f = await clinic(c), b = await readBody(c), campaign = text(b, 'campaign', 60)?.replace(/[^\p{L}\p{N} ._-]/gu, '') || null
    await insert(c, 'enquiries', await newEnquiry(c.get('vault'), f.id, b, { source: 'website', campaign, ip_hash: await limit(c, 'enquiries', 5) })).run()
    return ok(c, null, 201)
  })

  r.get('/bookings/:id', async (c) => ok(c, await show(c, await mine(c))))

  r.post('/bookings/:id/cancel', async (c) => {
    const b = await mine(c)
    changeable(b, (await clinic(c)).country)
    const r = await c.env.DB.prepare("UPDATE bookings SET status = 'cancelled', updated_at = ? WHERE id = ? AND status IN ('requested','confirmed')").bind(now(), b.id).run()
    if (!r.meta.changes) throw new ApiError(409, 'cancelled', 'This booking is already cancelled.')
    await bookingMail(c, 'cancelled', [{ ...b, status: 'cancelled' }])
    return ok(c, { ...(await show(c, b)), status: 'cancelled' })
  })

  r.post('/bookings/:id/reschedule', async (c) => {
    const b = await mine(c), f = await clinic(c)
    changeable(b, f.country)
    const x = await readBody(c), date = dayField(x, 'newDate'), time = timeField(x, 'newTime'), minutes = lengthOf(b), end = endOf(time, minutes)
    await offered(c, f.country, b.doctor_id, minutes, date, time)
    // The clinic confirmed the old time, not this one.
    await claim(moveBooking(c.env.DB, b, date, time, end, 'requested', now()))
    await bookingMail(c, 'moved', [{ ...b, date, time, end_time: end, status: 'requested' }])
    return ok(c, { ...(await show(c, b)), date, time, end, status: 'requested' })
  })

  /** Agreeing to reminders by email, and taking it back. */
  r.post('/bookings/:id/reminder', async (c) => {
    const b = await mine(c), on = (await readBody(c)).on === true
    if (!['requested', 'confirmed'].includes(b.status)) throw new ApiError(409, 'closed', 'This appointment can no longer be changed.')
    const view = await show(c, b)
    if (on && !view.mail) throw new ApiError(409, 'mail_off', 'Email is not set up at this clinic.')
    await c.env.DB.prepare('UPDATE bookings SET reminder = ? WHERE id = ?').bind(on ? 1 : 0, b.id).run()
    return ok(c, { ...view, reminder: on })
  })

  const QUESTIONS = ['reason', 'conditions', 'medication', 'allergies', 'operations', 'anticoagulants', 'smoking', 'pregnancy', 'other']
  r.post('/bookings/:id/questionnaire', async (c) => {
    const b = await mine(c), x = await readBody(c)
    if (!['requested', 'confirmed', 'arrived'].includes(b.status)) throw new ApiError(409, 'closed', 'This appointment can no longer be changed.')
    if (x.consent !== true) throw bad('Please agree that the clinic may use these answers for your treatment.')
    const answers = Object.fromEntries(QUESTIONS.map((q) => [q, text(x, q, 2000)]).filter(([, v]) => v))
    if (!Object.keys(answers).length) throw bad('Please answer at least one question.')
    await c.env.DB.prepare('UPDATE bookings SET questionnaire = ?, questionnaire_at = ? WHERE id = ?').bind(await c.get('vault').seal('questionnaire:' + b.id, JSON.stringify(answers)), now(), b.id).run()
    return ok(c, await show(c, { ...b, questionnaire_at: now() }))
  })

  // --- Video consultations ---
  // No account: the browser that joined holds a random token for this one consultation.

  const WAITING = "status = 'waiting' AND last_seen_at > ?", silent = () => ago(60_000)
  const onCall = (c: Ctx, doctor: string | null) => c.env.DB.prepare(`SELECT COUNT(*) AS n FROM ehr_staff WHERE active = 1 AND on_call_until > ?${doctor ? ' AND doctor_id = ?' : ''}`).bind(now(), ...(doctor ? [doctor] : [])).first<Row>().then((x) => x!.n as number)

  r.get('/video/status', async (c) => {
    const id = c.req.query('doctor'), d = id ? doctorOf(id) : null
    const w = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM video_visits WHERE ${WAITING}`).bind(silent()).first<Row>()
    return ok(c, { doctor: d?.name ?? null, doctorsOnline: await onCall(c, d?.id ?? null), waiting: w!.n })
  })

  r.post('/video/join', async (c) => {
    const f = await clinic(c), b = await readBody(c), id = uuid(), token = uuid().replace(/-/g, '')
    if (b.consent !== true) throw bad('A video consultation needs your consent.')
    let booking: Row | null = null, doctor: string | null = null, plain: Row
    if (b.bookingId) {
      booking = await mine(c, String(b.bookingId))
      if (booking.consultation_type !== 'telemedicine') throw bad('This appointment is at the clinic, not by video.')
      if (!['confirmed', 'arrived'].includes(booking.status)) throw new ApiError(409, 'not_confirmed', 'The clinic has not confirmed this appointment.')
      if (booking.date !== localAt(f.country).slice(0, 10)) throw new ApiError(409, 'not_today', 'The waiting room opens on the day of your appointment.')
      const d = JSON.parse(await c.get('vault').open('booking:' + booking.id, booking.details))
      doctor = booking.doctor_id; plain = { name: d.name, phone: d.phone, reason: `${booking.visit_name}, ${booking.time}` }
    } else {
      doctor = b.doctorId ? doctorOf(b.doctorId).id : null
      if (!(await onCall(c, doctor))) throw new ApiError(409, 'no_doctor', 'No doctor is online right now. Please book an appointment.')
      plain = { name: must(b, 'name', 120), phone: must(b, 'phone', 40), reason: must(b, 'reason', 1000) }
    }
    await c.env.DB.batch([
      ...purgeVideo(c.env.DB),
      ...(booking ? [
        // Coming back after closing the page replaces the earlier entry.
        c.env.DB.prepare("UPDATE video_visits SET status = 'cancelled', ended_at = ? WHERE booking_id = ? AND status IN ('waiting','accepted')").bind(now(), booking.id),
        c.env.DB.prepare("UPDATE bookings SET status = 'arrived', updated_at = ? WHERE id = ? AND status = 'confirmed'").bind(now(), booking.id),
      ] : []),
      insert(c, 'video_visits', {
        id, facility_id: f.id, booking_id: booking?.id, doctor_id: doctor, token_hash: await c.get('vault').blind('video:' + id, token), language: oneOf(b, 'language', LANGUAGES, 'de'),
        details: await c.get('vault').seal('video:' + id, JSON.stringify(plain)), consent_at: now(), ip_hash: booking ? null : await limit(c, 'video_visits', 5), requested_at: now(), last_seen_at: now(),
      }),
    ])
    return ok(c, { id, token }, 201)
  })

  async function call(c: Ctx): Promise<Row> {
    const v = await c.env.DB.prepare('SELECT v.*, s.name AS doctor FROM video_visits v LEFT JOIN ehr_staff s ON s.id = v.staff_id WHERE v.id = ?').bind(c.req.param('id')).first<Row>()
    if (!v || v.token_hash !== (await c.get('vault').blind('video:' + v.id, c.req.header('X-Video-Token') ?? ''))) throw new ApiError(404, 'not_found', 'Request not found.')
    return v
  }

  /** The waiting page and the call ask here every few seconds. */
  r.get('/video/:id', async (c) => {
    const v = await call(c)
    if (v.status === 'waiting') await c.env.DB.prepare('UPDATE video_visits SET last_seen_at = ? WHERE id = ?').bind(now(), v.id).run()
    const ahead = v.status === 'waiting' ? (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM video_visits WHERE facility_id = ? AND ${WAITING} AND requested_at < ? AND doctor_id IS ?`).bind(v.facility_id, silent(), v.requested_at, v.doctor_id).first<Row>())!.n : 0
    const active = v.status === 'accepted'
    return ok(c, {
      status: v.status, ahead, doctor: v.doctor, signals: active ? await readSignals(c.env.DB, c.get('vault'), v.id, 'staff', Number(c.req.query('after'))) : [],
      ...(active && c.req.query('ice') ? { ice: await iceServers(c.env) } : {}),
    })
  })

  r.post('/video/:id/signal', async (c) => {
    const v = await call(c)
    return ok(c, { id: await sendSignal(c.env.DB, c.get('vault'), v.id, 'patient', (await readBody(c)).message) })
  })

  r.post('/video/:id/leave', async (c) => {
    const v = await call(c)
    if (v.status === 'waiting') await c.env.DB.prepare("UPDATE video_visits SET status = 'cancelled', ended_at = ? WHERE id = ? AND status = 'waiting'").bind(now(), v.id).run()
    else if (v.status === 'accepted') await sendSignal(c.env.DB, c.get('vault'), v.id, 'patient', { type: 'bye' })
    return ok(c, null)
  })

  r.route('/', accountMailRoutes)
  r.route('/', recordRoutes)
  return r
}
