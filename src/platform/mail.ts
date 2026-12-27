import type { Context } from 'hono'
import { ago, all, now, uuid, type Row, type Secrets } from '../ehr/http'
import type { Vault } from '../ehr/vault'
import { langOf, oneLine, render, type AccountKind, type BookingKind, type Content, type Item } from './mail-texts'
import { facilityOf, localAt } from './schedule'

/**
 * Emails to patients. A message is first written to the table mail_outbox and then sent over HTTPS, so a failing
 * mail service never fails a booking. Without MAIL_URL, MAIL_KEY, MAIL_FROM and SITE_URL nothing is queued.
 *
 * Request: POST MAIL_URL, "Authorization: Bearer MAIL_KEY", "Idempotency-Key: <id>", JSON { from, to: [address], subject, text, html }.
 * Addresses and contents are never logged.
 */

const MINUTE = 60_000, HOUR = 60 * MINUTE
/** Pauses after a failed attempt, in minutes. */
const PAUSES = [1, 5, 30, 120, 360]
const MAX_ATTEMPTS = PAUSES.length + 1
/** Shorter than the 24 hours for which the mail service recognises a repeated Idempotency-Key. */
const LIFETIME = 20 * HOUR
/** A worker that vanished while sending is replaced after this time. */
const LEASE = 5 * MINUTE
const KEEP_DAYS = 90
const FINAL = "('sent','failed','skipped')", OPEN = "('waiting','sending')"
// Deliberately strict: only plain addresses, so nothing can add a second recipient or a name.
const ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,62})(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}))+$/

type C = Context<any>
const inMs = (ms: number) => new Date(Date.now() + ms).toISOString()

/** Plain HTTP only on this computer, for tests. */
function httpsUrl(s: string | undefined): URL | null {
  try { const u = new URL(s ?? ''); return u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)) ? u : null } catch { return null }
}
export function mailConfig(env: Partial<Secrets>): { url: string; key: string; from: string; site: string } | null {
  const url = httpsUrl(env.MAIL_URL), site = httpsUrl(env.SITE_URL), from = env.MAIL_FROM?.trim() ?? '', key = env.MAIL_KEY?.trim() ?? ''
  const address = /^[^<>"\u0000-\u001f]*<([^<>\s]+)>$/.exec(from)?.[1] ?? from
  return url && site && key && /^[\x21-\x7e]+$/.test(key) && ADDRESS.test(address) ? { url: url.href, key, from, site: site.origin } : null
}
export const mailReady = (env: Partial<Secrets>) => mailConfig(env) !== null

/** Runs after the answer has gone out. Without that ability (tests) it runs before. */
export async function later(c: C, job: Promise<unknown>) {
  const quiet = job.catch((e) => console.error('Mail job failed', c.get('requestId'), (e as Error).name))
  try { c.executionCtx.waitUntil(quiet) } catch { await quiet }
}

/**
 * The code in emailed links. It is derived from the stored hash, so no readable code has to be kept, and a new
 * private link made by staff stops this one too.
 */
export const mailCode = async (v: Vault, b: Row) => (await v.blind('booking-mail:' + b.id, b.code_hash)).replace(/\W/g, '')

/** Compares keyed hashes, so the time it takes says nothing about the stored value. */
export async function same(v: Vault, a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([v.blind('compare', a), v.blind('compare', b)])
  let diff = x.length ^ y.length
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i)
  return diff === 0
}

const stateOf = (b: Row) => `${b.date} ${b.time} ${b.status}`

