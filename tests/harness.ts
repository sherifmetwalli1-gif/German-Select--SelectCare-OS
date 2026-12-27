import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import type { FileStore } from '../src/ehr/http'
import app from '../src/index'
import { codeAt, stepNow } from '../src/ehr/totp'

export const SECRET = 'test-secret-test-secret-test-secret!'
export const DATA_KEY = 'test-data-key-test-data-key-test-data-key'
export const BOOTSTRAP = 'bootstrap-token-for-tests'
export const PASSWORD = 'correct horse battery'

async function cloudflare() {
  const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: 'export default {}', compatibilityDate: '2024-01-01', d1Databases: ['DB'], kvNamespaces: ['KV'], r2Buckets: ['FILES'] }))
  const DB = (await mf.getD1Database('DB')) as unknown as D1Database
  const sql = (readdirSync('migrations') as string[]).filter((f) => /^\d{4}_.*\.sql$/.test(f) && f > '0002').sort().map((f) => readFileSync(`migrations/${f}`, 'utf8')).join('\n').replace(/--.*$/gm, '') as string
  await DB.batch(sql.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean).map((s) => DB.prepare(s)))

  const KV = (await mf.getKVNamespace('KV')) as unknown as KVNamespace
  return { mf, DB, KV, FILES: (await mf.getR2Bucket('FILES')) as unknown as FileStore }
}
/** The database used on ordinary servers (docs/HOSTINGER.md): TEST_DB=sqlite npm run test:unit */
async function ownServer() {
  const { openDatabase, migrate } = await import('../src/server/d1'), { files, fileStore } = await import('../src/server/node'), db = openDatabase(':memory:')
  migrate(db, 'migrations', ':memory:')
  return { mf: { dispose: async () => db.close() }, DB: db.d1, KV: files(mkdtempSync(`${tmpdir()}/selectcare-`)), FILES: fileStore(mkdtempSync(`${tmpdir()}/selectcare-`)) }
}

export async function setup(facility: Record<string, unknown> = {}) {
  const { mf, DB, KV, FILES } = process.env.TEST_DB === 'sqlite' ? await ownServer() : await cloudflare()
  // The whole app, so that the tests also pass through its access rules.
  const env: any = { DB, JWT_SECRET: SECRET, DATA_KEY, EHR_BOOTSTRAP_TOKEN: BOOTSTRAP, FILES }

  /** One signed-in browser. */
  function client(cookie = '', base = '/api/ehr') {
    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const r = await app.request(base + path, {
        method, headers: { ...headers, ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), Cookie: cookie }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
      }, env)
      const set = r.headers.get('Set-Cookie')
      if (set) cookie = set.split(';')[0]
      const json: any = await r.json()
      return { status: r.status, json, data: json.data, setCookie: set }
    }
    return {
      get: (p: string, h?: Record<string, string>) => call('GET', p, undefined, h), post: (p: string, b?: unknown, h?: Record<string, string>) => call('POST', p, b, h), put: (p: string, b?: unknown) => call('PUT', p, b),
      cookie: () => cookie,
    }
  }
  /** Turns on two-step login like a person with an authenticator app. */
  async function enrol(c: ReturnType<typeof client>) {
    const { secret } = (await c.post('/auth/mfa/start')).data
    const r = await c.post('/auth/mfa/confirm', { code: await codeAt(secret, stepNow()) })
    if (r.status !== 200) throw new Error(JSON.stringify(r.json))
    return { secret: secret as string, recovery: r.data.recoveryCodes as string[] }
  }
  /** Full sign-in. Uses a recovery code, because an app code works only once in 30 seconds. */
  const signIn = (c: ReturnType<typeof client>, m: { email: string; recovery: string[] }) => c.post('/auth/login', { email: m.email, password: PASSWORD, code: m.recovery.pop() })
  const patient = () => client('', '/api')
  const admin = client()
  const boot = await admin.post('/auth/bootstrap', { token: BOOTSTRAP, facilityName: 'Test Clinic', facilityLicense: 'F-1', country: 'AE', name: 'Admin', email: 'admin@test.example', password: PASSWORD, ...facility })
  if (boot.status !== 201) throw new Error(JSON.stringify(boot.json))

  const adminCodes = await enrol(admin)

  async function member(role: string, name: string) {
    const email = `${name.toLowerCase().replace(/\W/g, '')}@test.example`
    const r = await admin.post('/staff', { name, email, role, licenseNo: 'L-' + name, password: 'first ' + PASSWORD })
    if (r.status !== 201) throw new Error(JSON.stringify(r.json))
    const c = client()
    await c.post('/auth/login', { email, password: 'first ' + PASSWORD })
    await c.post('/auth/password', { current: 'first ' + PASSWORD, next: PASSWORD })
    return Object.assign(c, { id: r.data.id as string, email, ...(await enrol(c)) })
  }
  return { mf, DB, KV, FILES, app, env, client, patient, enrol, signIn, admin: Object.assign(admin, adminCodes), member }
}

let n = 0
export const person = (more: Record<string, unknown> = {}) => ({ givenName: 'Test' + ++n, familyName: 'Person' + n, birthDate: '1980-05-10', sex: 'female', ...more })
