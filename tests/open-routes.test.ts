import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import app from '../src/index'
import { kindOf } from '../src/platform/access'
import { setup } from './harness'

vi.spyOn(console, 'log').mockImplementation(() => {})
let t: Awaited<ReturnType<typeof setup>>
beforeAll(async () => { t = await setup() })
afterAll(() => t.mf.dispose())

const routes = app.routes.filter((r) => r.method !== 'ALL' && !r.path.includes('*'))
const api = [...new Map(routes.filter((r) => r.path.startsWith('/api')).map((r) => [r.method + r.path, r])).values()]
const pages = [...new Set(routes.filter((r) => r.method === 'GET' && !r.path.startsWith('/api')).map((r) => r.path))]
const fill = (p: string) => p.replace(/:\w+(\{[^}]*\})?/g, 'some-id')
const call = (method: string, path: string, body = '{}', more = {}) => app.request(path, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : body }, { ...t.env, ...more })
const DEMO = { DEMO: 'on' }

describe('page scripts', () => {
  // The files are joined into one script: a missing separator or a syntax error stops the whole page.
  it.each(['/ehr', '/booking', '/video', '/account', '/medisense'])('%s parses, and the files stay separate', async (path) => {
    const html = await (await app.request(path, {}, t.env)).text(), script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(html)![1]
    expect(() => new Function(script)).not.toThrow()
    expect(script.match(/[\])}]\s*\n(?:\s*\/\/.*\n|\s*\/\*[\s\S]*?\*\/\s*)*\(\(\) => \{/)).toBeNull()
  })
})

describe('without login', () => {
  it('finds the routes it is meant to check', () => { expect(api.length).toBeGreaterThan(200); expect(pages.length).toBeGreaterThan(40) })

  it('guarded routes give nothing away', async () => {
    const open: string[] = []
    for (const r of api.filter((r) => kindOf(r.method, fill(r.path)) === 'guarded')) if ((await call(r.method, fill(r.path))).status < 400) open.push(`${r.method} ${r.path}`)
    expect(open).toEqual(['GET /api/bookings/options', 'GET /api/video/status'])
  })
  it('unlisted routes are closed, unknown ones do not exist', async () => {
    const unlisted = api.filter((r) => !kindOf(r.method, fill(r.path)))
    for (const r of unlisted) expect((await call(r.method, fill(r.path))).status, r.method + r.path).toBe(403)
    expect(unlisted.map((r) => r.path)).toContain('/api/payments/webhook')
    expect((await call('GET', '/api/nothing-here')).status).toBe(404)
    for (const p of ['/api/bookings', '/api/health/data', '/api/instant-connect/doctor/dr-metwalli/history', '/api/patients']) expect((await call('GET', p)).status, p).toBe(404)
  })
  it('sample data is off, only shown with DEMO=on, marked then, and cannot be written', async () => {
    for (const r of api.filter((r) => kindOf(r.method, fill(r.path)) === 'sample')) {
      expect(r.method).toBe('GET')
      for (const more of [{}, { DEMO: 'true' }]) expect((await call('GET', fill(r.path), '', more)).status, r.path).toBe(403)
      const x = await call('GET', fill(r.path), '', DEMO)
      expect(((await x.json()) as any).sample, r.path).toBe(true)
    }
    expect((await call('POST', '/api/notifications/medications', '{"userId":"u","name":"Real medicine"}')).status).toBe(403)
  })
  it('odd spellings of a path do not get around the rules', async () => {
    for (const p of ['/api/ehr/patients/', '/api//ehr/patients', '/API/ehr/patients', '/api/%65hr/patients', '/api/notifications/preferences/', '/api/doctors/../ehr/patients']) expect((await call('GET', p)).status, p).toBeGreaterThanOrEqual(400)
  })
  it('other sites may read the catalogue only', async () => {
    const cors = async (p: string) => (await call('GET', p)).headers.get('Access-Control-Allow-Origin')
    expect(await cors('/api/doctors')).toBe('*'); expect(await cors('/api/ehr/auth/me')).toBeNull(); expect(await cors('/api/account/me')).toBeNull(); expect(await cors('/api/vitals/current')).toBeNull()
  })
})

describe('pages', () => {
  const MARK = 'zq7'
  it.each([`a'-${MARK}-'b`, `"><img src=x onerror=${MARK}>`, `</script><script>${MARK}</script>`, `\\'-${MARK}//`, '${' + MARK + '}'])('a prepared link cannot inject %s', async (attack) => {
    const q = ['lang', 'name', 'doctor', 'symptoms', 'package', 'id', 'role', 'tab', 'to', 'category'].map((k) => `${k}=${encodeURIComponent(attack)}`).join('&')
    for (const p of pages) {
      const env = { ...t.env, ...DEMO }
      let r = await app.request(fill(p) + '?' + q, {}, env)
      expect(r.status, p).toBe(302)
      const next = r.headers.get('Location')!
      expect(next.startsWith('/') && !next.startsWith('//'), next).toBe(true)
      r = await app.request(next, {}, env)
      if (r.status < 300) expect((await r.text()).includes(attack), p).toBe(false)
      if (p.includes(':')) expect((await app.request(p.replace(/:\w+/, encodeURIComponent(attack)), {}, t.env)).status, p).toBe(404)
    }
  })
  it('internal planning documents are not served', async () => { for (const p of ['/documentation', '/docs', '/api/docs', '/api/docs/mvp-specification']) expect((await app.request(p, {}, t.env)).status, p).toBeGreaterThan(400) })
  it('an unknown language falls back', async () => { expect((await app.request('/instant-doctor?lang=xx', {}, t.env)).headers.get('Location')).toBe('/instant-doctor?lang=en') })
  it('ordinary parameters pass untouched', async () => { expect((await app.request('/booking?doctor=dr-metwalli&symptoms=knee%20pain,hip', {}, t.env)).status).toBe(200) })
  it.each(['/dashboard', '/patient-dashboard', '/profile', '/doctor-dashboard', '/admin', '/family', '/health-devices', '/dashboard/'])('%s says that it shows examples', async (p) => {
    const r = await app.request(p, {}, { ...t.env, ...DEMO })
    if (r.status === 200) expect((await r.text()).match(/data-sample/g)?.length).toBe(1)
    else expect(r.status).toBe(404)
  })
  it('without DEMO=on every example screen leads to a real page', async () => {
    for (const p of ['/dashboard?tab=x&lang=de', '/patient-dashboard?lang=de', '/profile?lang=de', '/admin/dashboard?lang=de', '/family/?lang=de', '/premium?lang=de']) {
      const r = await app.request(p, {}, t.env), to = r.headers.get('Location')!
      expect(r.status, p).toBe(302); expect(to, p).toMatch(/^\/(account|ehr)?\?lang=de$/)
      expect((await app.request(to, {}, t.env)).status, p).toBe(200)
    }
  })
  it.each(['/', '/telemedicine', '/health-analytics', '/impressum', '/datenschutz', '/booking', '/video', '/instant-doctor', '/account', '/ehr', '/doctors'])('%s is real and carries no such note', async (p) => { expect(await (await app.request(p, {}, t.env)).text()).not.toContain('data-sample') })
})