/** Queues one message. False if this event was queued before. */
async function put(env: Secrets, v: Vault, m: { kind: BookingKind | AccountKind; dedupe: string; facility: string; to: string; content: Content; expires: string; account?: string | null; bookings?: Row[] }): Promise<boolean> {
  const id = uuid(), usable = m.to.length <= 254 && ADDRESS.test(m.to), at = now()
  const rows = (m.bookings ?? [null]).map((b, i) => ({
    id: i ? uuid() : id, dedupe: i ? `${m.dedupe}+${i}` : m.dedupe, facility_id: m.facility, booking_id: b?.id ?? null, account_id: b ? b.account_id ?? null : m.account ?? null, with_id: i ? id : null, kind: m.kind, state: b ? stateOf(b) : null,
    recipient: null as string | null, content: null as string | null, status: usable ? 'waiting' : 'failed', next_at: at, expires_at: m.expires, reason: usable ? null : 'address', created_at: at, finished_at: usable ? null : at,
  }))
  if (usable) { rows[0].recipient = await v.seal('mail-to:' + id, m.to); rows[0].content = await v.seal('mail:' + id, JSON.stringify(m.content)) }
  const keys = Object.keys(rows[0]) as (keyof (typeof rows)[0])[]
  const [r] = await env.DB.batch(rows.map((x) => env.DB.prepare(`INSERT INTO mail_outbox (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')}) ON CONFLICT (dedupe) DO NOTHING`).bind(...keys.map((k) => x[k]))))
  return usable && r.meta.changes > 0
}

/** `bookings` of one person at one clinic, as they are now. */
async function queueBooking(env: Secrets, v: Vault, kind: BookingKind, bookings: Row[], dedupe: string): Promise<boolean> {
  const cfg = mailConfig(env), b = bookings[0]
  if (!cfg || !b) return false
  const { email } = JSON.parse(await v.open('booking:' + b.id, b.details))
  if (!email) return false
  const f = await env.DB.prepare('SELECT name FROM ehr_facilities WHERE id = ?').bind(b.facility_id).first<Row>(), language = langOf(b.language)
  const items: Item[] = await Promise.all(bookings.map(async (x) => {
    const hash = `?lang=${language}#booking=${x.id}.${await mailCode(v, x)}`
    return { id: x.id, date: x.date, time: x.time, video: x.consultation_type === 'telemedicine', pending: x.status === 'requested', link: `${cfg.site}/account${hash}`, join: `${cfg.site}/video${hash}` }
  }))
  return put(env, v, { kind, dedupe, facility: b.facility_id, to: email, content: { language, clinic: f!.name, items }, expires: inMs(LIFETIME), bookings })
}

/** Tells the patient about a booking. Never throws. True if an email is on its way. */
export async function bookingMail(c: C, kind: BookingKind, bookings: Row[], dedupe = `${kind}:${bookings[0]?.id}${kind === 'cancelled' ? '' : ':' + uuid()}`): Promise<boolean> {
  try {
    if (!(await queueBooking(c.env, c.get('vault'), kind, bookings, dedupe))) return false
    await later(c, work(c.env, c.get('vault')))
    return true
  } catch (e) {
    console.error('Mail not queued', c.get('requestId'), (e as Error).name)
    return false
  }
}

/** Messages about the account itself: `link` is a path on this site. Queues only; the caller starts the sending. */
export async function accountMail(env: Secrets, v: Vault, kind: AccountKind, a: Row, language: unknown, more: { link?: string; minutes?: number; once?: string } = {}): Promise<boolean> {
  const cfg = mailConfig(env), f = cfg && await facilityOf(env.DB)
  if (!cfg || !f) return false
  const d = JSON.parse(await v.open('account:' + a.id, a.details)), l = langOf(d.language ?? language)
  return put(env, v, {
    kind, dedupe: `${kind}:${a.id}:${more.once ?? uuid()}`, facility: f.id, account: a.id, to: d.email, expires: inMs(Math.min((more.minutes ?? Infinity) * MINUTE, LIFETIME)),
    content: { language: l, clinic: f.name, ...(more.link ? { link: cfg.site + more.link.replace('#', `?lang=${l}#`) } : {}) },
  })
}

