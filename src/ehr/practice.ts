import { Hono } from 'hono'
import { commit } from './audit'
import { entry, need, openPatient, save, type Ctx, type Env } from './context'
import { ApiError, ago, all, bad, emailField, insert, must, now, ok, oneOf, readBody, text, uuid, type Row } from './http'
import { can } from './rules'
import { DOCTORS } from '../platform/doctors'
import { bookingMail, mailReady, messageStates } from '../platform/mail'
import { langOf } from '../platform/mail-texts'
import { addDays, dayField, doctorById, endOf, insertBooking, lengthOf, localAt, moveBooking, openTimes, slotTaken, timeField } from '../platform/schedule'
import { iceServers, purgeVideo, readSignals, sendSignal } from '../platform/video'

/** Running the practice: calendar, bookings, waiting list, video consultations, text modules and letters. Mounted by routes.ts behind the staff login. */
export const practiceRoutes = new Hono<Env>()

const facility = (c: Ctx) => c.get('staff').facility_id
const today = (c: Ctx) => localAt(c.get('staff').country).slice(0, 10)
const doctorOf = (id: unknown) => {
  const d = doctorById(id)
  if (!d) throw new ApiError(404, 'not_found', 'Doctor not found.')
  return d
}
async function find(c: Ctx, table: 'bookings' | 'visit_types' | 'waitlist' | 'doctor_absences' | 'text_modules', id: unknown, what: string): Promise<Row> {
  const r = await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ? AND facility_id = ?`).bind(String(id ?? ''), facility(c)).first<Row>()
  if (!r) throw new ApiError(404, 'not_found', `${what} not found.`)
  return r
}

// --- Calendar set-up -------------------------------------------------------------

export const starterVisitTypes = (c: Pick<Ctx, 'env'>, facility_id: string) => ([
  ['Erstgespräch', 'First consultation', 30, 'onsite'], ['Kontrolltermin', 'Follow-up visit', 15, 'onsite'], ['Videosprechstunde', 'Video consultation', 20, 'telemedicine'],
] as const).map(([name_de, name_en, minutes, mode]) => insert(c, 'visit_types', { id: uuid(), facility_id, name_de, name_en, minutes, mode, created_at: now() }))

practiceRoutes.get('/calendar', async (c) => {
  need(c, 'patient:read')
  const f = facility(c)
  const [types, hours, absences, links] = await Promise.all([
    all(c, 'SELECT id, name_de, name_en, minutes, mode, price, online, active FROM visit_types WHERE facility_id = ? ORDER BY active DESC, mode, minutes', f),
    all(c, 'SELECT doctor_id, weekday, from_time, to_time FROM doctor_hours WHERE facility_id = ? ORDER BY weekday, from_time', f),
    all(c, 'SELECT id, doctor_id, from_date, to_date FROM doctor_absences WHERE facility_id = ? AND to_date >= ? ORDER BY from_date', f, today(c)),
    all(c, 'SELECT id, doctor_id FROM ehr_staff WHERE facility_id = ? AND doctor_id IS NOT NULL', f),
  ])
  return ok(c, {
    today: today(c), types, mail: mailReady(c.env),
    doctors: DOCTORS.map((d) => ({
      id: d.id, name: d.name, staffId: links.find((l) => l.doctor_id === d.id)?.id ?? null,
      hours: hours.filter((h) => h.doctor_id === d.id).map((h) => ({ weekday: h.weekday, from: h.from_time, to: h.to_time })), absences: absences.filter((a) => a.doctor_id === d.id),
    })),
  })
})

function typeBody(b: Row): Row {
  const minutes = Number(b.minutes), price = b.price === '' || b.price === null || b.price === undefined ? null : Number(b.price)
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 480) throw bad('minutes must be a whole number from 5 to 480.')
  if (price !== null && (!Number.isInteger(price) || price < 0 || price > 100_000)) throw bad('price must be a whole number of euros.')
  return { name_de: must(b, 'nameDe', 80), name_en: must(b, 'nameEn', 80), minutes, mode: oneOf(b, 'mode', ['onsite', 'telemedicine'] as const), price, online: b.online === false ? 0 : 1, active: b.active === false ? 0 : 1 }
}
practiceRoutes.post('/visit-types', async (c) => {
  need(c, 'staff:manage')
  const id = uuid()
  await commit(c.env.DB, [insert(c, 'visit_types', { id, facility_id: facility(c), ...typeBody(await readBody(c)), created_at: now() })], entry(c, 'create', 'visit_type', { resourceId: id }))
  return ok(c, { id }, 201)
})
practiceRoutes.put('/visit-types/:id', async (c) => {
  need(c, 'staff:manage')
  const t = await find(c, 'visit_types', c.req.param('id'), 'Visit type'), d = typeBody(await readBody(c))
  await commit(c.env.DB, [c.env.DB.prepare(`UPDATE visit_types SET ${Object.keys(d).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...Object.values(d), t.id)], entry(c, 'update', 'visit_type', { resourceId: t.id }))
  return ok(c, null)
})

