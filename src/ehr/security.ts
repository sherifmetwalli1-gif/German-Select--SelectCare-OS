import { sign, verify } from 'hono/jwt'

const enc = new TextEncoder()
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
export const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)))

// Workers refuse more than 100,000 PBKDF2 iterations.
const ITERATIONS = 100_000

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256)
  return new Uint8Array(bits)
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(await derive(password, salt, ITERATIONS))}`
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [, iterations, salt, hash] = stored.split('$')
  const expected = unb64(hash)
  const actual = await derive(password, unb64(salt), Number(iterations))
  let diff = expected.length ^ actual.length
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i]
  return diff === 0
}

/** Same cost as a real check, so an unknown email is not faster to reject. */
export const DUMMY_HASH = `pbkdf2$${ITERATIONS}$${b64(new Uint8Array(16))}$${b64(new Uint8Array(32))}`

/** Signed out after this long without activity, and after this long in any case. */
export const IDLE_SECONDS = 15 * 60
export const SESSION_SECONDS = 8 * 3600

export interface Session {
  sub: string
  v: number
  /** The second login step was done. */
  mfa: boolean
  /** Sign-in time. Kept when the session is extended, so activity cannot stretch it past SESSION_SECONDS. */
  start: number
  iat: number
}

/** `aud` keeps staff and patient sessions apart: one can never be used as the other. */
export const createSession = (aud: 'ehr' | 'patient', s: { sub: string; v: number; mfa?: boolean; start?: number }, secret: string) => {
  const iat = Math.floor(Date.now() / 1000), start = s.start ?? iat
  return sign({ sub: s.sub, v: s.v, mfa: !!s.mfa, start, aud, iat, exp: Math.min(iat + IDLE_SECONDS, start + SESSION_SECONDS) }, secret, 'HS256')
}

export async function readSession(aud: 'ehr' | 'patient', token: string | undefined, secret: string): Promise<Session | null> {
  if (!token) return null
  try {
    const p = await verify(token, secret, 'HS256')
    return p.aud === aud && typeof p.sub === 'string' && typeof p.start === 'number'
      ? { sub: p.sub, v: Number(p.v), mfa: p.mfa === true, start: p.start, iat: Number(p.iat) } : null
  } catch {
    return null
  }
}

/** Atomic counter, so parallel guesses all count. Ten misses lock for 15 minutes. */
export const countMiss = (db: D1Database, table: 'ehr_staff' | 'patient_accounts', id: string) => db.prepare(
  `UPDATE ${table} SET locked_until = CASE WHEN failed_logins + 1 >= 10 THEN ? ELSE locked_until END,
   failed_logins = CASE WHEN failed_logins + 1 >= 10 THEN 0 ELSE failed_logins + 1 END WHERE id = ?`,
).bind(new Date(Date.now() + 15 * 60_000).toISOString(), id)
