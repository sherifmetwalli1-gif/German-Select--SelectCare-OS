import { afterAll, expect, it } from 'vitest'
import { setup } from './harness'

/**
 * Against real servers, only with invented data. Skipped unless the settings are there:
 *   LIVE_OPENEHR="url|user|password"   (run scripts/openehr-template.mjs there first)
 *   LIVE_FHIR='url|client id|private key (JWK)'   with a patient Greta Beispiel, born 1980-02-01
 */
const [ou, on, op] = (process.env.LIVE_OPENEHR ?? '').split('|'), [fu, fi, ...fk] = (process.env.LIVE_FHIR ?? '').split('|')
let t: any, dr: any
afterAll(() => t?.mf.dispose())
const chart = async () => {
  t ??= await setup({ country: 'DE' })
  dr ??= await t.member('physician', 'Dr Live')
  const id = (await dr.post('/patients', { givenName: 'Greta', familyName: 'Beispiel', birthDate: '1980-02-01', sex: 'female' })).data.id
  return { dr, id }
}
it.skipIf(!ou)('openEHR: create, update, remove', async () => {
  const { dr, id } = await chart(); Object.assign(t.env, { OPENEHR_URL: ou, OPENEHR_USER: on, OPENEHR_PASSWORD: op })
  for (const substance of ['Penicillin', 'Latex']) await dr.post(`/patients/${id}/allergies`, { substance, severity: 'severe', reaction: 'Rash' })
  for (const [icd10, description] of [['I10', 'Hypertension'], ['E11.9', 'Diabetes']]) await dr.post(`/patients/${id}/problems`, { icd10, description })
  const a = await dr.post(`/patients/${id}/openehr`); expect(a.data?.state, JSON.stringify(a.json)).toBe('sent'); expect(a.data.uid).toMatch(/::1$/)
  await dr.post(`/patients/${id}/medicines`, { name: 'Aspirin', dosage: '100 mg' })
  const b = await dr.post(`/patients/${id}/openehr`); expect(b.data?.uid, JSON.stringify(b.json)).toMatch(/::2$/)
  const row = await t.DB.prepare('SELECT * FROM ehr_openehr WHERE patient_id = ?').bind(id).first(), H = { Authorization: 'Basic ' + btoa(`${on}:${op}`), Accept: 'application/json', 'Content-Type': 'application/json' }
  const q = `SELECT a/data[at0001]/items[at0002]/value/value AS s FROM EHR e CONTAINS EVALUATION a[openEHR-EHR-EVALUATION.adverse_reaction_risk.v1] WHERE e/ehr_id/value = '${row.ehr_id}'`
  expect((await (await fetch(ou + '/query/aql', { method: 'POST', headers: H, body: JSON.stringify({ q }) })).json() as any).rows.flat().sort()).toEqual(['Latex', 'Penicillin'])
  await t.DB.prepare('UPDATE ehr_patients SET hie_opt_out = 1 WHERE id = ?').bind(id).run()
  expect((await dr.post(`/patients/${id}/openehr`)).data.state).toBe('removed')
}, 30_000)
it.skipIf(!fu)('FHIR: find the person, propose, take over', async () => {
  const { dr, id } = await chart(); Object.assign(t.env, { FHIR_URL: fu, FHIR_CLIENT_ID: fi, FHIR_PRIVATE_KEY: fk.join('|') })
  const found = await dr.post(`/patients/${id}/import/server`); expect(found.data?.people, JSON.stringify(found.json)).toHaveLength(1)
  const p = await dr.post(`/patients/${id}/import/server`, { record: found.data.people[0].record }); expect(p.data?.items.length, JSON.stringify(p.json)).toBeGreaterThan(3)
  console.log(p.data.items.map((x: any) => `${x.kind}: ${x.substance ?? x.icd10 + ' ' + x.description ?? x.name} ${x.name ?? ''} ${x.dosage ?? ''}`).join('\n'))
  expect((await dr.post(`/patients/${id}/import`, { source: p.data.source, items: p.data.items.map(({ known: _, ...x }: any) => x) })).status).toBe(201)
}, 30_000)
