import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { purgeEnquiries } from '../src/ehr/enquiries'
import { setup } from './harness'

let t: any, web: any, desk: any, dr: any, auditor: any
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
const ask = (more = {}) => web.post('/enquiries', { name: 'Greta Beispiel', email: 'greta@test.example', topic: 'weight', message: 'SECRET-QUESTION', language: 'de', ...more })
const due = async (show = 'due') => (await desk.get('/enquiries?show=' + show)).data.rows
beforeAll(async () => { t = await setup({ country: 'DE' }); web = t.patient(); desk = await t.member('reception', 'Desk'); dr = await t.member('physician', 'Dr One'); auditor = await t.member('auditor', 'Audit') }, 60_000)
afterAll(() => t?.mf.dispose())

describe('enquiries', () => {
  it('come in from the website, encrypted, and give nothing back', async () => {
    const r = await ask({ campaign: "spring<script>'26", stage: 'closed', source: 'phone', owner_id: 'x' })
    expect(r.status).toBe(201); expect(r.data).toBeNull()
    const row = await t.DB.prepare('SELECT * FROM enquiries').first()
    expect(row).toMatchObject({ source: 'website', stage: 'new', owner_id: null, campaign: 'springscript26' })
    expect(JSON.stringify(row)).not.toMatch(/SECRET|Greta|greta/)
    expect((await web.get('/enquiries')).status).toBeGreaterThanOrEqual(400)
  })
  it('need a way to answer and a topic', async () => { expect((await ask({ email: '', phone: '' })).status).toBe(400); expect((await ask({ topic: '' })).status).toBe(400); expect((await ask({ email: 'x' })).status).toBe(400); expect((await ask({ message: 'x'.repeat(2001) })).status).toBe(400) })
  it('go from new to later to a patient', async () => {
    const [e] = await due(); expect(e).toMatchObject({ name: 'Greta Beispiel', message: 'SECRET-QUESTION', stage: 'new' })
    expect((await desk.post(`/enquiries/${e.id}/step`, { stage: 'contacted' })).status).toBe(400) // nobody would remember
    expect((await desk.post(`/enquiries/${e.id}/step`, { stage: 'contacted', nextOn: day(-3) })).status).toBe(400)
    expect((await desk.post(`/enquiries/${e.id}/step`, { stage: 'contacted', nextOn: day(5), ownerId: dr.id, note: 'SECRET-NOTE' })).status).toBe(200)
    expect(await due()).toHaveLength(0); const [l] = await due('later'); expect(l).toMatchObject({ owner: 'Dr One', stage: 'contacted' }); expect(l.firstAnswerAt).toBeTruthy()
    expect((await dr.get('/enquiries/' + e.id)).data.notes[0].body).toBe('SECRET-NOTE')
    expect(JSON.stringify((await t.DB.prepare('SELECT * FROM enquiry_notes').all()).results)).not.toContain('SECRET')
    const p = (await desk.post('/patients', { givenName: 'Greta', familyName: 'Beispiel', birthDate: '1980-02-01', sex: 'female' })).data.id
    expect((await desk.post(`/enquiries/${e.id}/patient`, { patientId: 'nope' })).status).toBe(404)
    expect((await desk.post(`/enquiries/${e.id}/patient`, { patientId: p })).status).toBe(200)
    expect((await due('closed'))[0]).toMatchObject({ stage: 'patient', patientId: p }); expect((await desk.post(`/enquiries/${e.id}/reopen`, {})).status).toBe(400); expect((await desk.post(`/enquiries/${e.id}/step`, { stage: 'contacted', nextOn: day(1) })).status).toBe(409)
  })
  it('come back when they are due, close with a reason and open again', async () => {
    const id = (await desk.post('/enquiries', { name: 'Omar', phone: '+20 1', topic: 'retreat', source: 'phone', nextOn: day(0) })).data.id, url = `/enquiries/${id}/`
    await desk.post(url + 'step', { stage: 'contacted', nextOn: day(3) }); await t.DB.prepare('UPDATE enquiries SET next_on = ? WHERE id = ?').bind(day(-2), id).run()
    expect((await due()).map((e: any) => e.id)).toEqual([id])
    expect((await desk.post(url + 'close', { reason: 'because' })).status).toBe(400); expect((await desk.post(url + 'close', { reason: 'too_expensive' })).status).toBe(200); expect(await due()).toHaveLength(0)
    expect((await desk.post(url + 'reopen', {})).status).toBe(200); expect(await due()).toHaveLength(1); await desk.post(url + 'close', { reason: 'no_answer' })
    const n = (await desk.get('/enquiries/numbers')).data
    expect(n.rows).toHaveLength(2); expect(n.rows.find((x: any) => x.source === 'website')).toMatchObject({ n: 1, patients: 1 }); expect(n.reasons).toEqual([{ reason: 'no_answer', n: 1 }])
  })
  it('only one of two people changing it at once wins, also from an outdated screen', async () => {
    const id = (await desk.post('/enquiries', { name: 'Zwei', phone: '1', topic: 'other', source: 'phone' })).data.id, version = (await desk.get('/enquiries/' + id)).data.version
    expect(version).toBeTruthy()
    const r = await Promise.all([desk.post(`/enquiries/${id}/close`, { reason: 'other', version }), dr.post(`/enquiries/${id}/step`, { stage: 'contacted', nextOn: day(2), version })])
    expect(r.map((x: any) => x.status).sort()).toEqual([200, 409])
  })
  it('are closed to auditors, and a colleague without access cannot be responsible', async () => {
    const id = (await desk.post('/enquiries', { name: 'X', phone: '1', topic: 'other', source: 'phone' })).data.id
    expect((await auditor.get('/enquiries')).status).toBe(403); expect((await auditor.get('/enquiries/' + id)).status).toBe(403); expect((await desk.post(`/enquiries/${id}/step`, { stage: 'contacted', nextOn: day(1), ownerId: auditor.id })).status).toBe(400)
    await desk.post(`/enquiries/${id}/step`, { stage: 'new', note: 'x' })
    expect((await desk.post(`/enquiries/${id}/delete`)).status).toBe(200); expect((await desk.get('/enquiries/' + id)).status).toBe(404)
    expect((await t.DB.prepare('SELECT COUNT(*) AS n FROM enquiry_notes WHERE enquiry_id = ?').bind(id).first()).n).toBe(0)
  })
  it('disappear a year after they are finished, open ones stay', async () => {
    const before = (await t.DB.prepare('SELECT COUNT(*) AS n FROM enquiries').first()).n
    await t.DB.prepare("UPDATE enquiries SET closed_at = '2020-01-01T00:00:00Z' WHERE stage = 'patient'").run(); await t.DB.batch(purgeEnquiries(t.DB))
    expect((await t.DB.prepare('SELECT COUNT(*) AS n FROM enquiries').first()).n).toBe(before - 1)
  })
  it('are limited per address', async () => {
    const from = { 'CF-Connecting-IP': '203.0.113.9' }, send = () => t.app.request('/api/enquiries', { method: 'POST', headers: { 'Content-Type': 'application/json', ...from }, body: JSON.stringify({ name: 'A', phone: '1', topic: 'other' }) }, t.env)
    const codes = []; for (let i = 0; i < 6; i++) codes.push((await send()).status); expect(codes).toEqual([201, 201, 201, 201, 201, 429])
  })
})
