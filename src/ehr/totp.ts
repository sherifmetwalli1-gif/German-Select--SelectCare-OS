// Time-based one-time codes (RFC 6238: SHA-1, 30 seconds, 6 digits), as used by all common authenticator apps.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function newSecret(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((b) => ALPHABET[b & 31]).join('')
}

function decode(secret: string): Uint8Array {
  const out: number[] = []
  let bits = 0, value = 0
  for (const ch of secret) {
    value = ((value << 5) | ALPHABET.indexOf(ch)) & 0xffff
    bits += 5
    if (bits >= 8) out.push((value >> (bits -= 8)) & 255)
  }
  return new Uint8Array(out)
}

export const stepNow = () => Math.floor(Date.now() / 30_000)

export async function codeAt(secret: string, step: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', decode(secret) as BufferSource, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
  const counter = new DataView(new ArrayBuffer(8))
  counter.setUint32(0, Math.floor(step / 2 ** 32))
  counter.setUint32(4, step >>> 0)
  const mac = new DataView(await crypto.subtle.sign('HMAC', key, counter.buffer))
  return String((mac.getUint32(mac.getUint8(19) & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

/** Returns the step the code belongs to, or null. Accepts one step either side for clock drift. */
export async function matchCode(secret: string, code: string): Promise<number | null> {
  const now = stepNow()
  let hit: number | null = null
  for (const step of [now - 1, now, now + 1]) if ((await codeAt(secret, step)) === code) hit = step
  return hit
}

/** Ten characters without look-alikes, for example K7MQD-3XWPA. */
export function recoveryCode(): string {
  const s = [...crypto.getRandomValues(new Uint8Array(10))].map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b & 31]).join('')
  return s.slice(0, 5) + '-' + s.slice(5)
}
