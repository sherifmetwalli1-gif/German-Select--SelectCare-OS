const enc = new TextEncoder()
const dec = new TextDecoder()
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const PREFIX = 'v1.'

export interface Vault {
  /** Encrypts. `place` names the row, so a value copied to another row no longer opens. */
  seal(place: string, plain: string): Promise<string>
  open(place: string, stored: string): Promise<string>
  /** Keyed hash for lookups. Same input, same output, but useless without the key. */
  blind(kind: string, plain: string): Promise<string>
}

const cache = new Map<string, Promise<Vault>>()

/** Field encryption with a key that is not in the database: a copied database alone reveals nothing sealed. */
export function vault(key: string): Promise<Vault> {
  let v = cache.get(key)
  if (!v) cache.set(key, (v = build(key)))
  return v
}

async function build(key: string): Promise<Vault> {
  const root = await crypto.subtle.importKey('raw', enc.encode(key), 'HKDF', false, ['deriveKey'])
  const from = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode(info) })
  const aes = await crypto.subtle.deriveKey(from('selectcare field encryption'), root, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const mac = await crypto.subtle.deriveKey(from('selectcare blind index'), root, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign'])
  return {
    async seal(place, plain) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(place) }, aes, enc.encode(plain)))
      let s = ''
      for (const x of data) s += String.fromCharCode(x) // long notes would overflow a spread call
      return PREFIX + b64(iv) + '.' + btoa(s)
    },
    async open(place, stored) {
      // Rows written before encryption existed carry no prefix and stay readable.
      if (!stored.startsWith(PREFIX)) return stored
      const [, iv, data] = stored.split('.')
      return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(place) }, aes, unb64(data)))
    },
    async blind(kind, plain) {
      return b64(new Uint8Array(await crypto.subtle.sign('HMAC', mac, enc.encode(kind + '\0' + plain))))
    },
  }
}
