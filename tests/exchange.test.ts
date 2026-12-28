import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFhir } from '../src/ehr/fhir-read'
import { toOpenEhr } from '../src/ehr/openehr-summary'
import { address } from '../src/ehr/outside'
import { setup } from './harness'
import { AT, SAMPLE } from './openehr-sample'

const icd = (code: string, display = '') => ({ coding: [{ system: '2.16.840.1.113883.6.90', code, display }] })
const person = { resourceType: 'Patient', id: 'p', name: [{ family: 'Müller', given: ['Jörg'] }], birthDate: '1980-02-01' }
const bundle = (...r: any[]) => ({ resourceType: 'Bundle', entry: r.map((resource) => ({ resource })) })
const FULL = bundle(person,
  { resourceType: 'AllergyIntolerance', id: 'a', code: { coding: [{ code: '7980', display: 'Penicillin' }] }, criticality: 'high', reaction: [{ manifestation: [{ text: 'Hives' }] }] },
  { resourceType: 'AllergyIntolerance', id: 'a2', code: { text: 'Wrong' }, verificationStatus: { coding: [{ code: 'refuted' }] } },
  { resourceType: 'AllergyIntolerance', id: 'a3', code: { coding: [{ code: '716186003', display: 'No known allergy' }] } },
  { resourceType: 'Condition', id: 'c', code: icd('I10') }, { resourceType: 'Condition', id: 'c2', code: { text: 'Knee pain' }, clinicalStatus: { coding: [{ code: 'resolved' }] } },
  { resourceType: 'Medication', id: 'm1', code: { text: 'Warfarin' } }, { resourceType: 'MedicationStatement', id: 'm', status: 'active', medicationReference: { reference: 'Medication/m1' }, dosage: [{ text: '5 mg daily' }] },
  { resourceType: 'MedicationRequest', id: 'm2', status: 'stopped', medicationCodeableConcept: { text: 'Old' } },
  { resourceType: 'Immunization', id: 'i', status: 'completed', vaccineCode: { text: 'Tetanus' }, occurrenceDateTime: '2024-05-01T10:00:00Z' },
  { resourceType: 'Procedure', id: 'pr', status: 'completed', code: { text: 'Appendectomy' }, performedDateTime: '1999' })

describe('reading FHIR', () => {
  it('offers what counts and leaves out refuted, stopped and "none known"', () => {
    const r = readFhir(FULL)
    expect(r.items.map((x) => [x.kind, x.substance ?? x.description ?? x.name ?? x.vaccine])).toEqual([['allergy', 'Penicillin'], ['problem', 'I10'], ['problem', 'Knee pain'], ['medicine', 'Warfarin'], ['immunization', 'Tetanus'], ['procedure', 'Appendectomy']])
    expect(r.left).toBe(2)
    expect(r.items[0]).toMatchObject({ severity: 'severe', reaction: 'Hives' }); expect(r.items[1].icd10).toBe('I10'); expect(r.items[2]).toMatchObject({ icd10: null, status: 'resolved' }); expect(r.items[3].dosage).toBe('5 mg daily'); expect(r.items[5].performedOn).toBeNull()
  })
  it('refuses several patients and anything that is not a bundle', () => { expect(() => readFhir(bundle(person, { ...person, id: 'q' }))).toThrow(/several patients/); for (const x of [null, [], 'x', {}, { resourceType: 'Patient' }]) expect(() => readFhir(x)).toThrow() })
  it('survives nonsense', () => { for (const t of ['AllergyIntolerance', 'Condition', 'MedicationStatement', 'Immunization', 'Procedure', 'Patient']) for (const v of [null, 1, 'x', [], [null], { coding: 'x' }]) expect(() => readFhir(bundle({ resourceType: t, code: v, name: v, vaccineCode: v, dosage: v, reaction: v, medicationCodeableConcept: v, status: v }))).not.toThrow() })
})

