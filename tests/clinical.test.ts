import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { person, setup } from './harness'

let t: Awaited<ReturnType<typeof setup>>, doc: any, other: any, nurse: any
beforeAll(async () => {
  t = await setup({ hie: 'nabidh' })
  ;[doc, other, nurse] = [await t.member('physician', 'Doc'), await t.member('physician', 'Other'), await t.member('nurse', 'Nurse')]
})
afterAll(() => t.mf.dispose())
const patient = async (more = {}) => (await doc.post('/patients', person(more))).data.id as string
const visit = async (id: string, type = 'outpatient', more = {}) => (await doc.post(`/patients/${id}/encounters`, { type, clinicianId: doc.id, reason: 'check', ...more })).data.id as string

describe('registration', () => {
  it('stops duplicates by ID number and asks about similar people', async () => {
    const p = person({ familyName: "O'Brien", identifiers: [{ type: 'emirates_id', value: '784-1980-1234567-1' }] })
    expect((await doc.post('/patients', p)).status).toBe(201)
    expect((await doc.post('/patients', { ...person(), identifiers: [{ type: 'emirates_id', value: '784198012345671' }] })).json.error).toBe('duplicate_identifier')
    const again = await doc.post('/patients', { ...person(), familyName: "o'brien" })
    expect(again.json.error).toBe('possible_duplicate'); expect(again.json.similar).toHaveLength(1)
    expect((await doc.post('/patients', { ...person(), familyName: "o'brien", confirmNotDuplicate: true })).status).toBe(201)
    expect((await doc.get('/patients?q=784-1980-1234567-1')).data).toHaveLength(1)
    expect((await doc.get('/patients?q=%25')).data).toHaveLength(0)
  })
  it('keeps Arabic names and rejects impossible dates', async () => {
    const id = await patient({ givenName: 'أحمد', familyName: 'حسن' })
    expect((await doc.get('/patients/' + id)).data.patient.given_name).toBe('أحمد')
    expect((await doc.post('/patients', person({ birthDate: '1990-02-30' }))).status).toBe(400)
    expect((await doc.post('/patients', person({ birthDate: '2999-01-01' }))).status).toBe(400)
  })
  it('updates details and identifiers', async () => {
    const id = await patient(), p = person({ phone: '+20 100', identifiers: [{ type: 'passport', value: 'c01x 00t47' }] })
    expect((await doc.put('/patients/' + id, p)).status).toBe(200)
    const d = (await doc.get('/patients/' + id)).data
    expect(d.patient.phone).toBe('+20 100'); expect(d.identifiers).toEqual([{ type: 'passport', value: 'C01X00T47' }])
  })
})

describe('allergies and prescribing', () => {
  it('needs a visit, an allergy status and a reason to override', async () => {
    const id = await patient(), rx = { drugName: 'Amoxicillin 500 mg', dose: '500 mg', route: 'oral', frequency: '3x daily' }
    expect((await doc.post(`/patients/${id}/prescriptions`, rx)).status).toBe(400)
    const encounterId = await visit(id)
    const unknown = await doc.post(`/patients/${id}/prescriptions`, { ...rx, encounterId })
    expect(unknown.status).toBe(409); expect(unknown.json.alerts[0].kind).toBe('allergy_status_unknown')
    await nurse.post(`/patients/${id}/allergies`, { substance: 'Penicillin', severity: 'severe' })
    expect((await doc.post(`/patients/${id}/prescriptions`, { ...rx, encounterId, overrideReason: 'ok' })).json.alerts[0].kind).toBe('allergy')
    expect((await doc.get('/patients/' + id)).data.prescriptions).toHaveLength(0)
    expect((await doc.post(`/patients/${id}/prescriptions`, { ...rx, encounterId, overrideReason: 'Tolerated in 2025, allergist cleared' })).status).toBe(201)
    expect((await nurse.post(`/patients/${id}/allergies`, { noneKnown: true })).status).toBe(409)
  })
  it('stops major interactions with running medicines, not with stopped ones', async () => {
    const id = await patient(), encounterId = await visit(id)
    await doc.post(`/patients/${id}/allergies`, { noneKnown: true })
    const rx = (drugName: string) => doc.post(`/patients/${id}/prescriptions`, { drugName, dose: '1', route: 'oral', frequency: 'daily', encounterId })
    const ibu = await rx('Ibuprofen 400'); expect(ibu.status).toBe(201)
    expect((await rx('Warfarin 5 mg')).json.error).toBe('safety_alert')
    await doc.post(`/prescriptions/${ibu.data.id}/stop`, { reason: 'finished' })
    expect((await rx('Warfarin 5 mg')).status).toBe(201)
  })
  it('telehealth needs consent, and never gives controlled medicines in the UAE', async () => {
    const id = await patient(); await doc.post(`/patients/${id}/allergies`, { noneKnown: true })
    expect((await doc.post(`/patients/${id}/encounters`, { type: 'telehealth', clinicianId: doc.id, reason: 'x' })).json.error).toBe('consent_required')
    const encounterId = await visit(id, 'telehealth', { consentConfirmed: true })
    expect((await doc.get('/patients/' + id)).data.consents[0]).toMatchObject({ type: 'telehealth', encounter_id: encounterId })
    const r = await doc.post(`/patients/${id}/prescriptions`, { drugName: 'Tramadol', dose: '50 mg', route: 'oral', frequency: 'daily', encounterId, overrideReason: 'I really want to do this' })
    expect(r.status).toBe(409); expect(r.json.error).toBe('blocked')
  })
  it('refuses a visit of another patient', async () => {
    const [a, b] = [await patient(), await patient()]
    expect((await doc.post(`/patients/${a}/problems`, { icd10: 'E66.01', description: 'x', encounterId: await visit(b) })).status).toBe(400)
  })
})