practiceRoutes.put('/doctors/:id/hours', async (c) => {
  need(c, 'patient:write')
  const d = doctorOf(c.req.param('id')), b = await readBody(c)
  if (!Array.isArray(b.hours) || b.hours.length > 28) throw bad('hours must be a list.')
  const rows = b.hours.map((h: Row) => {
    const weekday = Number(h?.weekday), from_time = timeField(h ?? {}, 'from'), to_time = timeField(h, 'to')
    if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) throw bad('weekday must be 1 to 7.')
    if (from_time >= to_time) throw bad('Working hours must end after they start.')
    return { facility_id: facility(c), doctor_id: d.id, weekday, from_time, to_time }
  }).sort((a, b) => a.weekday - b.weekday || a.from_time.localeCompare(b.from_time))
  if (rows.some((r, i) => i && rows[i - 1].weekday === r.weekday && r.from_time < rows[i - 1].to_time)) throw bad('Working hours on one day must not overlap.')
  await commit(c.env.DB, [c.env.DB.prepare('DELETE FROM doctor_hours WHERE doctor_id = ? AND facility_id = ?').bind(d.id, facility(c)), ...rows.map((r) => insert(c, 'doctor_hours', r))], entry(c, 'update', 'doctor_hours', { resourceId: d.id }))
  return ok(c, null)
})

practiceRoutes.post('/doctors/:id/absences', async (c) => {
  need(c, 'patient:write')
  const d = doctorOf(c.req.param('id')), b = await readBody(c), from_date = dayField(b, 'from'), to_date = dayField(b, 'to'), id = uuid()
  if (from_date > to_date) throw bad('The last day must not be before the first day.')
  await commit(c.env.DB, [insert(c, 'doctor_absences', { id, facility_id: facility(c), doctor_id: d.id, from_date, to_date, created_at: now() })], entry(c, 'create', 'absence', { resourceId: id, detail: `${d.id} ${from_date} ${to_date}` }))
  // Existing appointments stay. The office has to move them and needs to know that.
  const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM bookings WHERE doctor_id = ? AND date BETWEEN ? AND ? AND status IN ('requested','confirmed')").bind(d.id, from_date, to_date).first<Row>()
  return ok(c, { id, affected: n!.n }, 201)
})
practiceRoutes.post('/absences/:id/delete', async (c) => {
  need(c, 'patient:write')
  const a = await find(c, 'doctor_absences', c.req.param('id'), 'Absence')
  await commit(c.env.DB, [c.env.DB.prepare('DELETE FROM doctor_absences WHERE id = ?').bind(a.id)], entry(c, 'delete', 'absence', { resourceId: a.id }))
  return ok(c, null)
})

/** Says which public profile a staff member works under. Their personal video link and queue depend on it. */
practiceRoutes.post('/staff/:id/doctor', async (c) => {
  need(c, 'staff:manage')
  const b = await readBody(c), id = c.req.param('id'), doctor = b.doctorId ? doctorOf(b.doctorId).id : null
  const s = await c.env.DB.prepare('SELECT role FROM ehr_staff WHERE id = ? AND facility_id = ?').bind(id, facility(c)).first<Row>()
  if (s?.role !== 'physician') throw bad('Only physicians can have a public profile.')
  if (doctor && await c.env.DB.prepare('SELECT 1 FROM ehr_staff WHERE doctor_id = ? AND facility_id = ? AND id <> ?').bind(doctor, facility(c), id).first()) throw new ApiError(409, 'exists', 'Another staff member already has this profile.')
  await commit(c.env.DB, [c.env.DB.prepare('UPDATE ehr_staff SET doctor_id = ? WHERE id = ?').bind(doctor, id)], entry(c, 'update', 'staff', { resourceId: id, detail: 'profile ' + (doctor ?? 'none') }))
  return ok(c, null)
})