describe('openEHR summary', () => {
  it('names nobody and keeps every kind of entry', () => {
    const s = JSON.stringify(toOpenEhr(SAMPLE, AT))
    for (const x of ['Greta', 'Geheim', '1980-02-01', 'GS1', 'Stopped', 'Refused']) expect(s).not.toContain(`"${x}"`)
    for (const x of ['Penicillin', 'Latex', 'E66.01', 'I10', 'Metformin', "St John's wort", 'Tetanus', '5-445.4', 'Mesh', 'Haemoglobin']) expect(s).toContain(x)
  })
  it('says "no information" when nobody asked, and "none" only when confirmed', () => {
    const of = (allergy_status: string) => JSON.stringify(toOpenEhr({ ...SAMPLE, allergies: [], patient: { allergy_status } }, AT))
    expect(of('unknown')).toContain('No information about allergies'); expect(of('unknown')).not.toContain('No known allergies'); expect(of('none_known')).toContain('No known allergies')
  })
})

it('only takes https addresses, or this computer', () => { expect(address('https://a.example/fhir/')).toBe('https://a.example/fhir'); expect(address('http://localhost:8080/x')).toBe('http://localhost:8080/x'); for (const x of ['http://a.example', 'https://u:p@a.example', 'file:///x', 'x', '', undefined, 'https://a.example/?k=1']) expect(address(x)).toBeNull() })