/** Queues what is due before appointments, for people who agreed to it. */
export async function queueReminders(env: Secrets, v: Vault, max = 10): Promise<number> {
  let n = 0
  for (const f of await all({ env }, 'SELECT id, country FROM ehr_facilities')) {
    // Whoever booked less than 12 hours before has just been told and needs no reminder.
    for (const [kind, from, to] of [['video', 5 * MINUTE, HOUR], ['reminder', 12 * HOUR, 24 * HOUR]] as const) {
      if (n >= max) return n
      const a = localAt(f.country, Date.now() + from), b = localAt(f.country, Date.now() + to)
      const rows = await all({ env }, `SELECT b.* FROM bookings b WHERE b.facility_id = ? AND b.date BETWEEN ? AND ? AND b.date || ' ' || b.time > ? AND b.date || ' ' || b.time <= ? AND b.status = 'confirmed' AND b.reminder = 1${kind === 'video' ? " AND b.consultation_type = 'telemedicine'" : ''}
        AND NOT EXISTS (SELECT 1 FROM mail_outbox m WHERE m.dedupe = ? || b.id || ':' || b.date || ' ' || b.time) ORDER BY b.date, b.time LIMIT ?`, f.id, a.slice(0, 10), b.slice(0, 10), a, b, kind + ':', max - n)
      for (const x of rows) if (await queueBooking(env, v, kind, [x], `${kind}:${x.id}:${x.date} ${x.time}`)) n++
    }
  }
  return n
}

const wipe = 'recipient = NULL, content = NULL'

/** Sends what is due, newest first unless `oldest`. Also gives up on expired messages and deletes old entries. */
export async function work(env: Secrets, v: Vault, max = 5, oldest = false) {
  const cfg = mailConfig(env), done = { sent: 0, failed: 0, more: false }, t = now()
  await env.DB.batch([
    env.DB.prepare(`UPDATE mail_outbox SET status = 'failed', reason = COALESCE(reason, 'expired'), finished_at = ?, ${wipe} WHERE status IN ${OPEN} AND expires_at <= ?`).bind(t, t),
    env.DB.prepare(`DELETE FROM mail_outbox WHERE created_at < ? AND status IN ${FINAL}`).bind(ago(KEEP_DAYS * 24 * HOUR)),
    env.DB.prepare('DELETE FROM account_tokens WHERE created_at < ? AND expires_at < ?').bind(ago(24 * HOUR), t),
  ])
  if (!cfg) return done
  const due = await all({ env }, `SELECT id FROM mail_outbox WHERE with_id IS NULL AND status IN ${OPEN} AND next_at <= ? AND attempts < ? ORDER BY created_at ${oldest ? 'ASC' : 'DESC'} LIMIT ?`, now(), MAX_ATTEMPTS, max + 1)
  done.more = due.length > max
  for (const { id } of due.slice(0, max)) {
    const r = await sendOne(env, v, cfg, id)
    if (r === 'sent') done.sent++
    if (r === 'failed') done.failed++
  }
  return done
}

