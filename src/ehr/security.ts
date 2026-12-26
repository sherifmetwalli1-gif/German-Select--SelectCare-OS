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

export const SESSION_SECONDS = 8 * 3600

export const createSession = (staffId: string, version: number, secret: string) => {
  const now = Math.floor(Date.now() / 1000)
  return sign({ sub: staffId, v: version, aud: 'ehr', iat: now, exp: now + SESSION_SECONDS }, secret, 'HS256')
}

export async function readSession(token: string, secret: string): Promise<{ sub: string; v: number } | null> {
  try {
    const p = await verify(token, secret, 'HS256')
    return p.aud === 'ehr' && typeof p.sub === 'string' ? { sub: p.sub, v: Number(p.v) } : null
  } catch {
    return null
  }
}