describe('vitals', () => {
  const full = { respiratoryRate: 26, spo2: '93', onOxygen: true, systolic: 95, diastolic: 60, heartRate: 118, temperature: '38,4', consciousness: 'alert' }
  it('scores a complete set, and only a complete set', async () => {
    const id = await patient()
    expect((await nurse.post(`/patients/${id}/vitals`, { ...full, weight: 120, height: 170 })).data.news2).toEqual({ score: 12, risk: 'high' })
    expect((await nurse.post(`/patients/${id}/vitals`, { ...full, onOxygen: undefined })).data.news2).toBeNull()
    expect((await nurse.post(`/patients/${id}/vitals`, { ...full, pregnant: true })).data.news2).toBeNull()
    expect((await nurse.post(`/patients/${await patient({ birthDate: '2015-01-01' })}/vitals`, full)).data.news2).toBeNull()
    const o = (await doc.get('/patients/' + id)).data.observations
    expect(o.find((x: any) => x.label === 'BMI').value).toBe('41.5'); expect(o.find((x: any) => x.label === 'NEWS2' && x.value === '12').flag).toBe('critical')
  })
  it('rejects typing errors and saves nothing', async () => {
    const id = await patient()
    for (const v of [{ heartRate: 720 }, { temperature: 98.6 }, { systolic: 80, diastolic: 120 }, { spo2: 'x' }, {}]) expect((await nurse.post(`/patients/${id}/vitals`, v)).status).toBe(400)
    expect((await doc.get('/patients/' + id)).data.observations).toHaveLength(0)
  })
})

describe('notes', () => {
  it('draft, conflict, sign, lock, addendum', async () => {
    const id = await patient(), encounterId = await visit(id)
    const n = (await doc.post(`/patients/${id}/notes`, { type: 'consultation', body: 'first', encounterId })).data
    expect((await doc.put('/notes/' + n.id, { body: 'second', version: 1 })).data.version).toBe(2)
    expect((await doc.put('/notes/' + n.id, { body: 'stale', version: 1 })).json.error).toBe('changed_elsewhere')
    expect((await doc.post(`/notes/${n.id}/sign`, { version: 1 })).json.error).toBe('changed_elsewhere')
    expect((await other.post(`/notes/${n.id}/sign`, { version: 2 })).status).toBe(403)
    expect((await other.get('/patients/' + id)).data.notes[0].body).toBeNull()
    expect((await doc.post(`/encounters/${encounterId}/finish`)).json.error).toBe('unsigned_notes')
    expect((await doc.post(`/notes/${n.id}/sign`, { version: 2 })).status).toBe(200)
    expect((await doc.put('/notes/' + n.id, { body: 'late change', version: 2 })).status).toBe(409)
    await expect(t.DB.prepare("UPDATE ehr_notes SET body = 'x' WHERE id = ?").bind(n.id).run()).rejects.toThrow(/locked/)
    expect((await other.post(`/notes/${n.id}/addendum`, { body: 'correction' })).status).toBe(201)
    expect((await doc.post(`/encounters/${encounterId}/finish`)).status).toBe(200)
    const d = (await other.get('/patients/' + id)).data
    expect(d.notes.map((x: any) => x.body).sort()).toEqual(['correction', 'second'])
  })
  it('psychotherapy notes stay with the author, addenda included', async () => {
    const id = await patient()
    const n = (await doc.post(`/patients/${id}/notes`, { type: 'psychotherapy', body: 'private words' })).data
    await doc.post(`/notes/${n.id}/sign`, { version: 1 }); await doc.post(`/notes/${n.id}/addendum`, { body: 'private addition' })
    expect(JSON.stringify((await other.get('/patients/' + id)).json)).not.toContain('private')
    expect((await other.post(`/notes/${n.id}/addendum`, { body: 'x' })).status).toBe(403)
    const r = await t.app.request(`/api/ehr/patients/${id}/fhir`, { headers: { Cookie: doc.cookie() } }, t.env)
    expect(await r.text()).not.toContain('private')
  })
})

