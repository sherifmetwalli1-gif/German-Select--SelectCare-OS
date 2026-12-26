import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { vault } from '../src/ehr/vault'
import { DATA_KEY, person, setup } from './harness'

let t: Awaited<ReturnType<typeof setup>>, doc: any, other: any, desk: any, auditor: any
beforeAll(async () => {
  t = await setup({ hie: 'nabidh' })
  ;[doc, other, desk, auditor] = [await t.member('physician', 'Doc'), await t.member('physician', 'Other'), await t.member('reception', 'Desk'), await t.member('auditor', 'Audit')]
})
afterAll(() => t.mf.dispose())
const patient = async (more = {}) => (await doc.post('/patients', person(more))).data.id as string
const visit = async (id: string) => (await doc.post(`/patients/${id}/encounters`, { type: 'outpatient', clinicianId: doc.id, reason: 'check' })).data.id as string
const drafts = async (id: string) => Promise.all((await t.DB.prepare('SELECT * FROM ehr_hie_messages WHERE patient_id = ? ORDER BY rowid').bind(id).all<any>()).results
  .map(async (m) => ({ ...m, payload: await (await vault(DATA_KEY)).open('hie:' + m.id, m.payload) })))
const seg = (payload: string, name: string) => payload.split('\r').find((l) => l.startsWith(name + '|'))!.split('|')

describe('withdrawing wrong entries', () => {
  it('a withdrawn allergy stops blocking, stays stored, and the status must be asked again', async () => {
    const id = await patient(), encounterId = await visit(id)
    const allergy = (await doc.post(`/patients/${id}/allergies`, { substance: 'Penicillin', severity: 'severe' })).data.id
    const rx = { encounterId, drugName: 'Amoxicillin', dose: '500 mg', route: 'oral', frequency: '3x daily' }
    expect((await doc.post(`/patients/${id}/prescriptions`, rx)).status).toBe(409)
    expect((await desk.post(`/allergies/${allergy}/withdraw`, { reason: 'x' })).status).toBe(403)
    expect((await doc.post(`/allergies/${allergy}/withdraw`, {})).status).toBe(400)
    expect((await doc.post(`/allergies/${allergy}/withdraw`, { reason: 'Wrong patient' })).status).toBe(200)
    expect((await doc.post(`/allergies/${allergy}/withdraw`, { reason: 'again' })).status).toBe(409)
    const chart = (await doc.get('/patients/' + id)).data
    expect(chart.allergies).toEqual([]); expect(chart.patient.allergy_status).toBe('unknown')
    expect(await t.DB.prepare('SELECT withdrawn_reason FROM ehr_allergies WHERE id = ?').bind(allergy).first()).toEqual({ withdrawn_reason: 'Wrong patient' })
    expect((await doc.post(`/patients/${id}/allergies`, { noneKnown: true })).status).toBe(200)
    expect((await doc.post(`/patients/${id}/prescriptions`, rx)).status).toBe(201)
  })
  it('a second allergy keeps the status', async () => {
    const id = await patient()
    const first = (await doc.post(`/patients/${id}/allergies`, { substance: 'Latex' })).data.id
    await doc.post(`/patients/${id}/allergies`, { substance: 'Iodine' })
    await doc.post(`/allergies/${first}/withdraw`, { reason: 'Wrong' })
    expect((await doc.get('/patients/' + id)).data.patient.allergy_status).toBe('recorded')
  })
  it('resolves a diagnosis once, and drops a withdrawn one from the export', async () => {
    const id = await patient()
    const p = (await doc.post(`/patients/${id}/problems`, { icd10: 'E11.9', description: 'Diabetes' })).data.id
    expect((await doc.post(`/problems/${p}/resolve`)).status).toBe(200); expect((await doc.post(`/problems/${p}/resolve`)).status).toBe(409)
    await doc.post(`/problems/${p}/withdraw`, { reason: 'Wrong chart' })
    const r = await t.app.request(`/api/ehr/patients/${id}/fhir`, { headers: { Cookie: doc.cookie() } }, t.env)
    expect(await r.text()).not.toContain('E11.9')
  })
})