practiceRoutes.get('/calendar/times', async (c) => {
  need(c, 'patient:read')
  const d = doctorOf(c.req.query('doctor')), t = await find(c, 'visit_types', c.req.query('type'), 'Visit type')
  return ok(c, await openTimes(c.env.DB, c.get('staff').country, d.id, t.minutes, c.req.query('from') ? dayField({ from: c.req.query('from') }, 'from') : addDays(today(c), 1), 14))
})

// --- Bookings ----------------------------------------------------------------------

const code = () => uuid().replace(/-/g, '')

practiceRoutes.get('/bookings', async (c) => {
  need(c, 'patient:read')
  const from = c.req.query('from') ? dayField({ from: c.req.query('from') }, 'from') : today(c), days = Math.min(Math.max(Number(c.req.query('days')) || 1, 1), 31), fresh = c.req.query('view') === 'new'
  const rows = await all(c, `SELECT b.*, p.mrn FROM bookings b LEFT JOIN ehr_patients p ON p.id = b.patient_id WHERE b.facility_id = ? AND b.date BETWEEN ? AND ?${fresh ? " AND b.status = 'requested'" : ''} ORDER BY b.date, b.time LIMIT 500`,
    facility(c), fresh ? today(c) : from, fresh ? '9999-12-31' : addDays(from, days - 1))
  const clinical = can(c.get('staff').role, 'clinical:read'), v = c.get('vault'), told = await messageStates(c.env, facility(c), rows)
  const bookings = await Promise.all(rows.map(async (r) => {
    const { name, email, phone, notes, symptoms } = JSON.parse(await v.open('booking:' + r.id, r.details))
    return {
      id: r.id, doctorId: r.doctor_id, doctor: r.doctor_name, visit: r.visit_name, date: r.date, time: r.time, end: r.end_time, type: r.consultation_type, status: r.status, patientId: r.patient_id, mrn: r.mrn, name, email, phone, message: told.get(r.id) ?? null,
      // The office needs to know who comes and when. Health details are for clinical staff.
      ...(clinical ? { notes, symptoms, questionnaire: r.questionnaire ? JSON.parse(await v.open('questionnaire:' + r.id, r.questionnaire)) : null } : { hasHealthDetails: !!(notes || symptoms?.length || r.questionnaire) }),
    }
  }))
  const open = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM bookings WHERE facility_id = ? AND status = 'requested' AND date >= ?").bind(facility(c), today(c)).first<Row>()
  await commit(c.env.DB, [], entry(c, 'view', 'bookings', { detail: `${rows.length} bookings` }))
  return ok(c, { bookings, open: open!.n })
})

