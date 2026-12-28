import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statfsSync, writeFileSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from '@hono/node-server'
import app from '../index'
import type { FileStore } from '../ehr/http'
import { backup, newest } from './backup'
import { migrate, openDatabase } from './d1'

/** Runs the app on an ordinary Node.js server, for example at Hostinger. Set-up: docs/HOSTINGER.md. */

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.pdf': 'application/pdf', '.mp4': 'video/mp4',
}

/** Only files below `root`, never hidden ones. */
export function staticFile(root: string, path: string): Response | null {
  let name: string
  try { name = decodeURIComponent(path) } catch { return null }
  if (/[\0\\]|\/\.|\/\//.test(name)) return null
  const file = resolve(root, '.' + name), type = TYPES[extname(file).toLowerCase()]
  if (!file.startsWith(resolve(root) + sep) || !type) return null
  try { return new Response(readFileSync(file), { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' } }) } catch { return null }
}

/**
 * The visitor's address. Visitors can invent these headers, so only the entries added by our own proxies count:
 * PROXY_HOPS is how many of them there are. Without it we do not guess, and limits per address are off.
 */
export function clientIp(forwarded: string | null, hops: number): string | null {
  const list = (forwarded ?? '').split(',').map((s) => s.trim()).filter(Boolean), ip = hops > 0 ? list.at(-hops) : undefined
  return ip && /^[0-9a-fA-F:.]{3,45}$/.test(ip) ? ip : null
}

/** The small part of a KV namespace that the access log needs, as files outside the database. */
export function files(folder: string) {
  const at = (key: string) => join(folder, Buffer.from(key).toString('base64url') + '.json')
  const read = (key: string) => (existsSync(at(key)) ? JSON.parse(readFileSync(at(key), 'utf8')) as { value: string; metadata?: unknown } : null)
  return {
    get: async (key: string, type?: string) => { const x = read(key); return x && type === 'json' ? JSON.parse(x.value) : x?.value ?? null },
    put: async (key: string, value: string, options?: { metadata?: unknown }) => {
      mkdirSync(folder, { recursive: true, mode: 0o700 })
      const tmp = `${at(key)}.${randomBytes(4).toString('hex')}`
      writeFileSync(tmp, JSON.stringify({ value, metadata: options?.metadata }), { mode: 0o600 }); renameSync(tmp, at(key))
    },
    delete: async (key: string) => rmSync(at(key), { force: true }),
    list: async ({ prefix = '' }: { prefix?: string } = {}) => {
      const names = existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.json')).map((f) => Buffer.from(f.slice(0, -5), 'base64url').toString()).filter((k) => k.startsWith(prefix)).sort() : []
      return { keys: names.map((name) => ({ name, metadata: read(name)?.metadata })), list_complete: true }
    },
  } as unknown as KVNamespace
}

/** Encrypted patient files. `copies` is an optional second folder, best on another disk; a file is only confirmed once both have it. */
export function fileStore(folder: string, copies?: string): FileStore {
  const NAME = /^[0-9a-f-]{36}$/, at = (root: string, key: string) => { if (!NAME.test(key)) throw new Error('Bad file name'); return join(root, key.slice(0, 2), key + '.bin') }
  const write = async (root: string, key: string, value: Uint8Array) => {
    const to = at(root, key), tmp = `${to}.${randomBytes(4).toString('hex')}`
    await mkdir(dirname(to), { recursive: true, mode: 0o700 })
    try { await writeFile(tmp, value, { mode: 0o600, flush: true }); await rename(tmp, to) } catch (e) { await rm(tmp, { force: true }); throw e }
  }
  const roots = copies ? [folder, copies] : [folder]
  return {
    put: async (key, value) => { for (const root of roots) await write(root, key, value) },
    get: async (key) => {
      for (const root of roots) {
        try { const b = await readFile(at(root, key)); return { arrayBuffer: async () => new Uint8Array(b).buffer } } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e }
      }
      return null
    },
    delete: async (key) => { for (const root of roots) await rm(at(root, key), { force: true }) },
  }
}

const dataFolder = (settings: NodeJS.ProcessEnv) => resolve(settings.DATA_DIR || join(homedir(), 'selectcare-data'))
/** The existing database, for commands beside the running app. Never creates one. */
export function openData(settings: NodeJS.ProcessEnv = process.env) {
  const file = join(dataFolder(settings), 'selectcare.db')
  if (!existsSync(file)) throw new Error(`There is no database at ${file}. Is DATA_DIR set?`)
  return openDatabase(file)
}

export function start(settings: NodeJS.ProcessEnv = process.env, base = dirname(fileURLToPath(import.meta.url))) {
  // Outside the app's folder, because every deployment replaces that folder.
  const data = dataFolder(settings)
  if ((data + sep).startsWith(base + sep)) throw new Error('DATA_DIR must be outside the app folder: every deployment replaces that folder.')
  mkdirSync(data, { recursive: true, mode: 0o700 }); chmodSync(data, 0o700)
  const file = join(data, 'selectcare.db'), db = openDatabase(file)
  chmodSync(file, 0o600)
  const updates = migrate(db, join(base, 'migrations'), file)
  if (updates.length) console.log('Database updated:', updates.join(', '))

  // Only used inside this process, so nobody has to set it.
  const job = settings.JOB_SECRET || randomBytes(32).toString('hex'), hops = Number(settings.PROXY_HOPS) || 0
  const copies = settings.BACKUP_DIR || join(data, 'backups'), startedAt = new Date().toISOString()
  const facts = () => { let freeGb = null; try { const d = statfsSync(data); freeGb = Math.round(d.bavail * d.bsize / 1e8) / 10 } catch { /* unknown */ } return { backups: !!settings.BACKUP_KEY, lastBackup: newest(copies)?.toISOString() ?? null, freeGb, startedAt } }
  const env = { ...settings, SERVER: facts, JOB_SECRET: job, DB: db.d1, KV: files(join(data, 'log-copy')), FILES: fileStore(join(data, 'files'), settings.BACKUP_DIR ? join(resolve(settings.BACKUP_DIR), 'files') : undefined) } as any
  const pub = join(base, 'public'), ctx = { waitUntil: (p: Promise<unknown>) => void p.catch((e) => console.error('Background work failed', e?.name)), passThroughOnException() {} } as any

  const handle = async (incoming: Request): Promise<Response> => {
    const url = new URL(incoming.url)
    if (url.pathname.startsWith('/static/')) return (['GET', 'HEAD'].includes(incoming.method) && staticFile(pub, url.pathname)) || new Response('Not found', { status: 404 })
    const headers = new Headers(incoming.headers), ip = clientIp(headers.get('X-Forwarded-For'), hops)
    headers.delete('CF-Connecting-IP')
    if (ip) headers.set('CF-Connecting-IP', ip)
    return app.fetch(new Request(incoming, { headers }), env, ctx)
  }
  const server = serve({ fetch: handle, port: Number(settings.PORT) || 3000, hostname: settings.HOST || '0.0.0.0' }, (i) => console.log('SelectCare OS is running on port', i.port))

  const chores = async () => {
    try {
      const r = await app.fetch(new Request('http://localhost/api/jobs/mail', { method: 'POST', headers: { Authorization: 'Bearer ' + job, 'Content-Type': 'application/json' }, body: '{}' }), env, ctx)
      if (!r.ok && r.status !== 503) console.error('Mail job answered', r.status)
    } catch (e) { console.error('Mail job failed', (e as Error).name) }
    if (settings.BACKUP_KEY && Date.now() - (newest(copies)?.getTime() ?? 0) > 24 * 3600_000) {
      try { console.log('Backup written:', backup(db.sqlite, copies, settings.BACKUP_KEY)) } catch (e) { console.error('BACKUP FAILED', (e as Error).message) }
    }
  }
  if (!settings.BACKUP_KEY) console.warn('BACKUP_KEY is not set: no backups are made.')
  if (!hops) console.warn('PROXY_HOPS is not set: limits per visitor address are off.')
  const first = setTimeout(chores, 5_000), timer = setInterval(chores, 10 * 60_000)
  const stop = () => { clearTimeout(first); clearInterval(timer); return new Promise<void>((done) => server.close(() => { db.close(); done() })) }
  return { server, db, env, stop, chores }
}