describe('data set', () => {
  it('history, vaccinations, procedures and insurance reach the chart and the export', async () => {
    const id = await patient(), encounterId = await visit(id)
    const add = async (path: string, body: object) => (await doc.post(`/patients/${id}/${path}`, body)).status
    expect(await add('history', { kind: 'family', topic: 'Mother', detail: 'Type 2 diabetes', icd10: 'E11.9' })).toBe(201)
    expect(await add('history', { kind: 'social', topic: 'Tobacco', detail: 'Never' })).toBe(201)
    expect(await add('immunizations', { vaccine: 'Hepatitis B', cvx: '45', occurredOn: '2025-02-01', givenHere: true })).toBe(400) // no lot
    expect(await add('immunizations', { vaccine: 'Hepatitis B', cvx: '45', occurredOn: '2025-02-01', givenHere: true, lot: 'HB1', encounterId })).toBe(201)
    expect(await add('procedures', { description: 'Sleeve', performedOn: '2025-03-01', codeSystem: 'cpt', code: 'abc' })).toBe(400)
    expect(await add('procedures', { description: 'Sleeve', performedOn: '2025-03-01', codeSystem: 'cpt', code: '43775', encounterId })).toBe(201)
    expect(await add('coverages', { payer: 'Payer', validFrom: '2026-01-01', validTo: '2025-01-01' })).toBe(400)
    expect(await add('coverages', { payer: 'Payer', memberNo: 'M1', plan: 'Gold' })).toBe(201)
    const d = (await doc.get('/patients/' + id)).data
    expect([d.history, d.immunizations, d.procedures, d.coverages].map((x: any[]) => x.length)).toEqual([2, 1, 1, 1])
    const r = await t.app.request(`/api/ehr/patients/${id}/fhir`, { headers: { Cookie: doc.cookie() } }, t.env)
    const types = ((await r.json()) as any).entry.map((e: any) => e.resource.resourceType)
    for (const x of ['FamilyMemberHistory', 'Observation', 'Immunization', 'Procedure', 'Coverage']) expect(types).toContain(x)
    await doc.post(`/encounters/${encounterId}/finish`)
    const m = await drafts(id)
    expect(m.map((x) => x.message_type)).toEqual(['ADT^A04', 'VXU^V04', 'ADT^A03'])
    expect(seg(m[1].payload, 'RXA')[5]).toBe('45^Hepatitis B^CVX'); expect(seg(m[1].payload, 'RXA')[15]).toBe('HB1'); expect(seg(m[1].payload, 'RXA')[20]).toBe('CP')
    expect(seg(m[2].payload, 'PR1')[3]).toBe('43775^Sleeve^C4'); expect(seg(m[2].payload, 'IN1')[36]).toBe('M1')
  })
  it('reception records insurance, and sees no history', async () => {
    const id = await patient()
    expect((await desk.post(`/patients/${id}/coverages`, { payer: 'Payer' })).status).toBe(201)
    expect((await desk.post(`/patients/${id}/history`, { kind: 'social', topic: 'Alcohol', detail: 'x' })).status).toBe(403)
    const d = (await desk.get('/patients/' + id)).data
    expect(d.coverages).toHaveLength(1)
    for (const k of ['history', 'immunizations', 'procedures']) expect(d[k]).toBeUndefined()
  })
  it('puts the identifiers where the exchange expects them', async () => {
    const id = await patient({ identifiers: [{ type: 'passport', value: 'C01X00T48' }] }); await visit(id)
    const p = (await drafts(id))[0].payload
    expect(seg(p, 'PID')[3]).toMatch(/^GS\d{8}\^\^\^F-1\^MRN~C01X00T48\^\^\^GOVERNMENT\^PPN$/); expect(seg(p, 'PID')[19]).toBe('')
    expect(seg(p, 'EVN')[7]).toBe('F-1'); expect(seg(p, 'PV1')[7]).toBe('L-Doc^Doc^^^^^^^SHERYAN'); expect(seg(p, 'PV1')[19]).toMatch(/\^\^\^F-1$/)
  })
})

it('a VIP record is restricted, and nothing is drafted or kept for the exchange', async () => {
  const id = await patient(); await visit(id)
  expect(await drafts(id)).toHaveLength(1)
  expect((await doc.post(`/patients/${id}/privacy`, { restricted: false, vip: true, hieOptOut: false })).status).toBe(200)
  await doc.post(`/patients/${id}/vitals`, { heartRate: 70 })
  expect(await drafts(id)).toHaveLength(0)
  expect((await other.get('/patients/' + id)).status).toBe(403)
  // a form without the flag does not remove it
  await doc.post(`/patients/${id}/privacy`, { restricted: false, hieOptOut: false })
  expect((await doc.get('/patients/' + id)).data.patient).toMatchObject({ vip: 1, restricted: 1 })
})

it('emergency access waits for a review by an admin, and the log can be filtered', async () => {
  const id = await patient()
  await doc.post(`/patients/${id}/privacy`, { restricted: true, hieOptOut: false })
  await other.get('/patients/' + id)
  await other.post(`/patients/${id}/break-glass`, { reason: 'Unconscious in the emergency room' }); await other.get('/patients/' + id)
  expect((await t.admin.get('/auth/me')).data.emergenciesToReview).toBe(1)
  const [g] = (await auditor.get('/audit/emergencies')).data
  expect(g).toMatchObject({ staff: 'Other', reviewed_at: null, actions: 2 })
  const review = { outcome: 'justified', note: 'Confirmed with the ward' }
  for (const c of [auditor, other]) expect((await c.post(`/audit/emergencies/${g.id}/review`, review)).status).toBe(403)
  expect((await t.admin.post(`/audit/emergencies/${g.id}/review`, review)).status).toBe(200)
  expect((await t.admin.post(`/audit/emergencies/${g.id}/review`, review)).status).toBe(409)
  expect((await t.admin.get('/auth/me')).data.emergenciesToReview).toBe(0)
  const log = async (q: string) => (await auditor.get('/audit?' + q)).data
  const { mrn } = (await doc.get('/patients/' + id)).data.patient // doc is on this care team, other is not
  const outside = await log(`only=outside_care&mrn=${mrn}`); expect(outside.length).toBeGreaterThan(0); expect(outside.every((r: any) => r.staff === 'Other')).toBe(true)
  expect((await log('only=emergency')).every((r: any) => r.break_glass === 1)).toBe(true)
  expect((await log('only=denied')).some((r: any) => r.action === 'access_denied')).toBe(true)
  expect((await log('staffId=' + doc.id)).every((r: any) => r.staff === 'Doc')).toBe(true)
  expect((await auditor.get("/audit?only=1);--")).status).toBe(400)
})