/** Books by phone or at the desk. Staff may use times outside the working hours, but never one that is taken. */
practiceRoutes.post('/bookings', async (c) => {
  need(c, 'patient:write')
  const b = await readBody(c), d = doctorOf(b.doctorId), t = await find(c, 'visit_types', b.visitTypeId, 'Visit type'), first = dayField(b, 'date'), time = timeField(b, 'time'), end_time = endOf(time, t.minutes)
  const repeat = Number(b.repeat ?? 1), every = Number(b.everyDays ?? 7)
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 20 || !Number.isInteger(every) || every < 1 || every > 365) throw bad('A series has 1 to 20 appointments, 1 to 365 days apart.')
  if (first < today(c)) throw bad('The date is in the past.')
  let plain: Row, patient_id: string | null = null, language = langOf(b.language)
  if (b.patientId) {
    const { p } = await openPatient(c, String(b.patientId), 'patient:write')
    patient_id = p.id; if (!b.language) language = p.language === 'fr' ? 'en' : langOf(p.language); plain = { name: `${p.given_name} ${p.family_name}`, email: p.email, phone: p.phone }
  } else plain = { name: must(b, 'patientName', 120), email: b.patientEmail ? emailField(b, 'patientEmail') : null, phone: text(b, 'patientPhone', 40) }
  plain.notes = null
  const booked = [], taken = [], rows: Row[] = [], reminder = b.reminder === true && plain.email && mailReady(c.env) ? 1 : 0
  for (let i = 0; i < repeat; i++) {
    const id = uuid(), date = addDays(first, i * every), secret = code()
    const row = {
      id, facility_id: facility(c), patient_id, code_hash: await c.get('vault').blind('booking:' + id, secret), doctor_id: d.id, doctor_name: d.name, visit_type_id: t.id, visit_name: t.name_de, date, time, end_time,
      consultation_type: t.mode, price: t.price, currency: 'EUR', details: await c.get('vault').seal('booking:' + id, JSON.stringify(plain)), status: 'confirmed', language, reminder, created_by: c.get('staff').id, created_at: now(), updated_at: now(),
    }
    const done = await insertBooking(c.env.DB, row).run()
    if (done.meta.changes) { booked.push({ id, date, time, code: secret }); rows.push(row) }
    else taken.push(date)
  }
  if (!booked.length) throw slotTaken()
  await commit(c.env.DB, [], entry(c, 'create', 'booking', { resourceId: booked[0].id, patientId: patient_id, detail: `${booked.length} booked` }))
  return ok(c, { booked, taken, mailed: b.inform !== false && await bookingMail(c, 'confirmed', rows) }, 201)
})

