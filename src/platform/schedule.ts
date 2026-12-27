import { ApiError, bad, must, type Row } from '../ehr/http'
import { DOCTORS } from './doctors'

/** The calendar. All dates and times are the clinic's local ones, kept as text ("2027-03-28", "09:30"). */

const ZONES: Record<string, string> = { DE: 'Europe/Berlin', AE: 'Asia/Dubai', EG: 'Africa/Cairo', GB: 'Europe/London' }
/** "2027-03-28 09:30" at the clinic. Comparing these as text gets summer time right without any arithmetic. */
export const localAt = (country: string, at = Date.now()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: ZONES[country] ?? ZONES.DE, dateStyle: 'short', timeStyle: 'short' }).format(at)

export const addDays = (date: string, n: number) => new Date(Date.parse(date + 'T00:00Z') + n * 86_400_000).toISOString().slice(0, 10)
const weekday = (date: string) => new Date(date + 'T00:00Z').getUTCDay() || 7
export const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
export const timeOf = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

const HORIZON = 12 * 7
export const doctorById = (id: unknown) => DOCTORS.find((d) => d.id === id)

export const facilityOf = (db: D1Database) => db.prepare('SELECT id, name, country FROM ehr_facilities ORDER BY created_at LIMIT 1').first<Row>()

/** Start times a patient can book: working hours minus absences and bookings, filled without gaps. */
export async function openTimes(db: D1Database, country: string, doctorId: string, minutes: number, from: string, days: number): Promise<{ date: string; time: string; end: string }[]> {
  const first = addDays(localAt(country).slice(0, 10), 1), last = addDays(first, HORIZON - 1), to = addDays(from, days - 1)
  const [hours, away, taken] = (await db.batch<Row>([
    db.prepare('SELECT weekday, from_time, to_time FROM doctor_hours WHERE doctor_id = ? ORDER BY from_time').bind(doctorId),
    db.prepare('SELECT from_date, to_date FROM doctor_absences WHERE doctor_id = ? AND to_date >= ? AND from_date <= ?').bind(doctorId, from, to),
    db.prepare("SELECT date, time, end_time FROM bookings WHERE doctor_id = ? AND date BETWEEN ? AND ? AND status <> 'cancelled' ORDER BY time").bind(doctorId, from, to),
  ])).map((r) => r.results)
  const out = []
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i)
    if (date < first || date > last || away.some((a) => a.from_date <= date && date <= a.to_date)) continue
    const busy = taken.filter((t) => t.date === date).map((t) => [minutesOf(t.time), minutesOf(t.end_time)])
    for (const h of hours.filter((x) => x.weekday === weekday(date))) {
      for (let t = minutesOf(h.from_time); t + minutes <= minutesOf(h.to_time);) {
        const hit = busy.find(([a, b]) => a < t + minutes && t < b)
        if (hit) { t = hit[1]; continue }
        out.push({ date, time: timeOf(t), end: timeOf(t + minutes) })
        t += minutes
      }
    }
  }
  return out
}

/** For the doctor catalogue: the next free half hours in one week. */
export async function freeSlots(db: D1Database | undefined, doctor: { id: string; location: string }, week = 0) {
  const w = Number.isInteger(week) && week >= 0 && week < 12 ? week : 0
  // A site that is not set up yet simply has no times to offer.
  const times = db ? await facilityOf(db).then((f) => (f ? openTimes(db, f.country, doctor.id, 30, addDays(localAt(f.country).slice(0, 10), 1 + w * 7), 7) : [])).catch(() => []) : []
  return times.map((t) => ({ id: `${doctor.id}-${t.date}-${t.time}`, doctorId: doctor.id, date: t.date, startTime: t.time, endTime: t.end, duration: 30, available: true, type: 'onsite', location: doctor.location }))
}

export function dayField(b: Row, key: string): string {
  const v = must(b, key, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || new Date(v + 'T00:00Z').toISOString().slice(0, 10) !== v) throw bad(`${key} must be a real date (YYYY-MM-DD).`)
  return v
}
export function timeField(b: Row, key: string): string {
  const v = must(b, key, 5)
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw bad(`${key} must be a time (HH:MM).`)
  return v
}
export function endOf(time: string, minutes: number): string {
  const end = minutesOf(time) + minutes
  if (end >= 24 * 60) throw bad('The appointment must end before midnight.')
  return timeOf(end)
}

const FREE = "NOT EXISTS (SELECT 1 FROM bookings o WHERE o.doctor_id = ? AND o.date = ? AND o.status <> 'cancelled' AND o.time < ? AND o.end_time > ? AND o.id <> ?)"

/** Stores a booking only if nothing overlaps. The check and the write are one statement, so two people cannot both win. */
export function insertBooking(db: D1Database, row: Row): D1PreparedStatement {
  const keys = Object.keys(row)
  return db.prepare(`INSERT INTO bookings (${keys.join(', ')}) SELECT ${keys.map(() => '?').join(', ')} WHERE ${FREE}`)
    .bind(...keys.map((k) => row[k] ?? null), row.doctor_id, row.date, row.end_time, row.time, row.id)
}
export function moveBooking(db: D1Database, b: Row, date: string, time: string, end: string, status: string, at: string): D1PreparedStatement {
  return db.prepare(`UPDATE bookings SET date = ?, time = ?, end_time = ?, status = ?, updated_at = ? WHERE id = ? AND status IN ('requested','confirmed') AND ${FREE}`)
    .bind(date, time, end, status, at, b.id, b.doctor_id, date, end, time, b.id)
}
export const slotTaken = () => new ApiError(409, 'slot_taken', 'This time has just been taken. Please choose another one.')
export const lengthOf = (b: Row) => minutesOf(b.end_time) - minutesOf(b.time)