async function sendOne(env: Secrets, v: Vault, cfg: NonNullable<ReturnType<typeof mailConfig>>, id: string): Promise<string | null> {
  // Taking the message is one statement, so two workers cannot send it at the same time.
  const m = await env.DB.prepare(`UPDATE mail_outbox SET status = 'sending', attempts = attempts + 1, next_at = ? WHERE id = ? AND status IN ${OPEN} AND next_at <= ? AND attempts < ? RETURNING *`).bind(inMs(LEASE), id, now(), MAX_ATTEMPTS).first<Row>()
  if (!m) return null
  const finish = async (status: 'sent' | 'failed' | 'skipped', reason: string | null = null) => {
    await env.DB.prepare(`UPDATE mail_outbox SET status = ?, reason = ?, finished_at = ?, ${wipe} WHERE id = ? OR with_id = ?`).bind(status, reason, now(), id, id).run()
    return status
  }
  let reason: string
  try {
    const content: Content = JSON.parse(await v.open('mail:' + id, m.content)), to = await v.open('mail-to:' + id, m.recipient)
    if (content.items) {
      // The appointment may have changed since. Then a newer message says so, and this one must not contradict it.
      const rows = await all({ env }, `SELECT b.id, b.date, b.time, f.country FROM mail_outbox m JOIN bookings b ON b.id = m.booking_id JOIN ehr_facilities f ON f.id = b.facility_id
        WHERE (m.id = ? OR m.with_id = ?) AND m.state = b.date || ' ' || b.time || ' ' || b.status AND (m.kind NOT IN ('reminder','video') OR b.reminder = 1)`, id, id)
      content.items = content.items.filter((i) => rows.some((r) => r.id === i.id && `${r.date} ${r.time}` > localAt(r.country)))
      if (!content.items.length) return await finish('skipped')
    }
    const { subject, text, html } = render(m.kind, content)
    const r = await fetch(cfg.url, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10_000),
      headers: { Authorization: 'Bearer ' + cfg.key, 'Content-Type': 'application/json', 'Idempotency-Key': id },
      body: JSON.stringify({ from: oneLine(cfg.from), to: [to], subject, text, html }),
    })
    // The answer may repeat the address, so it is neither read nor stored.
    await r.body?.cancel().catch(() => {})
    if (r.ok) return await finish('sent')
    reason = r.status < 400 || [401, 403, 404, 405].includes(r.status) ? 'settings' : [408, 409, 425, 429].includes(r.status) || r.status >= 500 ? 'busy' : 'rejected'
  } catch { reason = 'network' }
  console.error('Mail not sent', id, reason)
  if (reason === 'rejected' || m.attempts >= MAX_ATTEMPTS) return finish('failed', reason)
  await env.DB.prepare(`UPDATE mail_outbox SET status = 'waiting', reason = ?, next_at = ? WHERE id = ? AND status = 'sending' AND attempts = ?`).bind(reason, inMs(PAUSES[m.attempts - 1] * MINUTE), id, m.attempts).run()
  return 'waiting'
}

/** For the calendar: was the patient told about the booking as it is now? The newest message counts, so a failed second try is seen. */
export async function messageStates(env: Secrets, facility: string, bookings: Row[]): Promise<Map<string, { status: string; reason: string | null; at: string }>> {
  const out = new Map<string, { status: string; reason: string | null; at: string }>()
  const rows = await all({ env }, "SELECT booking_id, state, status, reason, created_at, finished_at FROM mail_outbox WHERE facility_id = ? AND booking_id IN (SELECT value FROM json_each(?)) AND status <> 'skipped' AND (kind NOT IN ('reminder','video') OR status = 'sent') ORDER BY created_at", facility, JSON.stringify(bookings.map((b) => b.id)))
  for (const r of rows) if (bookings.some((b) => b.id === r.booking_id && stateOf(b) === r.state)) out.set(r.booking_id, { status: r.status === 'sending' ? 'waiting' : r.status, reason: r.reason, at: r.finished_at ?? r.created_at })
  return out
}

/** The button "send again". A message that is still waiting is tried now instead of being doubled. */
export async function sendAgain(c: C, b: Row): Promise<boolean> {
  const kind = ({ requested: 'received', confirmed: 'confirmed', cancelled: 'cancelled' } as Record<string, BookingKind>)[b.status]
  const waiting = await c.env.DB.prepare("SELECT COALESCE(with_id, id) AS id, status FROM mail_outbox WHERE booking_id = ? AND state = ? AND status IN ('waiting','sending') LIMIT 1").bind(b.id, stateOf(b)).first() as Row | null
  if (!waiting) return bookingMail(c, kind, [b], `again:${b.id}:${Math.floor(Date.now() / MINUTE)}`)
  await c.env.DB.prepare("UPDATE mail_outbox SET next_at = ? WHERE id = ? AND status = 'waiting'").bind(now(), waiting.id).run()
  await later(c, work(c.env, c.get('vault')))
  return true
}