const NEXT: Record<string, string[]> = {
  requested: ['confirmed', 'cancelled'], confirmed: ['arrived', 'done', 'no_show', 'cancelled'], arrived: ['done', 'confirmed', 'cancelled'], done: ['arrived'], no_show: ['confirmed'], cancelled: [],
}
practiceRoutes.post('/bookings/:id/status', async (c) => {
  need(c, 'patient:write')
  const status = oneOf(await readBody(c), 'status', ['confirmed', 'arrived', 'done', 'no_show', 'cancelled'] as const), b = await find(c, 'bookings', c.req.param('id'), 'Booking')
  if (!NEXT[b.status].includes(status)) throw new ApiError(409, b.status === 'cancelled' ? 'cancelled' : 'changed_elsewhere', b.status === 'cancelled' ? 'This booking was cancelled.' : 'This appointment was changed in the meantime. Please reload.')
  const [r] = await commit(c.env.DB, [c.env.DB.prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ? AND status = ?').bind(status, now(), b.id, b.status)], entry(c, status, 'booking', { resourceId: b.id, patientId: b.patient_id }))
  if (!r.meta.changes) throw new ApiError(409, 'changed_elsewhere', 'This appointment was changed in the meantime. Please reload.')
  const w = status === 'cancelled' && b.date >= today(c) ? await c.env.DB.prepare('SELECT COUNT(*) AS n FROM waitlist w JOIN visit_types t ON t.id = w.visit_type_id WHERE w.facility_id = ? AND w.doctor_id = ? AND t.minutes <= ?').bind(facility(c), b.doctor_id, lengthOf(b)).first<Row>() : null
  const mailed = (status === 'cancelled' || (status === 'confirmed' && b.status === 'requested')) && await bookingMail(c, status, [{ ...b, status }])
  return ok(c, { waiting: w?.n ?? 0, mailed })
})

practiceRoutes.post('/bookings/:id/move', async (c) => {
  need(c, 'patient:write')
  const b = await find(c, 'bookings', c.req.param('id'), 'Booking'), x = await readBody(c), date = dayField(x, 'date'), time = timeField(x, 'time')
  if (date < today(c)) throw bad('The date is in the past.')
  if (!['requested', 'confirmed'].includes(b.status)) throw new ApiError(409, 'closed', 'This appointment can no longer be changed.')
  const [r] = await commit(c.env.DB, [moveBooking(c.env.DB, b, date, time, endOf(time, lengthOf(b)), 'confirmed', now())], entry(c, 'move', 'booking', { resourceId: b.id, patientId: b.patient_id, detail: `${date} ${time}` }))
  if (!r.meta.changes) throw slotTaken()
  return ok(c, { mailed: await bookingMail(c, 'moved', [{ ...b, date, time, status: 'confirmed' }]) })
})

/** A new private link for the patient. The old one stops working. */
practiceRoutes.post('/bookings/:id/link', async (c) => {
  need(c, 'patient:write')
  const b = await find(c, 'bookings', c.req.param('id'), 'Booking'), secret = code()
  await commit(c.env.DB, [c.env.DB.prepare('UPDATE bookings SET code_hash = ? WHERE id = ?').bind(await c.get('vault').blind('booking:' + b.id, secret), b.id)], entry(c, 'new_link', 'booking', { resourceId: b.id, patientId: b.patient_id }))
  return ok(c, { code: secret })
})

practiceRoutes.post('/bookings/:id/patient', async (c) => {
  need(c, 'patient:write')
  const b = await find(c, 'bookings', c.req.param('id'), 'Booking'), x = await readBody(c)
  const hit = x.mrn ? await c.env.DB.prepare('SELECT id FROM ehr_patients WHERE facility_id = ? AND mrn = ?').bind(facility(c), must(x, 'mrn', 20).toUpperCase()).first<Row>() : { id: must(x, 'patientId', 40) }
  if (!hit) throw new ApiError(404, 'not_found', 'Patient not found.')
  const a = await openPatient(c, hit.id, 'patient:write')
  await save(c, a, [c.env.DB.prepare('UPDATE bookings SET patient_id = ?, updated_at = ? WHERE id = ?').bind(a.p.id, now(), b.id)], 'link', 'booking', b.id)
  return ok(c, { patientId: a.p.id })
})

// --- Waiting list ------------------------------------------------------------------

practiceRoutes.get('/waitlist', async (c) => {
  need(c, 'patient:read')
  const rows = await all(c, 'SELECT w.*, t.name_de, t.name_en, t.minutes FROM waitlist w JOIN visit_types t ON t.id = w.visit_type_id WHERE w.facility_id = ? ORDER BY w.created_at LIMIT 300', facility(c))
  const clinical = can(c.get('staff').role, 'clinical:read')
  await commit(c.env.DB, [], entry(c, 'view', 'waitlist', { detail: `${rows.length} entries` }))
  return ok(c, await Promise.all(rows.map(async (w) => {
    const { note, ...person } = JSON.parse(await c.get('vault').open('waitlist:' + w.id, w.details))
    return { id: w.id, doctorId: w.doctor_id, doctor: w.doctor_name, visitTypeId: w.visit_type_id, visit: w.name_de, visitEn: w.name_en, minutes: w.minutes, since: w.created_at, ...person, ...(clinical ? { note } : {}) }
  })))
})
practiceRoutes.post('/waitlist/:id/book', async (c) => {
  need(c, 'patient:write')
  const w = await find(c, 'waitlist', c.req.param('id'), 'Entry'), t = await find(c, 'visit_types', w.visit_type_id, 'Visit type'), x = await readBody(c), date = dayField(x, 'date'), time = timeField(x, 'time'), id = uuid(), secret = code()
  if (date < today(c)) throw bad('The date is in the past.')
  const { note, language, reminder, ...person } = JSON.parse(await c.get('vault').open('waitlist:' + w.id, w.details))
  const row = {
    id, facility_id: facility(c), account_id: w.account_id, code_hash: await c.get('vault').blind('booking:' + id, secret), doctor_id: w.doctor_id, doctor_name: w.doctor_name, visit_type_id: t.id, visit_name: t.name_de, date, time, end_time: endOf(time, t.minutes),
    consultation_type: t.mode, price: t.price, currency: 'EUR', details: await c.get('vault').seal('booking:' + id, JSON.stringify({ ...person, notes: note })), status: 'confirmed', language: langOf(language), reminder: reminder && mailReady(c.env) ? 1 : 0, created_by: c.get('staff').id, created_at: now(), updated_at: now(),
  }
  const [r] = await commit(c.env.DB, [insertBooking(c.env.DB, row), c.env.DB.prepare('DELETE FROM waitlist WHERE id = ? AND EXISTS (SELECT 1 FROM bookings WHERE id = ?)').bind(w.id, id)], entry(c, 'create', 'booking', { resourceId: id, detail: 'from waiting list' }))
  if (!r.meta.changes) throw slotTaken()
  return ok(c, { id, code: secret, mailed: await bookingMail(c, 'confirmed', [row]) }, 201)
})
practiceRoutes.post('/waitlist/:id/delete', async (c) => {
  need(c, 'patient:write')
  const w = await find(c, 'waitlist', c.req.param('id'), 'Entry')
  await commit(c.env.DB, [c.env.DB.prepare('DELETE FROM waitlist WHERE id = ?').bind(w.id)], entry(c, 'delete', 'waitlist', { resourceId: w.id }))
  return ok(c, null)
})

// --- Video consultations --------------------------------------------------------------

const onCall = () => new Date(Date.now() + 2 * 60_000).toISOString()

practiceRoutes.get('/connect', async (c) => {
  need(c, 'prescribe')
  const s = c.get('staff'), known = (c.req.query('known') ?? '').split(',')
  // This page asks every few seconds. A clinician who closes it is off call two minutes later.
  await c.env.DB.prepare('UPDATE ehr_staff SET on_call_until = ? WHERE id = ? AND on_call_until > ?').bind(onCall(), s.id, now()).run()
  const [me, rows] = await Promise.all([
    c.env.DB.prepare('SELECT on_call_until, doctor_id FROM ehr_staff WHERE id = ?').bind(s.id).first<Row>(),
    all(c, `SELECT v.*, b.patient_id FROM video_visits v LEFT JOIN bookings b ON b.id = v.booking_id
      WHERE v.facility_id = ? AND ((v.status = 'waiting' AND v.last_seen_at > ?) OR (v.status = 'accepted' AND v.staff_id = ?)) ORDER BY v.requested_at LIMIT 50`, s.facility_id, ago(60_000), s.id),
  ])
  // The page polls. Requests it already shows come back without personal data, so each request is read, and logged, once.
  const fresh = rows.filter((r) => !known.includes(r.id))
  if (fresh.length) await commit(c.env.DB, [], entry(c, 'view', 'video_requests', { detail: `${fresh.length} requests` }))
  return ok(c, {
    onCall: (me?.on_call_until ?? '') > now(), doctorId: me?.doctor_id ?? null,
    requests: await Promise.all(rows.map(async (r) => ({
      id: r.id, status: r.status,
      ...(fresh.includes(r) ? {
        // Colleagues can stand in, so everyone sees whose patient is waiting.
        language: r.language, requestedAt: r.requested_at, booked: !!r.booking_id, patientId: r.patient_id, doctor: doctorById(r.doctor_id)?.name ?? null, ...JSON.parse(await c.get('vault').open('video:' + r.id, r.details)),
      } : {}),
    }))),
  })
})

practiceRoutes.post('/connect/on-call', async (c) => {
  need(c, 'prescribe')
  const on = (await readBody(c)).on === true, s = c.get('staff')
  await commit(c.env.DB, [c.env.DB.prepare('UPDATE ehr_staff SET on_call_until = ? WHERE id = ?').bind(on ? onCall() : null, s.id)], entry(c, on ? 'on_call' : 'off_call', 'video_requests'))
  return ok(c, null)
})

practiceRoutes.post('/connect/:id/accept', async (c) => {
  need(c, 'prescribe')
  const s = c.get('staff'), id = c.req.param('id')
  const v = await c.env.DB.prepare('SELECT v.consent_at, b.patient_id FROM video_visits v LEFT JOIN bookings b ON b.id = v.booking_id WHERE v.id = ? AND v.facility_id = ?').bind(id, s.facility_id).first<Row>()
  const [r] = await commit(c.env.DB, [
    c.env.DB.prepare("UPDATE video_visits SET status = 'accepted', staff_id = ?, accepted_at = ? WHERE id = ? AND facility_id = ? AND status = 'waiting'").bind(s.id, now(), id, s.facility_id),
    // The patient agreed on the waiting page. Known patients get that into their record.
    ...(v?.patient_id ? [c.env.DB.prepare(`INSERT INTO ehr_consents (id, patient_id, type, status, method, detail, recorded_by, recorded_at)
      SELECT ?, ?, 'telehealth', 'granted', 'electronic', ?, ?, ? WHERE EXISTS (SELECT 1 FROM video_visits WHERE id = ? AND staff_id = ? AND status = 'accepted')`).bind(uuid(), v.patient_id, 'Given online by the patient ' + v.consent_at, s.id, now(), id, s.id)] : []),
  ], entry(c, 'accept', 'video_request', { resourceId: id, patientId: v?.patient_id }))
  if (!r.meta.changes) throw new ApiError(409, 'taken', 'Another doctor took this request, or the patient left.')
  return ok(c, null)
})

async function myCall(c: Ctx): Promise<Row> {
  need(c, 'prescribe')
  const v = await c.env.DB.prepare("SELECT * FROM video_visits WHERE id = ? AND staff_id = ? AND status = 'accepted'").bind(c.req.param('id'), c.get('staff').id).first<Row>()
  if (!v) throw new ApiError(404, 'not_found', 'No open call with this patient.')
  return v
}
practiceRoutes.get('/connect/:id', async (c) => {
  const v = await myCall(c)
  return ok(c, { signals: await readSignals(c.env.DB, c.get('vault'), v.id, 'patient', Number(c.req.query('after'))), ...(c.req.query('ice') ? { ice: await iceServers(c.env) } : {}) })
})
practiceRoutes.post('/connect/:id/signal', async (c) => {
  const v = await myCall(c)
  return ok(c, { id: await sendSignal(c.env.DB, c.get('vault'), v.id, 'staff', (await readBody(c)).message) })
})
practiceRoutes.post('/connect/:id/end', async (c) => {
  const v = await myCall(c)
  await commit(c.env.DB, [
    c.env.DB.prepare("UPDATE video_visits SET status = 'completed', ended_at = ? WHERE id = ?").bind(now(), v.id),
    c.env.DB.prepare("UPDATE bookings SET status = 'done', updated_at = ? WHERE id = ? AND status = 'arrived'").bind(now(), v.booking_id),
    ...purgeVideo(c.env.DB),
  ], entry(c, 'end', 'video_request', { resourceId: v.id }))
  return ok(c, null)
})

// --- Text modules and letters -----------------------------------------------------------

practiceRoutes.get('/text-modules', async (c) => {
  need(c, 'clinical:read')
  return ok(c, await all(c, 'SELECT id, shortcut, body FROM text_modules WHERE facility_id = ? ORDER BY shortcut', facility(c)))
})
/** Same shortcut again replaces the text. */
practiceRoutes.post('/text-modules', async (c) => {
  need(c, 'clinical:write')
  const b = await readBody(c), shortcut = must(b, 'shortcut', 30).toLowerCase(), body = must(b, 'body', 5000), id = uuid()
  if (!/^[\p{L}\p{N}_-]+$/u.test(shortcut)) throw bad('A shortcut is one word made of letters and digits.')
  await commit(c.env.DB, [c.env.DB.prepare('INSERT INTO text_modules (id, facility_id, shortcut, body, created_by, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (facility_id, shortcut) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at')
    .bind(id, facility(c), shortcut, body, c.get('staff').id, now())], entry(c, 'save', 'text_module', { detail: shortcut }))
  return ok(c, null, 201)
})
practiceRoutes.post('/text-modules/:id/delete', async (c) => {
  need(c, 'clinical:write')
  const m = await find(c, 'text_modules', c.req.param('id'), 'Text module')
  await commit(c.env.DB, [c.env.DB.prepare('DELETE FROM text_modules WHERE id = ?').bind(m.id)], entry(c, 'delete', 'text_module', { detail: m.shortcut }))
  return ok(c, null)
})

practiceRoutes.post('/patients/:id/letters', async (c) => {
  need(c, 'prescribe')
  const a = await openPatient(c, c.req.param('id'), 'clinical:write'), b = await readBody(c), id = uuid(), v = c.get('vault'), signed_at = now(), author_id = c.get('staff').id
  const recipient = must(b, 'recipient', 500), subject = must(b, 'subject', 200), body = must(b, 'body', 50_000)
  await save(c, a, [insert(c, 'ehr_letters', {
    id, patient_id: a.p.id, recipient: await v.seal('letter-to:' + id, recipient), subject: await v.seal('letter-subject:' + id, subject), body: await v.seal('letter:' + id, body), author_id, signed_at,
    content_hash: await v.blind('signed-letter', JSON.stringify([id, author_id, signed_at, recipient, subject, body])),
  })], 'create', 'letter', id)
  return ok(c, { id }, 201)
})
