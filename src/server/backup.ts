import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'

/** Encrypted copies of the database file. Format: "SCB1", 16 bytes salt, 12 bytes nonce, 16 bytes seal, content (AES-256-GCM). */
const MARK = Buffer.from('SCB1'), KEEP = 14, NAME = /^selectcare-\d{8}T\d{6}Z\.scb$/

const derive = (key: string, salt: Buffer) => scryptSync(key, salt, 32)

export function encrypt(plain: Buffer, key: string): Buffer {
  const salt = randomBytes(16), nonce = randomBytes(12), c = createCipheriv('aes-256-gcm', derive(key, salt), nonce)
  c.setAAD(MARK)
  const body = Buffer.concat([c.update(gzipSync(plain)), c.final()])
  return Buffer.concat([MARK, salt, nonce, c.getAuthTag(), body])
}
export function decrypt(sealed: Buffer, key: string): Buffer {
  if (!sealed.subarray(0, 4).equals(MARK)) throw new Error('This is not a backup of SelectCare OS.')
  const d = createDecipheriv('aes-256-gcm', derive(key, sealed.subarray(4, 20)), sealed.subarray(20, 32))
  d.setAAD(MARK); d.setAuthTag(sealed.subarray(32, 48))
  try { return gunzipSync(Buffer.concat([d.update(sealed.subarray(48)), d.final()])) } catch { throw new Error('The key is wrong or the file was changed.') }
}

/** Writes a copy, proves that it can be read again, and keeps the newest 14. Returns the file name. */
export function backup(db: DatabaseSync, folder: string, key: string): string {
  if (key.length < 32) throw new Error('BACKUP_KEY needs at least 32 characters.')
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const name = `selectcare-${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}.scb`, plain = join(folder, `.${process.pid}-${randomBytes(4).toString('hex')}.tmp`)
  try {
    db.prepare('VACUUM INTO ?').run(plain); chmodSync(plain, 0o600)
    const bytes = readFileSync(plain), sealed = encrypt(bytes, key)
    if (!decrypt(sealed, key).equals(bytes)) throw new Error('The copy could not be read again.')
    writeFileSync(plain + '.enc', sealed, { mode: 0o600 }); renameSync(plain + '.enc', join(folder, name))
  } finally { rmSync(plain, { force: true }); rmSync(plain + '.enc', { force: true }) }
  for (const old of readdirSync(folder).filter((f) => NAME.test(f)).sort().slice(0, -KEEP)) rmSync(join(folder, old))
  return name
}
export const newest = (folder: string): Date | null => {
  try {
    const f = readdirSync(folder).filter((x) => NAME.test(x)).sort().at(-1)
    return f ? new Date(f.slice(11, 27).replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, '$1-$2-$3T$4:$5:$6Z')) : null
  } catch { return null }
}
