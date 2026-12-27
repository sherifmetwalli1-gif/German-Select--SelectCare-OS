import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { person, setup } from './harness'
import { MAX_FILE } from '../src/ehr/files'
import { addMonths } from '../src/ehr/followups'
import { normaliseIdentifier } from '../src/ehr/rules'
import { fileStore } from '../src/server/node'
import { localAt } from '../src/platform/schedule'

let t: Awaited<ReturnType<typeof setup>>, dr: any, other: any, nurse: any, desk: any, auditor: any, p: string, closed: string
const pdf = (more = '') => new TextEncoder().encode('%PDF-1.4 SECRET-CONTENT ' + more)
const day = (n: number) => { const d = new Date(localAt('DE').slice(0, 10) + 'T00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
async function send(who: any, patient: string, about: unknown = {}, body: Uint8Array = pdf(), type = 'application/pdf', raw?: string) {
  const r = await t.app.request(`/api/ehr/patients/${patient}/files`, { method: 'POST', headers: { Cookie: who.cookie(), 'Content-Type': type, 'X-File': raw ?? encodeURIComponent(JSON.stringify({ category: 'report', title: 'Arztbrief Dr. Müller', fileName: 'Brief Müller.pdf', ...(about as object) })) }, body: body as any }, t.env)
  return { status: r.status, json: await r.json() as any }
}
const open = (who: any, id: string, q = '') => t.app.request(`/api/ehr/files/${id}/content${q}`, { headers: { Cookie: who.cookie() } }, t.env)

beforeAll(async () => {
  t = await setup({ country: 'DE' })
  ;[dr, other, nurse, desk, auditor] = [await t.member('physician', 'Dr One'), await t.member('physician', 'Dr Two'), await t.member('nurse', 'Nurse'), await t.member('reception', 'Desk'), await t.member('auditor', 'Auditor')]
  p = (await desk.post('/patients', person())).data.id
  closed = (await dr.post('/patients', person())).data.id
  expect((await dr.post(`/patients/${closed}/privacy`, { restricted: true, hieOptOut: false })).status).toBe(200)
}, 60_000)
afterAll(() => t.mf.dispose())

describe('files in the record', () => {
  it('come back exactly as they went in, and only encrypted ones are stored', async () => {
    const { json, status } = await send(dr, p, { documentDate: '2026-01-31' })
    expect(status, JSON.stringify(json)).toBe(201)
    const r = await open(nurse, json.data.id)
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(pdf())
    expect(r.headers.get('Content-Type')).toBe('application/pdf'); expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff'); expect(r.headers.get('Cache-Control')).toBe('no-store')
    expect(r.headers.get('Content-Disposition')).toBe("inline; filename=\"document.pdf\"; filename*=UTF-8''Brief%20M%C3%BCller.pdf")
    expect(r.headers.get('X-Frame-Options')).toBe('SAMEORIGIN'); expect(r.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'self'")
    expect((await open(nurse, json.data.id, '?download=1')).headers.get('Content-Disposition')).toMatch(/^attachment/)
    const stored = new TextDecoder('latin1').decode(await (await t.FILES.get(json.data.id))!.arrayBuffer())
    expect(stored).not.toContain('SECRET'); expect(stored).not.toContain('%PDF')
    const row: any = await t.DB.prepare('SELECT * FROM ehr_files WHERE id = ?').bind(json.data.id).first()
    expect(JSON.stringify(row)).not.toMatch(/Müller|Arztbrief/)
    const list = (await dr.get(`/patients/${p}/files`)).data
    expect(list).toMatchObject({ ready: true, photoConsent: false }); expect(list.files[0]).toMatchObject({ title: 'Arztbrief Dr. Müller', fileName: 'Brief Müller.pdf', size: pdf().length, documentDate: '2026-01-31' })
  })
  it('every view and download is in the access log', async () => {
    const id = (await send(dr, p)).json.data.id
    await open(dr, id); await open(dr, id, '?download=1')
    const { results } = await t.DB.prepare("SELECT action FROM ehr_audit WHERE resource = 'file' AND resource_id = ? ORDER BY seq").bind(id).all<any>()
    expect(results.map((x) => x.action)).toEqual(['create', 'view', 'export'])
  })
  it('a copy put in place of another file does not open', async () => {
    const [a, b] = [(await send(dr, p)).json.data.id, (await send(dr, p, {}, pdf('two'))).json.data.id]
    await t.FILES.put(a, new Uint8Array(await (await t.FILES.get(b))!.arrayBuffer()))
    expect((await open(dr, a)).status).toBe(500)
  })
  it('the reception adds but does not read; others do neither', async () => {
    const r = await send(desk, p, { category: 'identity', title: 'Ausweis' })
    expect(r.status).toBe(201)
    expect((await desk.get(`/patients/${p}/files`)).status).toBe(403); expect((await open(desk, r.json.data.id)).status).toBe(403)
    expect((await desk.post(`/files/${r.json.data.id}/withdraw`, { reason: 'x' })).status).toBe(403)
    expect((await send(auditor, p)).status).toBe(403); expect((await open(auditor, r.json.data.id)).status).toBe(403)
    expect((await t.app.request(`/api/ehr/files/${r.json.data.id}/content`, {}, t.env)).status).toBe(401)
  })
  it('restricted records stay closed for others', async () => {
    const id = (await send(dr, closed)).json.data.id
    expect((await open(dr, id)).status).toBe(200); expect((await open(other, id)).status).toBe(403)
    expect((await other.get(`/patients/${closed}/files`)).status).toBe(403); expect((await send(other, closed)).status).toBe(403)
  })
  it('refuses wrong types, disguised, empty and too large files, and missing descriptions', async () => {
    const n = async () => (await t.DB.prepare('SELECT COUNT(*) AS n FROM ehr_files').first<any>()).n, before = await n()
    expect((await send(dr, p, {}, pdf(), 'text/html')).status).toBe(415)
    expect((await send(dr, p, {}, pdf(), 'image/svg+xml')).status).toBe(415)
    expect((await send(dr, p, {}, new TextEncoder().encode('<script>alert(1)</script>'))).status).toBe(400)
    expect((await send(dr, p, {}, pdf(), 'image/png')).status).toBe(400)
    expect((await send(dr, p, {}, new Uint8Array())).status).toBe(400)
    const big = new Uint8Array(MAX_FILE + 1); big.set(pdf())
    expect((await send(dr, p, {}, big)).status).toBe(413)
    expect((await send(dr, p, {}, pdf(), 'application/pdf', '%%%')).status).toBe(400); expect((await send(dr, p, {}, pdf(), 'application/pdf', 'null')).status).toBe(400)
    expect((await send(dr, p, { title: '' })).status).toBe(400); expect((await send(dr, p, { category: 'x' })).status).toBe(400); expect((await send(dr, p, { documentDate: '2999-01-01' })).status).toBe(400)
    expect(await n()).toBe(before)
  })
  it('a withdrawn file no longer opens, but it is kept', async () => {
    const id = (await send(dr, p, { title: 'wrong patient' })).json.data.id
    expect((await dr.post(`/files/${id}/withdraw`, {})).status).toBe(400)
    expect((await dr.post(`/files/${id}/withdraw`, { reason: 'Wrong patient' })).status).toBe(200); expect((await dr.post(`/files/${id}/withdraw`, { reason: 'again' })).status).toBe(409)
    expect((await open(dr, id)).status).toBe(410); expect((await dr.get(`/patients/${p}/files`)).data.files.some((f: any) => f.id === id)).toBe(false)
    expect(await t.FILES.get(id)).not.toBeNull()
  })
  it('says so when no storage is set up, and leaves no content behind when the entry fails', async () => {
    const { FILES } = t.env
    delete t.env.FILES
    expect((await send(dr, p)).status).toBe(503); expect((await dr.get(`/patients/${p}/files`)).data.ready).toBe(false)
    const kept = new Set<string>()
    t.env.FILES = { put: async (k: string) => kept.add(k), get: async () => null, delete: async (k: string) => { kept.delete(k) } }
    await t.DB.prepare('ALTER TABLE ehr_files RENAME TO ehr_files_away').run()
    expect((await send(dr, p)).status).toBe(500); expect(kept.size).toBe(0)
    await t.DB.prepare('ALTER TABLE ehr_files_away RENAME TO ehr_files').run()
    t.env.FILES = FILES
  })
  it('own server: second copy, private files, no way out of the folder', async () => {
    const [a, b] = [mkdtempSync(join(tmpdir(), 'f-')), mkdtempSync(join(tmpdir(), 'f-'))], s = fileStore(a, b), id = crypto.randomUUID()
    await s.put(id, new Uint8Array([1, 2, 3]))
    for (const root of [a, b]) { const f = join(root, id.slice(0, 2), id + '.bin'); expect([...readFileSync(f)]).toEqual([1, 2, 3]); expect(statSync(f).mode & 0o077).toBe(0); expect(readdirSync(join(root, id.slice(0, 2)))).toHaveLength(1) }
    await fileStore(a).delete(id)
    expect([...new Uint8Array(await (await s.get(id))!.arrayBuffer())]).toEqual([1, 2, 3])
    writeFileSync(join(a, 'x.bin'), 'x')
    await expect(s.get('../x')).rejects.toThrow(); expect(await s.get(crypto.randomUUID())).toBeNull()
  })
})

describe('follow-ups', () => {
  const add = (who: any, patient: string, more = {}) => who.post(`/patients/${patient}/follow-ups`, { kind: 'checkup', title: 'Blutwerte prüfen', dueOn: day(0), ...more })
  const has = async (who: any, id: string, show = 'due') => (await who.get('/follow-ups?show=' + show)).data.rows.some((r: any) => r.id === id)
  it('appear when due, for the right people, with sealed text', async () => {
    const [id] = (await add(dr, p, { assignedTo: dr.id })).data.ids, [later] = (await add(dr, p, { dueOn: day(1) })).data.ids
    expect(await has(dr, id)).toBe(true); expect(await has(dr, later)).toBe(false); expect(await has(dr, later, 'later')).toBe(true); expect(await has(desk, id)).toBe(false)
    expect((await dr.get('/worklist')).data.followUps.map((x: any) => x.id)).toContain(id); expect((await other.get('/worklist')).data.followUps.map((x: any) => x.id)).not.toContain(id)
    expect((await t.DB.prepare('SELECT title FROM ehr_followups WHERE id = ?').bind(id).first<any>()).title).toMatch(/^v1\./)
  })
  it('the reception sees, writes and finishes only what is meant for it', async () => {
    const [medical] = (await add(dr, p)).data.ids, [call] = (await add(dr, p, { kind: 'call', title: 'Termin vereinbaren', forDesk: true, assignedTo: desk.id })).data.ids, [own] = (await add(desk, p, { forDesk: false })).data.ids
    const seen = (await desk.get(`/patients/${p}/follow-ups`)).data.rows.map((r: any) => r.id)
    expect(seen).toEqual(expect.arrayContaining([call, own])); expect(seen).not.toContain(medical)
    expect((await desk.post(`/follow-ups/${medical}/done`, {})).status).toBe(403)
    expect((await desk.post(`/follow-ups/${call}/done`, { outcome: 'Montag 9 Uhr' })).status).toBe(200); expect((await desk.post(`/follow-ups/${call}/done`, {})).status).toBe(409)
    expect((await desk.get(`/patients/${p}/follow-ups`)).data.rows.find((r: any) => r.id === call)).toMatchObject({ status: 'done', outcome: 'Montag 9 Uhr', closedBy: 'Desk' })
    expect((await add(dr, p, { assignedTo: desk.id })).status).toBe(400)
  })
  it('restricted patients: only the care team', async () => {
    const [id] = (await add(dr, closed)).data.ids
    expect(await has(dr, id)).toBe(true); expect(await has(other, id)).toBe(false); expect((await other.post(`/follow-ups/${id}/done`, {})).status).toBe(403)
    expect((await add(dr, closed, { assignedTo: other.id })).status).toBe(400); expect((await other.get(`/patients/${closed}/follow-ups`)).status).toBe(403)
  })
  it('repeat, move and cancel', async () => {
    const made = (await add(dr, p, { everyMonths: 3, times: 4 })).data.ids
    expect(made).toHaveLength(4)
    const rows = (await dr.get(`/patients/${p}/follow-ups`)).data.rows.filter((r: any) => made.includes(r.id)).map((r: any) => r.dueOn).sort()
    expect(rows).toEqual([0, 3, 6, 9].map((m) => addMonths(day(0), m)))
    expect((await dr.post(`/follow-ups/${made[0]}/move`, { dueOn: day(5), assignedTo: nurse.id })).status).toBe(200); expect(await has(dr, made[0])).toBe(false)
    expect((await dr.post(`/follow-ups/${made[1]}/cancel`, {})).status).toBe(400); expect((await dr.post(`/follow-ups/${made[1]}/cancel`, { outcome: 'moved away' })).status).toBe(200)
    for (const wrong of [{ dueOn: day(-1) }, { dueOn: '2999-01-01' }, { dueOn: '2027-02-30' }, { times: 3 }, { everyMonths: 3, times: 13 }, { everyMonths: -1 }, { title: '' }, { assignedTo: auditor.id }]) expect((await add(dr, p, wrong)).status, JSON.stringify(wrong)).toBe(400)
  })
  it('month ends stay month ends', () => { expect([addMonths('2027-01-31', 1), addMonths('2028-01-31', 1), addMonths('2027-11-30', 3), addMonths('2027-12-15', 1)]).toEqual(['2027-02-28', '2028-02-29', '2028-02-29', '2028-01-15']) })
})

describe('United Kingdom', () => {
  it('NHS numbers: check digit, storage and search', async () => {
    // 999 000 0000 to 999 999 9999 are never issued to people.
    expect(normaliseIdentifier('nhs_number', '999 000 0018')).toBe('9990000018')
    for (const x of ['9990000019', '999000001', 'A990000018', '9990000100']) expect(normaliseIdentifier('nhs_number', x)).toBeNull()
    const id = (await desk.post('/patients', person({ identifiers: [{ type: 'nhs_number', value: '999 000 0018' }] }))).data.id
    expect(id).toBeTruthy(); expect((await desk.get('/patients?q=' + encodeURIComponent('999 000 0018'))).data.map((x: any) => x.id)).toEqual([id])
  })
  it('clinics there work on London time', () => { expect(localAt('GB', Date.parse('2027-07-01T12:00Z'))).toBe('2027-07-01 13:00') })
})

it('the update keeps ID numbers that were already stored', async () => {
  const { openDatabase } = await import('../src/server/d1'), db = openDatabase(':memory:'), sql = readdirSync('migrations').filter((f: string) => /^\d{4}_.*\.sql$/.test(f)).sort()
  for (const f of sql.filter((x: string) => x < '0010')) db.sqlite.exec(readFileSync('migrations/' + f, 'utf8'))
  db.sqlite.exec("PRAGMA foreign_keys = OFF; INSERT INTO ehr_identifiers (facility_id, patient_id, type, value, value_hash) VALUES ('f', 'p', 'passport', 'sealed', 'hash')")
  db.sqlite.exec(readFileSync('migrations/0010_files_followups.sql', 'utf8'))
  expect({ ...db.sqlite.prepare('SELECT * FROM ehr_identifiers').get() }).toEqual({ facility_id: 'f', patient_id: 'p', type: 'passport', value: 'sealed', value_hash: 'hash' })
  db.close()
})