describe('in the chart', () => {
  let t: any, admin: any, doctor: any, desk: any, id: string
  beforeAll(async () => { t = await setup({ country: 'DE' }); admin = t.admin; doctor = await t.member('physician', 'Dr One'); desk = await t.member('reception', 'Desk'); id = (await patient(desk)).id })
  afterAll(() => t?.mf.dispose())
  afterEach(() => { vi.unstubAllGlobals(); for (const k of ['OPENEHR_URL', 'OPENEHR_USER', 'OPENEHR_PASSWORD']) delete t.env[k] })
  const patient = async (c: any, more = {}) => { const r = await c.post('/patients', { givenName: 'Jörg', familyName: 'Müller', birthDate: '1980-02-01', sex: 'male', phone: '+49 351 000', ...more }); if (r.status !== 201) throw new Error(JSON.stringify(r.json)); return r.data }

  it('proposes, then stores only what was ticked, with its origin', async () => {
    const p = await doctor.post(`/patients/${id}/import/file`, FULL)
    expect(p.status).toBe(200); expect(p.data.check).toBe(false); expect(p.data.items).toHaveLength(6)
    expect((await doctor.get(`/patients/${id}`)).data.allergies).toHaveLength(0)
    const items = p.data.items.map(({ known: _, ...x }: any) => x)
    expect((await doctor.post(`/patients/${id}/import`, { source: 'OpenEMR', items: [items[2]] })).status).toBe(400) // no ICD-10
    expect((await doctor.post(`/patients/${id}/import`, { source: 'OpenEMR', items: [items[0], items[0], items[1], items[3], items[4]] })).data).toEqual({ added: 4, skipped: 1 })
    const d = (await doctor.get(`/patients/${id}`)).data
    expect(d.patient.allergy_status).toBe('recorded'); expect(d.allergies[0].source).toBe('OpenEMR'); expect(d.outsideMedicines[0].name).toBe('Warfarin')
    expect((await doctor.post(`/patients/${id}/import/file`, FULL)).data.items.filter((x: any) => x.known)).toHaveLength(4)
  })
  it('counts medicines from elsewhere in the interaction check', async () => {
    const e = (await doctor.post(`/patients/${id}/encounters`, { type: 'outpatient', clinicianId: doctor.id, reason: 'x' })).data
    const r = await doctor.post(`/patients/${id}/prescriptions`, { encounterId: e.id, drugName: 'Ibuprofen', dose: '400 mg', route: 'oral', frequency: 'daily' })
    expect(r.status).toBe(409); expect(JSON.stringify(r.json.alerts)).toMatch(/warfarin/i)
  })
  it('stops the record of another person, and asks when the name differs', async () => {
    expect((await doctor.post(`/patients/${id}/import/file`, bundle({ ...person, birthDate: '1981-02-01' }))).status).toBe(409)
    expect((await doctor.post(`/patients/${id}/import/file`, bundle({ ...person, name: [{ family: 'Meier', given: ['Jörg'] }] }))).data.check).toBe(true)
    expect((await doctor.post(`/patients/${id}/import/file`, bundle())).data.check).toBe(true)
  })
  it('is closed to the front desk and to other patients\' ids', async () => {
    for (const [m, p] of [['get', 'exchange'], ['post', 'openehr'], ['post', 'import'], ['post', 'import/file'], ['post', 'import/server'], ['post', 'medicines']]) expect((await desk[m](`/patients/${id}/${p}`, {})).status, p).toBe(403)
    expect((await doctor.post('/patients/nope/import', { source: 'x', items: [{ kind: 'allergy', substance: 'x' }] })).status).toBe(404)
  })
  it('says when nothing is set up', async () => { expect((await doctor.get(`/patients/${id}/exchange`)).data).toEqual({ openehr: null, fhir: null }); expect((await doctor.post(`/patients/${id}/openehr`)).status).toBe(503); expect((await doctor.post(`/patients/${id}/import/server`)).status).toBe(503) })

  /** A small stand-in for EHRbase with its rules for versions. */
  function openEhr() {
    const calls: string[] = [], ehrs = new Map<string, string>(), docs = new Map<string, number>()
    let down = false
    vi.stubGlobal('fetch', async (u: string, o: any) => {
      const path = u.replace('https://openehr.example', ''), J = (status: number, b?: any) => new Response(b ? JSON.stringify(b) : null, { status })
      calls.push(`${o.method} ${path}`)
      if (down) return J(500)
      if (o.method === 'POST' && path === '/ehr') { const s = JSON.parse(o.body).subject.external_ref.id.value; if (ehrs.has(s)) return J(409); ehrs.set(s, 'ehr-' + ehrs.size); return J(201, { ehr_id: { value: ehrs.get(s) } }) }
      if (o.method === 'POST') { docs.set('doc', 1); return J(201, { uid: { value: 'doc::srv::1' } }) }
      const v = docs.get('doc')
      if (o.method === 'GET') return v ? J(200, { uid: { value: `doc::srv::${v}` } }) : J(404)
      if (o.method === 'DELETE') { docs.delete('doc'); return J(204) }
      if (o.headers['If-Match'] !== `"doc::srv::${v}"`) return J(412)
      docs.set('doc', v! + 1); return J(200, { uid: { value: `doc::srv::${v! + 1}` } })
    })
    Object.assign(t.env, { OPENEHR_URL: 'https://openehr.example', OPENEHR_USER: 'u', OPENEHR_PASSWORD: 'p' })
    return { calls, docs, down: (x: boolean) => { down = x } }
  }
  it('sends, updates, skips unchanged charts, recovers from a foreign version and removes on objection', async () => {
    const s = openEhr(), go = async () => (await doctor.post(`/patients/${id}/openehr`)).data
    expect(await go()).toEqual({ state: 'sent', uid: 'doc::srv::1' }); expect((await go()).state).toBe('unchanged')
    s.docs.set('doc', 5); await doctor.post(`/patients/${id}/medicines`, { name: 'Aspirin' })
    expect((await go()).uid).toBe('doc::srv::6')
    expect((await doctor.get(`/patients/${id}/exchange`)).data.openehr).toMatchObject({ host: 'openehr.example', version: '6', excluded: null, error: null })
    s.down(true); await doctor.post(`/patients/${id}/medicines`, { name: 'Zinc' }); expect((await doctor.post(`/patients/${id}/openehr`)).status).toBe(502)
    expect((await doctor.get(`/patients/${id}/exchange`)).data.openehr.error).toMatch(/could not store/); s.down(false)
    await t.DB.prepare('UPDATE ehr_patients SET hie_opt_out = 1 WHERE id = ?').bind(id).run()
    expect((await go()).state).toBe('removed'); expect(s.docs.size).toBe(0); expect((await go()).state).toBe('excluded')
    expect((await admin.get('/status')).data.openehr).toMatchObject({ host: 'openehr.example', there: 0 })
  })
  it('the timer sends changed charts once and never those who object', async () => {
    const { syncDue } = await import('../src/ehr/openehr'), s = openEhr(), q = (await patient(desk, { givenName: 'Anna', familyName: 'Neu' })).id
    expect((await syncDue(t.env, 10)).openehr).toBe(0) // nothing clinical yet
    await doctor.post(`/patients/${q}/allergies`, { noneKnown: true })
    expect((await syncDue(t.env, 10)).openehr).toBe(1); const n = s.calls.length
    expect((await syncDue(t.env, 10)).openehr).toBe(0); expect(s.calls.length).toBe(n)
  })
})

