import { mkdtempSync, readFileSync, readdirSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { recoverAdmin } from '../src/ehr/recover'
import { openData, start } from '../src/server/node'
import { BOOTSTRAP, DATA_KEY, PASSWORD, SECRET, person, setup } from './harness'

let t: Awaited<ReturnType<typeof setup>>, dr: any, other: any, desk: any, nurse: any
beforeAll(async () => {
  t = await setup({ country: 'DE' })
  ;[dr, other, desk, nurse] = [await t.member('physician', 'Dr One'), await t.member('physician', 'Dr Two'), await t.member('reception', 'Desk'), await t.member('nurse', 'Nurse')]
}, 60_000)
afterAll(() => t.mf.dispose())

const pdf = (more = '') => new TextEncoder().encode('%PDF-1.4 ' + more)
const send = async (who: any, path: string, about: object = {}, body = pdf()) => {
  const r = await t.app.request(path, { method: 'POST', headers: { Cookie: who.cookie(), 'Content-Type': 'application/pdf', 'X-File': encodeURIComponent(JSON.stringify({ category: 'report', title: 'Befund Müller', fileName: 'b.pdf', ...about })) }, body: body as any }, t.env)
  return { status: r.status, json: await r.json() as any }
}
const open = (who: any, path: string) => t.app.request(path, { headers: { Cookie: who.cookie() } }, t.env)
const log = async (where: string, ...args: unknown[]) => (await t.DB.prepare(`SELECT * FROM ehr_audit WHERE ${where} ORDER BY seq`).bind(...args).all<any>()).results
let n = 0
async function account() {
  const c = t.patient(), email = `patient${++n}@test.example`
  expect((await c.post('/account/register', { name: 'Pat Ient', email, password: PASSWORD })).status).toBe(201)
  return Object.assign(c, { email })
}
/** A record and an account that belong together. */
async function connected(who: any = dr) {
  const x = person(), id = (await who.post('/patients', x)).data.id as string, c = await account()
  const { code } = (await who.post(`/patients/${id}/portal/code`, { identityChecked: true })).data
  const r = await c.post('/account/connect', { code, birthDate: x.birthDate })
  expect(r.status, JSON.stringify(r.json)).toBe(201)
  return { id, c, code: code as string }
}

describe('staff passwords', () => {
  it('a password somebody else knows opens nothing until it is changed', async () => {
    await t.admin.post('/staff', { name: 'Fresh', email: 'fresh@test.example', role: 'nurse', password: 'the first password' })
    const c = t.client(); await c.post('/auth/login', { email: 'fresh@test.example', password: 'the first password' })
    expect((await c.get('/auth/me')).data.mustChangePassword).toBe(true)
    for (const p of ['/patients', '/staff', '/worklist']) expect((await c.get(p)).json.error).toBe('password_change_needed')
    expect((await c.post('/auth/mfa/start')).json.error).toBe('password_change_needed')
    expect((await c.post('/auth/password', { current: 'the first password', next: 'the first password' })).status).toBe(400)
    expect((await c.post('/auth/password', { current: 'the first password', next: PASSWORD })).status).toBe(200)
    expect((await c.get('/auth/me')).data.mustChangePassword).toBe(false); expect((await c.get('/patients')).json.error).toBe('mfa_setup_needed')
  })
  it('an admin resets it: sessions end, the lock is lifted, two-step login stays', async () => {
    const m: any = await t.member('nurse', 'Forgetful'), guess = t.client()
    for (let i = 0; i < 10; i++) await guess.post('/auth/login', { email: m.email, password: 'wrong wrong wrong' })
    const r = await t.admin.post(`/staff/${m.id}/reset-password`)
    expect(r.data.password).toMatch(/^[A-Z2-9-]{23}$/); expect((await m.get('/patients')).status).toBe(401)
    const c = t.client()
    expect((await c.post('/auth/login', { email: m.email, password: PASSWORD })).status).toBe(401)
    expect((await c.post('/auth/login', { email: m.email, password: r.data.password })).json.error).toBe('code_needed')
    expect((await c.post('/auth/login', { email: m.email, password: r.data.password, code: m.recovery.pop() })).status).toBe(200)
    expect((await c.get('/patients')).json.error).toBe('password_change_needed')
    expect((await c.post('/auth/password', { current: r.data.password, next: 'my own new password' })).status).toBe(200); expect((await c.get('/patients')).status).toBe(200)
    const entries = await log("action = 'password_reset' AND resource_id = ?", m.id); expect(entries).toHaveLength(1); expect(JSON.stringify(entries)).not.toContain(r.data.password)
  })
  it('only for admins, never for oneself, and only for own staff', async () => {
    expect((await dr.post(`/staff/${nurse.id}/reset-password`)).status).toBe(403); expect((await t.admin.post('/staff/unknown/reset-password')).status).toBe(404)
    const me = (await t.admin.get('/auth/me')).data.id; expect((await t.admin.post(`/staff/${me}/reset-password`)).status).toBe(400)
  })
  it('the last admin gets back in on the server, and it is logged', async () => {
    await expect(recoverAdmin(t.DB, dr.email)).rejects.toThrow(/no administrator/)
    const s = await setup({ country: 'DE' }), password = await recoverAdmin(s.DB, 'ADMIN@test.example'), c = s.client()
    expect((await s.admin.get('/patients')).status).toBe(401); expect((await c.post('/auth/login', { email: 'admin@test.example', password })).status).toBe(200)
    expect((await c.post('/auth/password', { current: password, next: 'another good password' })).status).toBe(200); await s.enrol(c)
    expect((await c.get('/audit/verify')).data.intact).toBe(true); expect((await c.get('/audit')).data.some((x: any) => x.action === 'password_reset')).toBe(true)
    await s.mf.dispose()
  })
})

describe('import of patients', () => {
  const row = (more = {}): any => person({ previousNo: 'ALT-' + ++n, language: 'de', ...more })
  it('checks first without writing, then creates, and a second run creates nobody twice', async () => {
    const rows = [row(), row(), row()], count = async () => (await t.DB.prepare('SELECT COUNT(*) AS n FROM ehr_patients').first<any>()).n, before = await count()
    expect((await t.admin.post('/patients/import', { rows })).data.map((r: any) => r.state)).toEqual(['ready', 'ready', 'ready']); expect(await count()).toBe(before)
    const r = (await t.admin.post('/patients/import', { rows, apply: true })).data
    expect(r.map((x: any) => x.state)).toEqual(['created', 'created', 'created']); expect(await count()).toBe(before + 3)
    expect((await t.admin.post('/patients/import', { rows, apply: true })).data.map((x: any) => x.state)).toEqual(['known', 'known', 'known']); expect(await count()).toBe(before + 3)
    expect((await dr.get('/patients?q=' + rows[0].previousNo)).data).toMatchObject([{ mrn: r[0].mrn }])
    expect(await log("action = 'create' AND resource = 'patient' AND detail = 'import'")).toHaveLength(3)
  })
  it('one bad row stops nobody else, and similar people need a decision', async () => {
    const twin = row(), rows = [row({ birthDate: '1980-02-31' }), row({ email: 'nonsense' }), twin, { ...twin, previousNo: 'ALT-twin' }, row({ identifiers: [{ type: 'nhs_number', value: '123' }] }), null, row()]
    const r = (await t.admin.post('/patients/import', { rows, apply: true })).data
    expect(r.map((x: any) => x.state)).toEqual(['failed', 'failed', 'created', 'similar', 'failed', 'failed', 'created']); expect(r[3].similar).toMatchObject([{ mrn: r[2].mrn }])
    expect((await t.admin.post('/patients/import', { rows: [{ ...rows[3], confirmNotDuplicate: true }], apply: true })).data[0].state).toBe('created')
  })
  it('is for admins, in small portions', async () => {
    expect((await desk.post('/patients/import', { rows: [row()] })).status).toBe(403)
    for (const rows of [[], Array(26).fill(row()), 'x', undefined]) expect((await t.admin.post('/patients/import', { rows })).status).toBe(400)
  })
  it('an earlier file number belongs to one patient only', async () => {
    const a = row(), id = (await desk.post('/patients', a)).data.id, b = row(), idB = (await desk.post('/patients', b)).data.id
    expect((await desk.post('/patients', row({ previousNo: a.previousNo }))).json).toMatchObject({ error: 'duplicate_identifier', patientId: id })
    expect((await desk.put('/patients/' + idB, { ...b, previousNo: a.previousNo })).status).toBe(409); expect((await desk.put('/patients/' + idB, { ...b })).status).toBe(200)
  })
})

describe('reading a patient list', () => {
  const csv = new Function(readFileSync('src/ehr/admin-client.js', 'utf8') + '; return PATIENT_CSV')(), bytes = (s: string) => new TextEncoder().encode(s)
  const people = (s: string | Uint8Array) => { const [titles, ...rows] = csv.parse(csv.decode(typeof s === 'string' ? bytes(s) : s)), map = csv.guess(titles); return rows.map((r: string[]) => csv.patient(r, map, 'de')) }
  it('understands German and English lists', () => {
    expect(people('\uFEFFPatienten-Nr.;Vorname;Nachname;Geb.-Datum;Geschlecht;Straße;PLZ;Ort;Staatsangehörigkeit;Sprache;KVNR\r\n17;Jörg;"Müller; Lang";1.2.1980;m;Weg 1;01067;Dresden;Deutschland;Arabisch;A123456780\r\n;;;;;\r\n')).toEqual([expect.objectContaining({
      previousNo: '17', givenName: 'Jörg', familyName: 'Müller; Lang', birthDate: '1980-02-01', sex: 'male', address: 'Weg 1, 01067 Dresden', nationality: 'DE', language: 'ar', identifiers: [{ type: 'de_insurance_no', value: 'A123456780' }],
    })])
    expect(people('First name,Last name,DOB,Gender,NHS number,Nationality\nAnn,"O""Neil",31/12/1999,Female,943 476 5919,British\n')).toEqual([expect.objectContaining({ givenName: 'Ann', familyName: 'O"Neil', birthDate: '1999-12-31', sex: 'female', nationality: 'British', language: 'de', identifiers: [{ type: 'nhs_number', value: '943 476 5919' }] })])
  })
  it('reads older encodings, tabs and line breaks in cells, and never guesses a wrong date', () => {
    expect(people(new Uint8Array([...bytes('Vorname;Name;Geburtsdatum\nJ'), 0xf6, ...bytes('rg;M;1980-01-02 00:00:00')]))[0]).toMatchObject({ givenName: 'Jörg', familyName: 'M', birthDate: '1980-01-02' })
    expect(people('Vorname\tNachname\tAdresse\tGeburtsdatum\nA\tB\t"Weg 1\n12345 Ort"\t01.02.80')[0]).toMatchObject({ address: 'Weg 1\n12345 Ort', birthDate: '01.02.80' })
  })
})

describe('documents for the patient', () => {
  it('nothing is visible until it is shared, and no longer after it is taken back', async () => {
    const { id, c } = await connected(), file = (await send(dr, `/api/ehr/patients/${id}/files`)).json.data.id, at = `/api/account/records/${id}/files/${file}/content`
    const docs = async () => (await c.get('/account/records')).data.records[0].documents
    expect(await docs()).toEqual([]); expect((await open(c, at)).status).toBe(404)
    expect((await dr.post(`/files/${file}/share`)).data).toEqual({ connected: true }); expect((await dr.post(`/files/${file}/share`)).status).toBe(409)
    expect(await docs()).toMatchObject([{ id: file, title: 'Befund Müller', isNew: true, sent: false }])
    const r = await open(c, at); expect(r.status).toBe(200); expect(new Uint8Array(await r.arrayBuffer())).toEqual(pdf()); expect(r.headers.get('Cache-Control')).toBe('no-store')
    expect((await docs())[0].isNew).toBe(false); expect((await dr.get(`/patients/${id}/files`)).data.files[0].openedAt).toBeTruthy()
    expect(await log("staff_role = 'patient' AND resource_id = ? AND action = 'view'", file)).toHaveLength(1)
    await dr.post(`/files/${file}/unshare`); expect(await docs()).toEqual([]); expect((await open(c, at)).status).toBe(404)
    await dr.post(`/files/${file}/share`); await dr.post(`/files/${file}/withdraw`, { reason: 'wrong patient' }); expect((await open(c, at)).status).toBe(404); expect((await dr.post(`/files/${file}/share`)).status).toBe(410)
  })
  it('letters too, and only of the connected record', async () => {
    const a = await connected(), b = await connected()
    const letter = (await dr.post(`/patients/${a.id}/letters`, { recipient: 'Dr. House', subject: 'Brief', body: 'Text' })).data.id
    expect((await a.c.get(`/account/records/${a.id}/letters/${letter}`)).status).toBe(404); await dr.post(`/letters/${letter}/share`)
    expect((await a.c.get(`/account/records/${a.id}/letters/${letter}`)).data).toMatchObject({ subject: 'Brief', body: 'Text', author: 'Dr One' })
    for (const [who, record] of [[b.c, a.id], [b.c, b.id], [t.patient(), a.id]] as const) expect((await who.get(`/account/records/${record}/letters/${letter}`)).status).toBeGreaterThanOrEqual(401)
    expect((await send(b.c, `/api/account/records/${a.id}/files`)).status).toBe(404); expect((await a.c.get('/account/export')).json.documents[0].documents).toMatchObject([{ title: 'Brief' }])
  })
  it('patients send files, staff see that they are new and mark them as checked', async () => {
    const { id, c } = await connected(), r = await send(c, `/api/account/records/${id}/files`, { title: 'Mein Befund' }); expect(r.status, JSON.stringify(r.json)).toBe(201)
    expect((await c.get('/account/records')).data.records[0].documents).toMatchObject([{ title: 'Mein Befund', sent: true }])
    expect((await dr.get('/worklist')).data.patientFiles.find((x: any) => x.patient_id === id)).toMatchObject({ n: 1 })
    expect((await dr.get(`/patients/${id}/files`)).data.files[0]).toMatchObject({ fromPatient: true, seenAt: null, by: null })
    expect((await desk.post(`/files/${r.json.data.id}/seen`)).status).toBe(403); expect((await nurse.post(`/files/${r.json.data.id}/seen`)).status).toBe(200); expect((await nurse.post(`/files/${r.json.data.id}/seen`)).status).toBe(409)
    expect((await dr.get('/worklist')).data.patientFiles.some((x: any) => x.patient_id === id)).toBe(false)
    expect((await send(c, `/api/account/records/${id}/files`, {}, new TextEncoder().encode('<html>') as any)).status).toBe(400)
    await t.DB.prepare('UPDATE ehr_files SET uploaded_at = ? WHERE id = ?').bind(new Date().toISOString(), r.json.data.id).run()
    for (let i = 0; i < 29; i++) expect((await send(c, `/api/account/records/${id}/files`)).status).toBe(201)
    expect((await send(c, `/api/account/records/${id}/files`)).status).toBe(429)
  })
  it('the code works once, with the right birth date, for a limited time and few guesses', async () => {
    const x = person(), id = (await desk.post('/patients', x)).data.id, c = await account(), make = async () => (await desk.post(`/patients/${id}/portal/code`, { identityChecked: true })).data.code
    expect((await desk.post(`/patients/${id}/portal/code`, {})).status).toBe(400)
    const old = await make(), code = await make(), go = (k: string, birthDate = x.birthDate, who: any = c) => who.post('/account/connect', { code: k, birthDate })
    expect((await go(old)).status).toBe(400); expect((await t.patient().post('/account/connect', { code, birthDate: x.birthDate })).status).toBe(401)
    expect((await desk.get(`/patients/${id}/portal`)).data.codeUntil).toBeTruthy()
    for (let i = 0; i < 5; i++) expect((await go(code, '1999-01-01')).status).toBe(400)
    expect((await desk.get(`/patients/${id}/portal`)).data.codeUntil).toBeNull()
    expect((await go(code)).status).toBe(400)
    const late = await make(); await t.DB.prepare('UPDATE portal_codes SET expires_at = ? WHERE patient_id = ?').bind('2020-01-01T00:00:00.000Z', id).run(); expect((await go(late)).status).toBe(400)
    const good = await make(), second = await account(), both = await Promise.all([go(good.toLowerCase().replace('-', ' ')), go(good, x.birthDate, second)])
    expect(both.map((r) => r.status).sort()).toEqual([201, 400]); expect((await desk.post(`/patients/${id}/portal/code`, { identityChecked: true })).status).toBe(409)
    expect(JSON.stringify((await t.DB.prepare('SELECT * FROM portal_codes').all()).results)).not.toContain(good)
  })
  it('staff see when the account has another email than the record', async () => {
    const { id, c } = await connected(), about = async () => (await desk.get(`/patients/${id}/portal`)).data.account.sameEmail, x = person()
    expect(await about()).toBeNull()
    expect((await desk.put('/patients/' + id, { ...x, email: 'somebody@else.example' })).status).toBe(200); expect(await about()).toBe(false)
    expect((await desk.put('/patients/' + id, { ...x, email: c.email.toUpperCase() })).status).toBe(200); expect(await about()).toBe(true)
  })
  it('access ends at once from either side and when the account is deleted', async () => {
    const a = await connected(), b = await connected(), d = await connected()
    expect((await dr.get(`/patients/${a.id}/portal`)).data.account).toMatchObject({ email: a.c.email })
    expect((await desk.post(`/patients/${a.id}/portal/disconnect`)).status).toBe(200); expect((await b.c.post(`/account/records/${b.id}/disconnect`)).status).toBe(200)
    for (const x of [a, b]) expect((await x.c.get('/account/records')).data.records).toEqual([])
    await send(d.c, `/api/account/records/${d.id}/files`); expect((await d.c.post('/account/delete', { password: PASSWORD })).status).toBe(200)
    expect((await dr.get(`/patients/${d.id}/portal`)).data.account).toBeNull(); expect((await dr.get(`/patients/${d.id}/files`)).data.files).toHaveLength(1)
  })
  it('restricted records are shared by their care team only, and not named to others', async () => {
    const { id, c } = await connected(), file = (await send(dr, `/api/ehr/patients/${id}/files`)).json.data.id; await dr.post(`/patients/${id}/privacy`, { restricted: true, hieOptOut: false })
    await send(c, `/api/account/records/${id}/files`)
    expect((await other.post(`/files/${file}/share`)).status).toBe(403); expect((await desk.post(`/files/${file}/share`)).status).toBe(403)
    expect((await other.get('/worklist')).data.patientFiles.some((x: any) => x.patient_id === id)).toBe(false); expect((await dr.get('/worklist')).data.patientFiles.some((x: any) => x.patient_id === id)).toBe(true)
  })
  it('one email an hour says that there is something, and nothing else', async () => {
    const { id, c } = await connected(), files = [(await send(dr, `/api/ehr/patients/${id}/files`)).json.data.id, (await send(dr, `/api/ehr/patients/${id}/files`)).json.data.id]
    const sent: any[] = [], fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_, o: any) => { sent.push(JSON.parse(o.body)); return new Response('{}') })
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() }) // the hour must not change in between
    Object.assign(t.env, { MAIL_URL: 'https://mail.example/send', MAIL_KEY: 'k', MAIL_FROM: 'a@test.example', SITE_URL: 'https://app.test.example' })
    try { for (const f of files) await dr.post(`/files/${f}/share`) } finally { vi.useRealTimers(); fetch.mockRestore(); for (const k of ['MAIL_URL', 'MAIL_KEY', 'MAIL_FROM', 'SITE_URL']) delete t.env[k] }
    expect(sent).toHaveLength(1); expect(sent[0].to).toEqual([c.email]); expect(sent[0].text).toContain('https://app.test.example/account?lang=de#documents'); expect(JSON.stringify(sent[0])).not.toMatch(/Müller|Befund|Dr One/)
  })
})

