import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sign } from 'hono/jwt'
import { BOOTSTRAP, PASSWORD, SECRET, person, setup } from './harness'

let t: Awaited<ReturnType<typeof setup>>, doc: any, other: any, nurse: any, desk: any, auditor: any
beforeAll(async () => {
  t = await setup()
  ;[doc, other, nurse, desk, auditor] = [await t.member('physician', 'Doc'), await t.member('physician', 'Other'), await t.member('nurse', 'Nurse'), await t.member('reception', 'Desk'), await t.member('auditor', 'Audit')]
})
afterAll(() => t.mf.dispose())
const newPatient = async (more = {}) => (await desk.post('/patients', person(more))).data.id as string

describe('session', () => {
  it('stays closed without configuration', async () => {
    for (const env of [{}, { DB: t.DB }, { DB: t.DB, JWT_SECRET: 'short' }, { DB: t.DB, JWT_SECRET: SECRET }, { DB: t.DB, JWT_SECRET: SECRET, DATA_KEY: SECRET }]) expect((await t.app.request('/api/ehr/patients', {}, env)).status).toBe(503)
  })
  it('refuses missing, forged and unsigned tokens', async () => {
    expect((await t.client().get('/patients')).status).toBe(401)
    const forged = await sign({ sub: doc.id, v: 2, mfa: true, start: 1, aud: 'ehr', exp: 9999999999 }, 'another-secret-another-secret-1234', 'HS256')
    expect((await t.client('ehr_session=' + forged).get('/patients')).status).toBe(401)
    const none = btoa('{"alg":"none"}') + '.' + btoa(JSON.stringify({ sub: doc.id, v: 2, mfa: true, start: 1, aud: 'ehr' })) + '.'
    expect((await t.client('ehr_session=' + none).get('/patients')).status).toBe(401)
    const wrongUse = await sign({ sub: doc.id, v: 2, mfa: true, start: 1, aud: 'patient', exp: 9999999999 }, SECRET, 'HS256')
    expect((await t.client('ehr_session=' + wrongUse).get('/patients')).status).toBe(401)
  })
  it('sets a protected cookie and stores no readable password', async () => {
    const r = await t.signIn(t.client(), doc)
    expect(r.setCookie).toMatch(/HttpOnly/); expect(r.setCookie).toMatch(/Secure/); expect(r.setCookie).toMatch(/SameSite=Strict/)
    expect(JSON.stringify((await t.DB.prepare('SELECT * FROM ehr_staff').all()).results)).not.toContain(PASSWORD)
  })
  it('needs the password, and locks after ten misses', async () => {
    const v = await t.member('nurse', 'Victim')
    const c = t.client()
    expect((await c.post('/auth/login', { email: v.email })).status).toBe(401)
    for (let i = 0; i < 9; i++) await c.post('/auth/login', { email: v.email, password: 'wrong' })
    expect((await c.post('/auth/login', { email: v.email, password: PASSWORD })).status).toBe(401)
  })
  it('logout ends copied cookies too', async () => {
    const c = t.client(); await t.signIn(c, other)
    const copy = t.client(c.cookie()); expect((await copy.get('/auth/me')).status).toBe(200)
    await c.post('/auth/logout'); expect((await copy.get('/auth/me')).status).toBe(401)
    await t.signIn(other, other)
  })
  it('deactivation takes effect at once', async () => {
    const v = await t.member('nurse', 'Leaver')
    await t.admin.post(`/staff/${v.id}/active`, { active: false })
    expect((await v.get('/patients')).status).toBe(401)
  })
  it('setup works only once and only with the token', async () => {
    const b = { facilityName: 'x', country: 'EG', name: 'x', email: 'x@x.example', password: PASSWORD }
    expect((await t.client().post('/auth/bootstrap', { ...b, token: 'nope' })).status).toBe(403)
    expect((await t.client().post('/auth/bootstrap', { ...b, token: BOOTSTRAP })).status).toBe(409)
  })
  it('refuses form posts from other sites', async () => {
    expect((await t.app.request('/api/ehr/auth/logout', { method: 'POST', headers: { Cookie: doc.cookie(), 'Content-Type': 'text/plain' }, body: '{}' }, t.env)).status).toBe(415)
  })
})

