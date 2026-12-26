import { readFileSync } from 'node:fs'
import { Hono } from 'hono'
import { Miniflare } from 'miniflare'
import { ehrRoutes } from '../src/ehr/routes'

export const SECRET = 'test-secret-test-secret-test-secret!'
export const BOOTSTRAP = 'bootstrap-token-for-tests'
export const PASSWORD = 'correct horse battery'

export async function setup(facility: Record<string, unknown> = {}) {
  const mf = new Miniflare({ modules: true, script: 'export default {}', compatibilityDate: '2024-01-01', d1Databases: ['DB'] })
  const DB = (await mf.getD1Database('DB')) as unknown as D1Database
  const sql = ['0002_ehr_core', '0003_ehr_dataset'].map((f) => readFileSync(`migrations/${f}.sql`, 'utf8')).join('\n').replace(/--.*$/gm, '')
  await DB.batch(sql.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean).map((s) => DB.prepare(s)))

  const app = new Hono<any>()
  app.route('/api/ehr', ehrRoutes)
  const env = { DB, JWT_SECRET: SECRET, EHR_BOOTSTRAP_TOKEN: BOOTSTRAP }

  /** One signed-in browser. */
  function client(cookie = '') {
    const call = async (method: string, path: string, body?: unknown) => {
      const r = await app.request('/api/ehr' + path, {
        method, headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), Cookie: cookie }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
      }, env)
      const set = r.headers.get('Set-Cookie')
      if (set) cookie = set.split(';')[0]
      const json: any = await r.json()
      return { status: r.status, json, data: json.data, setCookie: set }
    }
    return {
      get: (p: string) => call('GET', p), post: (p: string, b?: unknown) => call('POST', p, b), put: (p: string, b?: unknown) => call('PUT', p, b),
      cookie: () => cookie,
    }
  }
  const admin = client()
  const boot = await admin.post('/auth/bootstrap', { token: BOOTSTRAP, facilityName: 'Test Clinic', facilityLicense: 'F-1', country: 'AE', name: 'Admin', email: 'admin@test.example', password: PASSWORD, ...facility })
  if (boot.status !== 201) throw new Error(JSON.stringify(boot.json))

  async function member(role: string, name: string) {
    const email = `${name.toLowerCase().replace(/\W/g, '')}@test.example`
    const r = await admin.post('/staff', { name, email, role, licenseNo: 'L-' + name, password: PASSWORD })
    if (r.status !== 201) throw new Error(JSON.stringify(r.json))
    const c = client()
    await c.post('/auth/login', { email, password: PASSWORD })
    return Object.assign(c, { id: r.data.id as string, email })
  }
  return { mf, DB, app, env, client, admin, member }
}

let n = 0
export const person = (more: Record<string, unknown> = {}) => ({ givenName: 'Test' + ++n, familyName: 'Person' + n, birthDate: '1980-05-10', sex: 'female', ...more })