describe('orders', () => {
  it('a critical result waits on the ordering doctor\'s list until reviewed', async () => {
    const id = await patient()
    const o = (await doc.post(`/patients/${id}/orders`, { category: 'lab', description: 'Full blood count' })).data.id
    const result = { values: [{ label: 'Haemoglobin', value: '6.1', unit: 'g/dL', loinc: '718-7', flag: 'critical' }] }
    expect((await nurse.post(`/orders/${o}/result`, result)).status).toBe(201)
    expect((await nurse.post(`/orders/${o}/result`, result)).status).toBe(409)
    expect((await doc.get('/worklist')).data.results[0]).toMatchObject({ id: o, has_critical: 1 })
    expect((await other.get('/worklist')).data.results).toHaveLength(0)
    expect((await nurse.post(`/orders/${o}/review`)).status).toBe(403)
    expect((await doc.post(`/orders/${o}/review`)).status).toBe(200)
    expect((await doc.get('/worklist')).data.results).toHaveLength(0)
  })
})

it('a lot number finds every patient who received it', async () => {
  const [a, b] = [await patient(), await patient()]
  for (const [id, lot] of [[a, 'LOT-77a'], [b, 'lot-77A'], [b, 'LOT-78']]) expect((await nurse.post(`/patients/${id}/devices`, { kind: 'implant', name: 'Implant', manufacturer: 'Maker', lot, usedOn: '2026-01-05' })).status).toBe(201)
  expect((await doc.get('/devices/recall?lot=LOT-77A')).data.map((r: any) => r.patient_id).sort()).toEqual([a, b].sort())
})

describe('exchange', () => {
  it('drafts messages, lists what is missing, and holds them after an opt-out', async () => {
    const id = await patient(); await visit(id)
    let m = (await t.admin.get('/hie/messages')).data[0]
    expect(m).toMatchObject({ message_type: 'ADT^A04', status: 'incomplete' }); expect(m.issues).toContain('Nationality')
    const good = await patient({ phone: '+971 50', nationality: 'DE', address: 'Dubai', identifiers: [{ type: 'passport', value: 'C01X00T48' }] })
    await visit(good); m = (await t.admin.get('/hie/messages')).data[0]
    expect(m).toMatchObject({ status: 'ready', issues: [] })
    await doc.post(`/patients/${good}/privacy`, { restricted: false, hieOptOut: true })
    await nurse.post(`/patients/${good}/vitals`, { heartRate: 70 })
    expect((await t.admin.get('/hie/messages')).data[0]).toMatchObject({ message_type: 'ORU^R01', status: 'held_opt_out' })
  })
  it('exports a FHIR bundle whose references resolve', async () => {
    const id = await patient(), encounterId = await visit(id)
    await doc.post(`/patients/${id}/allergies`, { noneKnown: true })
    await doc.post(`/patients/${id}/problems`, { icd10: 'e66.01', description: 'Morbid obesity', encounterId })
    await nurse.post(`/patients/${id}/vitals`, { heartRate: 70, encounterId })
    await doc.post(`/patients/${id}/prescriptions`, { drugName: 'Omeprazole', dose: '20 mg', route: 'oral', frequency: 'daily', encounterId })
    const r = await t.app.request(`/api/ehr/patients/${id}/fhir`, { headers: { Cookie: doc.cookie() } }, t.env)
    expect(r.headers.get('Content-Type')).toContain('application/fhir+json')
    const b: any = await r.json(), all = b.entry.map((e: any) => e.resource)
    expect(all.map((x: any) => x.resourceType).sort()).toEqual(['AllergyIntolerance', 'Condition', 'Encounter', 'MedicationRequest', 'Observation', 'Patient'])
    const known = new Set(all.map((x: any) => `${x.resourceType}/${x.id}`))
    for (const ref of JSON.stringify(b).matchAll(/"reference":"([^"]+)"/g)) expect(known.has(ref[1]), ref[1]).toBe(true)
  })
})