describe('roles', () => {
  it('reception sees who the patient is, not the chart', async () => {
    const id = await newPatient()
    await doc.post(`/patients/${id}/problems`, { icd10: 'F32.1', description: 'secret diagnosis' })
    await doc.post(`/patients/${id}/encounters`, { type: 'outpatient', clinicianId: doc.id, reason: 'secret reason' })
    const r = await desk.get('/patients/' + id)
    expect(r.status).toBe(200); expect(JSON.stringify(r.json)).not.toContain('secret'); expect(r.data.problems).toBeUndefined()
    expect((await desk.get(`/patients/${id}/fhir`)).status).toBe(403)
  })
  it.each([['nurse', 'prescriptions', { drugName: 'x' }], ['nurse', 'orders', {}], ['desk', 'notes', {}], ['desk', 'vitals', {}], ['desk', 'break-glass', { reason: 'long enough reason' }], ['admin', 'notes', {}], ['auditor', 'consents', {}]])('%s cannot use %s', async (who, path, body) => {
    const id = await newPatient()
    const c = ({ nurse, desk, admin: t.admin, auditor } as any)[who]
    expect((await c.post(`/patients/${id}/${path}`, body)).status).toBe(403)
  })
  it('only admins manage staff; auditors are read-only', async () => {
    expect((await doc.post('/staff', {})).status).toBe(403); expect((await auditor.get('/patients')).status).toBe(403)
    expect((await auditor.get('/audit')).status).toBe(200); expect((await doc.get('/audit')).status).toBe(403)
  })
  it('another facility cannot see the patient', async () => {
    const id = await newPatient()
    await t.DB.prepare("INSERT INTO ehr_facilities (id,name,country,created_at) VALUES ('f2','Two','EG','x')").run()
    const v = await t.member('physician', 'Stranger')
    await t.DB.prepare("UPDATE ehr_staff SET facility_id = 'f2' WHERE id = ?").bind(v.id).run()
    expect((await v.get('/patients/' + id)).status).toBe(404); expect((await v.get('/patients')).data).toEqual([])
    expect((await v.post(`/patients/${id}/break-glass`, { reason: 'long enough reason' })).status).toBe(404)
  })
})

describe('restricted records', () => {
  it('open only to the care team, or in an emergency with a reason that is logged', async () => {
    const id = await newPatient()
    await doc.post(`/patients/${id}/problems`, { icd10: 'B20', description: 'x' })
    expect((await doc.post(`/patients/${id}/privacy`, { restricted: true, hieOptOut: false })).status).toBe(200)
    expect((await doc.get('/patients/' + id)).status).toBe(200)
    for (const p of ['', '/fhir']) expect((await other.get(`/patients/${id}${p}`)).status).toBe(403)
    // no back door through opening a visit
    expect((await other.post(`/patients/${id}/encounters`, { type: 'outpatient', clinicianId: other.id, reason: 'x' })).status).toBe(403)
    expect((await other.post(`/patients/${id}/break-glass`, { reason: 'short' })).status).toBe(400)
    expect((await other.post(`/patients/${id}/break-glass`, { reason: 'Unconscious in the emergency room' })).status).toBe(201)
    const opened = await other.get('/patients/' + id)
    expect(opened.status).toBe(200); expect(opened.data.breakGlass).toBe(true)
    // emergency access cannot make itself permanent
    expect((await other.post(`/patients/${id}/privacy`, { restricted: false, hieOptOut: false })).status).toBe(403)
    expect((await other.post(`/patients/${id}/care-team`, { staffId: other.id })).status).toBe(403)
    await t.DB.prepare("UPDATE ehr_break_glass SET expires_at = '2000-01-01T00:00:00Z'").run()
    expect((await other.get('/patients/' + id)).status).toBe(403)
    const log = (await auditor.get('/audit')).data
    expect(log.some((r: any) => r.action === 'break_glass' && r.detail.includes('Unconscious'))).toBe(true)
    expect(log.some((r: any) => r.action === 'access_denied')).toBe(true)
    expect(log.some((r: any) => r.action === 'view' && r.break_glass === 1)).toBe(true)
    await doc.post(`/patients/${id}/care-team`, { staffId: other.id })
    expect((await other.get('/patients/' + id)).data.breakGlass).toBe(false)
  })
})

describe('access log', () => {
  it('survives parallel writes, cannot be edited, and shows tampering', async () => {
    const ids = await Promise.all(Array.from({ length: 8 }, () => newPatient()))
    expect(new Set(ids).size).toBe(8)
    expect((await auditor.get('/audit/verify')).data.intact).toBe(true)
    await expect(t.DB.prepare("UPDATE ehr_audit SET detail = 'x' WHERE seq = 3").run()).rejects.toThrow(/append-only/)
    await expect(t.DB.prepare('DELETE FROM ehr_audit WHERE seq = 3').run()).rejects.toThrow(/append-only/)
    await t.DB.prepare('DROP TRIGGER ehr_audit_no_update').run()
    await t.DB.prepare("UPDATE ehr_audit SET detail = 'x' WHERE seq = 3").run()
    expect((await auditor.get('/audit/verify')).data).toMatchObject({ intact: false, brokenAt: 3 })
  })
})