describe('status', () => {
  it('tells admins about the system, without patient data', async () => {
    expect((await dr.get('/status')).status).toBe(403)
    const s = (await t.admin.get('/status')).data; expect(s).toMatchObject({ files: true, logIntact: true, demo: false, setupTokenLeft: true, server: null, mail: { ready: false } }); expect(s.counts.patients).toBeGreaterThan(3); expect(JSON.stringify(s)).not.toMatch(/Person\d|Müller/)
  })
  it('knows the last backup and free space on an own server, and the rescue command finds the database', async () => {
    const base = mkdtempSync(join(tmpdir(), 'selectcare-')), data = join(mkdtempSync(join(tmpdir(), 'selectcare-')), 'data'); for (const x of ['public', 'migrations']) symlinkSync(join(process.cwd(), x), join(base, x))
    vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {})
    const settings: any = { DATA_DIR: data, PORT: '0', HOST: '127.0.0.1', JWT_SECRET: SECRET, DATA_KEY, EHR_BOOTSTRAP_TOKEN: BOOTSTRAP, BACKUP_KEY: 'k'.repeat(40) }
    expect(() => openData(settings)).toThrow(/no database/)
    const s = start(settings, base); expect(s.env.SERVER()).toMatchObject({ backups: true, lastBackup: null }); await s.chores()
    expect(Date.now() - Date.parse(s.env.SERVER().lastBackup)).toBeLessThan(60_000); expect(s.env.SERVER().freeGb).toBeGreaterThan(0)
    const db = openData(settings); await expect(recoverAdmin(db.d1, 'x@test.example')).rejects.toThrow(/no administrator/); db.close(); await s.stop()
  })
})

it('the database update keeps every file that is already stored', () => {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite'), db = new DatabaseSync(':memory:'), all = readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort()
  const run = (f: string) => db.exec('BEGIN;' + readFileSync('migrations/' + f, 'utf8') + ';COMMIT'), at = all.findIndex((f) => f.startsWith('0011'))
  db.exec('PRAGMA foreign_keys = OFF'); all.slice(0, at).forEach(run)
  // One row with a different value in every column, within the allowed lists.
  const columns = db.prepare('PRAGMA table_info(ehr_files)').all().map((x: any) => x.name) as string[], fixed: Record<string, unknown> = { category: 'report', mime: 'application/pdf', size: 7, document_date: '2026-01-02' }
  const row = Object.fromEntries(columns.map((c: string) => [c, fixed[c] ?? 'value of ' + c]))
  db.prepare(`INSERT INTO ehr_files (${columns}) VALUES (${columns.map((_: string) => '?')})`).run(...Object.values(row) as any[])
  all.slice(at).forEach(run)
  expect({ ...db.prepare('SELECT * FROM ehr_files').get() }).toMatchObject({ ...row, from_account: null, seen_at: null })
})
