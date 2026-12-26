import { bad, type Row, type Secrets } from '../ehr/http'
import type { Vault } from '../ehr/vault'

/**
 * Sets up video consultations. Picture, sound and chat travel directly between the two browsers, encrypted end to end
 * by WebRTC. The server passes on the connection messages below and never sees the consultation.
 */

const MAX_SIGNAL = 20_000, MAX_WAITING = 400

/** Relay for networks that block direct connections. It forwards packets it cannot decrypt. Login valid for 4 hours. */
export async function iceServers(env: Secrets, now = Date.now()): Promise<object[]> {
  const urls = (env.TURN_URLS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  if (!urls.length || !env.TURN_SECRET) return []
  // The shared-secret scheme of coturn: the name is the expiry time, the password its HMAC.
  const username = String(Math.floor(now / 1000) + 4 * 3600), enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(env.TURN_SECRET), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
  return [{ urls, username, credential: btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(username))))) }]
}

export async function sendSignal(db: D1Database, v: Vault, visit: string, side: 'staff' | 'patient', message: unknown): Promise<number> {
  const s = JSON.stringify(message ?? null)
  if (!message || typeof message !== 'object' || s.length > MAX_SIGNAL) throw bad('Invalid connection message.')
  const r = await db.prepare(`INSERT INTO video_signals (visit_id, side, payload, created_at) SELECT ?, ?, ?, ?
    WHERE (SELECT COUNT(*) FROM video_signals WHERE visit_id = ?) < ? AND EXISTS (SELECT 1 FROM video_visits WHERE id = ? AND status = 'accepted')`)
    .bind(visit, side, await v.seal('signal:' + visit, s), new Date().toISOString(), visit, MAX_WAITING, visit).run()
  if (!r.meta.changes) throw bad('The call has ended.')
  return r.meta.last_row_id
}

/** Messages of the other side after `after`. */
export async function readSignals(db: D1Database, v: Vault, visit: string, from: 'staff' | 'patient', after: number) {
  const { results } = await db.prepare('SELECT id, payload FROM video_signals WHERE visit_id = ? AND side = ? AND id > ? ORDER BY id LIMIT 100').bind(visit, from, Number.isSafeInteger(after) ? after : 0).all<Row>()
  return Promise.all(results.map(async (r) => ({ id: r.id, message: JSON.parse(await v.open('signal:' + visit, r.payload)) })))
}

/** Connection data is kept for less than the three months that Anlage 31b BMV-Ä allows. */
export const purgeVideo = (db: D1Database) => {
  const before = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
  return [
    db.prepare("DELETE FROM video_signals WHERE created_at < ? OR visit_id IN (SELECT id FROM video_visits WHERE status IN ('completed','cancelled'))").bind(before(1)),
    db.prepare("DELETE FROM video_visits WHERE requested_at < ? OR (status = 'waiting' AND last_seen_at < ?)").bind(before(80), before(1)),
  ]
}
