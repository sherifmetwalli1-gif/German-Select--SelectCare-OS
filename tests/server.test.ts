import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { backup, decrypt, encrypt, newest } from '../src/server/backup'
import { migrate, openDatabase, plainParameters } from '../src/server/d1'
import { clientIp, files, start, staticFile } from '../src/server/node'

vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {})
const temp = () => mkdtempSync(join(tmpdir(), 'selectcare-')), KEY = 'k'.repeat(40)

describe('Database on our own server', () => {
  it('numbers parameters like SQLite and leaves text alone', () => {
    expect(plainParameters("SELECT ?2, ?1, ?2, '?9', \"a?\" , ?")).toEqual({ sql: "SELECT ?, ?, ?, '?9', \"a?\" , ?", order: [1, 0, 1, 2] })
  })
  it('a batch happens completely or not at all, foreign keys count, and wrong bindings are refused', async () => {
    const { d1, close } = openDatabase(':memory:'); await d1.prepare('CREATE TABLE a (id INTEGER PRIMARY KEY)').run(); await d1.prepare('CREATE TABLE b (a INTEGER REFERENCES a(id))').run()
    await expect(d1.batch([d1.prepare('INSERT INTO a VALUES (?)').bind(1), d1.prepare('INSERT INTO b VALUES (?)').bind(9)])).rejects.toThrow(/FOREIGN KEY/)
    expect(await d1.prepare('SELECT COUNT(*) AS n FROM a').first('n')).toBe(0); expect(await d1.prepare('SELECT * FROM a').first()).toBeNull()
    const r = await d1.batch([d1.prepare('INSERT INTO a VALUES (?)').bind(1), d1.prepare('UPDATE a SET id = 2 WHERE id = ? RETURNING id').bind(1), d1.prepare('UPDATE a SET id = 3 WHERE id = 77')])
    expect(r.map((x) => x.meta.changes)).toEqual([1, 1, 0]); expect(r[1].results).toEqual([{ id: 2 }])
    await expect(d1.prepare('SELECT ?').all()).rejects.toThrow(/bindings/); expect(() => d1.prepare('SELECT ?').bind(undefined)).toThrow(/undefined/); close()
  })
  it('updates run once, a broken one changes nothing, and a copy is kept', () => {
    const d = temp(), m = join(d, 'm'), file = join(d, 'x.db'); mkdirSync(m); writeFileSync(join(m, '0001_a.sql'), 'CREATE TABLE a (x);')
    const db = openDatabase(file); expect(migrate(db, m, file)).toEqual(['0001_a.sql']); expect(migrate(db, m, file)).toEqual([])
    writeFileSync(join(m, '0002_b.sql'), 'CREATE TABLE b (x); CREATE TABLE a (x);')
    expect(() => migrate(db, m, file)).toThrow(/0002_b/); expect(db.sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'b'").get()).toBeUndefined(); expect(readdirSync(d)).toContain('x.db.before-update'); db.close()
  })
})

describe('Backups', () => {
  it('can be read with the key only, and changes are noticed', () => {
    const d = temp(), db = new DatabaseSync(join(d, 'x.db')); db.exec("CREATE TABLE a (x); INSERT INTO a VALUES ('Greta')")
    const name = backup(db, join(d, 'b'), KEY), sealed = readFileSync(join(d, 'b', name)); expect(sealed.includes('Greta')).toBe(false); expect(readdirSync(join(d, 'b'))).toEqual([name]); expect(statSync(join(d, 'b', name)).mode & 0o77).toBe(0)
    writeFileSync(join(d, 'y.db'), decrypt(sealed, KEY)); expect({ ...new DatabaseSync(join(d, 'y.db')).prepare('SELECT * FROM a').get() }).toEqual({ x: 'Greta' })
    expect(() => decrypt(sealed, 'z'.repeat(40))).toThrow(/key/); sealed[60] ^= 1; expect(() => decrypt(sealed, KEY)).toThrow(/key/); expect(() => backup(db, d, 'short')).toThrow(/32/)
    expect(Date.now() - newest(join(d, 'b'))!.getTime()).toBeLessThan(10_000); expect(newest(join(d, 'none'))).toBeNull(); expect(decrypt(encrypt(Buffer.from('a'), KEY), KEY).toString()).toBe('a')
  })
})

describe('Server', () => {
  it('trusts only addresses added by our own proxies', () => {
    expect(clientIp('6.6.6.6, 1.2.3.4', 1)).toBe('1.2.3.4'); expect(clientIp('6.6.6.6, 1.2.3.4, 10.0.0.1', 2)).toBe('1.2.3.4')
    expect(clientIp('1.2.3.4', 0)).toBeNull(); expect(clientIp('1.2.3.4', 2)).toBeNull(); expect(clientIp('<script>', 1)).toBeNull(); expect(clientIp(null, 1)).toBeNull()
  })
  it('serves files from the public folder only', () => {
    const d = temp(); mkdirSync(join(d, 'p/static'), { recursive: true }); writeFileSync(join(d, 'p/static/a.css'), 'x'); writeFileSync(join(d, 'secret.css'), 'x'); writeFileSync(join(d, 'p/static/.env.css'), 'x'); writeFileSync(join(d, 'p/static/a.db'), 'x')
    expect(staticFile(join(d, 'p'), '/static/a.css')?.headers.get('Content-Type')).toContain('text/css')
    for (const x of ['/static/../../secret.css', '/static/%2e%2e/%2e%2e/secret.css', '/static/..%2f..%2fsecret.css', '/static/.env.css', '/static/a.db', '/static/none.css', '/static/%', '/static//a.css', '/static/a.css%00', '/static']) expect(staticFile(join(d, 'p'), x), x).toBeNull()
  })
  it('keeps the second copy of the access log in files', async () => {
    const kv = files(join(temp(), 'k')); expect((await kv.list()).keys).toEqual([]); await kv.put('audit:1', '{"a":1}', { metadata: { seq: 1 } }); await kv.put('other', 'x')
    expect(await kv.get('audit:1', 'json')).toEqual({ a: 1 }); expect(await kv.get('no')).toBeNull(); expect((await kv.list({ prefix: 'audit:' })).keys).toEqual([{ name: 'audit:1', metadata: { seq: 1 } }])
  })
  const base = temp(), data = join(temp(), 'data'); symlinkSync(join(process.cwd(), 'public'), join(base, 'public')); symlinkSync(join(process.cwd(), 'migrations'), join(base, 'migrations'))
  const settings = (port: number): any => ({ DATA_DIR: data, PORT: String(port), HOST: '127.0.0.1', JWT_SECRET: 'j'.repeat(40), DATA_KEY: 'd'.repeat(40), EHR_BOOTSTRAP_TOKEN: 'b'.repeat(40), BACKUP_KEY: KEY, PROXY_HOPS: '1' })
  const stops: (() => Promise<void>)[] = []; afterAll(async () => { for (const s of stops) await s() })
  it('refuses a data folder that the next deployment would delete', () => { expect(() => start({ ...settings(0), DATA_DIR: join(base, 'data') }, base)).toThrow(/outside/) })
  it('runs, limits by address, backs up, and still knows everything after a restart', async () => {
    const port = 39517, u = `http://127.0.0.1:${port}`, post = (p: string, b: unknown, ip = '9.9.9.9') => fetch(u + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, 'CF-Connecting-IP': String(Math.random()) }, body: JSON.stringify(b) })
    const one = start(settings(port), base); await new Promise((r) => setTimeout(r, 200))
    expect((await fetch(u + '/api/health')).status).toBe(200); expect((await fetch(u + '/static/brand/x')).status).toBe(404); expect((await fetch(u + '/static/images/brand/german-select-emblem.png')).headers.get('Content-Type')).toBe('image/png')
    expect((await post('/api/ehr/auth/bootstrap', { token: 'b'.repeat(40), facilityName: 'Test Clinic', country: 'DE', name: 'A', email: 'a@test.example', password: 'correct horse battery' })).status).toBe(201)
    const join1 = async (i: number, ip?: string) => (await post('/api/account/register', { name: 'P', email: `p${i}@test.example`, password: 'correct horse battery' }, ip)).status
    // An invented CF-Connecting-IP does not get around the limit.
    expect(await Promise.all([1, 2, 3, 4, 5].map((i) => join1(i)))).toEqual([201, 201, 201, 201, 201]); expect(await join1(6)).toBe(429); expect(await join1(7, '8.8.8.8')).toBe(201)
    await one.chores(); expect(readdirSync(join(data, 'backups'))).toHaveLength(1); await one.chores(); expect(readdirSync(join(data, 'backups'))).toHaveLength(1)
    await one.stop(); const two = start(settings(port), base); stops.push(two.stop); await new Promise((r) => setTimeout(r, 200))
    expect((await post('/api/account/login', { email: 'p1@test.example', password: 'correct horse battery' })).status).toBe(200); expect(statSync(join(data, 'selectcare.db')).mode & 0o77).toBe(0)
  }, 60_000)
})
