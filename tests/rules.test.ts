import { describe, expect, it } from 'vitest'
import { toHl7 } from '../src/ehr/interop'
import { ageOn, checkPrescription, findDrug, isDate, isIcd10, isProcedureCode, news2, normaliseIdentifier } from '../src/ehr/rules'
import { MEDICATIONS_DATABASE, checkDrugInteractions } from '../src/services/drug-interactions'

const well = { respiratoryRate: 16, spo2: 98, onOxygen: false, systolic: 120, heartRate: 70, consciousness: 'alert' as const, temperature: 37 }

describe('NEWS2 against the published chart', () => {
  it.each([
    [{}, 0, 'low'],
    [{ respiratoryRate: 8 }, 3, 'low-medium'], [{ respiratoryRate: 9 }, 1, 'low'], [{ respiratoryRate: 11 }, 1, 'low'], [{ respiratoryRate: 12 }, 0, 'low'],
    [{ respiratoryRate: 20 }, 0, 'low'], [{ respiratoryRate: 21 }, 2, 'low'], [{ respiratoryRate: 24 }, 2, 'low'], [{ respiratoryRate: 25 }, 3, 'low-medium'],
    [{ spo2: 91 }, 3, 'low-medium'], [{ spo2: 92 }, 2, 'low'], [{ spo2: 94 }, 1, 'low'], [{ spo2: 96 }, 0, 'low'], [{ onOxygen: true }, 2, 'low'],
    [{ systolic: 90 }, 3, 'low-medium'], [{ systolic: 91 }, 2, 'low'], [{ systolic: 101 }, 1, 'low'], [{ systolic: 111 }, 0, 'low'], [{ systolic: 219 }, 0, 'low'], [{ systolic: 220 }, 3, 'low-medium'],
    [{ heartRate: 40 }, 3, 'low-medium'], [{ heartRate: 41 }, 1, 'low'], [{ heartRate: 51 }, 0, 'low'], [{ heartRate: 91 }, 1, 'low'], [{ heartRate: 111 }, 2, 'low'], [{ heartRate: 131 }, 3, 'low-medium'],
    [{ consciousness: 'confused' as const }, 3, 'low-medium'],
    [{ temperature: 35 }, 3, 'low-medium'], [{ temperature: 35.1 }, 1, 'low'], [{ temperature: 36.1 }, 0, 'low'], [{ temperature: 38 }, 0, 'low'], [{ temperature: 38.1 }, 1, 'low'], [{ temperature: 39.1 }, 2, 'low'],
    [{ respiratoryRate: 22, heartRate: 112, temperature: 38.5 }, 5, 'medium'],
    [{ respiratoryRate: 26, heartRate: 112, onOxygen: true }, 7, 'high'],
  ])('%o scores %i (%s)', (change, score, risk) => expect(news2({ ...well, ...change })).toEqual({ score, risk }))
})

describe('drug interactions', () => {
  it('does not depend on the order of the drugs', () => {
    const ids = Object.keys(MEDICATIONS_DATABASE)
    for (const a of ids) for (const b of ids) if (a !== b) expect(checkDrugInteractions([a, b]).map((x) => x.severity), `${a} + ${b}`).toEqual(checkDrugInteractions([b, a]).map((x) => x.severity))
  })
  it('matches class names such as "nsaids" and "opioids"', () => {
    expect(checkDrugInteractions(['lisinopril', 'ibuprofen'])).toHaveLength(1)
    expect(checkDrugInteractions(['alprazolam', 'tramadol'])[0].severity).toBe('major')
    expect(checkDrugInteractions(['warfarin', 'ibuprofen'])).toHaveLength(1)
  })
  it('does not invent an interaction', () => expect(checkDrugInteractions(['omeprazole', 'acetaminophen'])).toEqual([]))
})

describe('prescription check', () => {
  const ctx = { controlled: false, allergyStatus: 'none_known', allergies: [], activeDrugs: [], telehealth: false, country: 'AE' }
  const kinds = (c: object, drugName: string) => checkPrescription({ ...ctx, ...c, drugName }).alerts.map((a) => `${a.kind}:${a.level}`)
  it('recognises names with a strength and brand names', () => {
    expect(findDrug('Aspirin 100 mg')?.id).toBe('aspirin'); expect(findDrug('Zestril')?.id).toBe('lisinopril'); expect(findDrug('Aspirinoid')).toBeNull()
  })
  it('finds an allergy through the drug class', () => {
    expect(kinds({ allergyStatus: 'recorded', allergies: [{ substance: 'Penicillin' }] }, 'Amoxicillin 500 mg')).toContain('allergy:override')
    expect(kinds({ allergyStatus: 'recorded', allergies: [{ substance: 'Ibuprofen' }] }, 'Aspirin')).toContain('allergy:override')
    expect(kinds({ allergyStatus: 'recorded', allergies: [{ substance: 'Latex' }] }, 'Omeprazole')).toEqual([])
  })
  it('says so when a drug is not in the database', () => {
    expect(kinds({}, 'Enoxaparin 40 mg')).toEqual(['not_covered:info'])
    expect(kinds({ activeDrugs: [{ drug_name: 'Enoxaparin' }] }, 'Aspirin')).toEqual(['not_covered:info'])
  })
  it('blocks controlled medicines by telehealth in the UAE', () => {
    expect(kinds({ telehealth: true }, 'Tramadol 50 mg')).toContain('controlled_telehealth:block')
    expect(kinds({ telehealth: true, country: 'EG' }, 'Tramadol 50 mg')).toContain('controlled_telehealth:override')
    expect(kinds({ telehealth: true, controlled: true }, 'Morphine')).toContain('controlled_telehealth:block')
  })
  it('flags duplicates and unknown allergy status', () => {
    expect(kinds({ activeDrugs: [{ drug_name: 'Ecotrin' }] }, 'Aspirin 100')).toEqual(['duplicate:override'])
    expect(kinds({ allergyStatus: 'unknown' }, 'Omeprazole')).toEqual(['allergy_status_unknown:override'])
  })
})

describe('formats', () => {
  it('identifiers', () => {
    expect(normaliseIdentifier('emirates_id', '784-1980-1234567-1')).toBe('784198012345671')
    expect(normaliseIdentifier('emirates_id', '111-1111-1111111-1')).toBeNull()
    expect(normaliseIdentifier('egypt_national_id', '28005101234567')).toBe('28005101234567')
    expect(normaliseIdentifier('de_insurance_no', 'a123456789')).toBe('A123456789')
  })
  it('dates and codes', () => {
    expect(isDate('2024-02-29')).toBe(true); expect(isDate('2023-02-29')).toBe(false)
    expect(isIcd10('E66.01')).toBe(true); expect(isIcd10('Z98.84')).toBe(true); expect(isIcd10('obesity')).toBe(false)
    expect(ageOn('2010-12-27', '2026-12-26')).toBe(15); expect(ageOn('2010-12-26', '2026-12-26')).toBe(16)
  })
  it('procedure codes by system', () => {
    expect(isProcedureCode('cpt', '43775')).toBe(true); expect(isProcedureCode('cdt', 'D2740')).toBe(true); expect(isProcedureCode('ops', '5-434.51')).toBe(true)
    expect(isProcedureCode('cpt', 'sleeve')).toBe(false); expect(isProcedureCode('cpt', null)).toBe(false); expect(isProcedureCode('none', '43775')).toBe(false); expect(isProcedureCode('none', null)).toBe(true)
  })
  it('HL7 text cannot inject segments or fields', () => {
    const patient = { mrn: '1', family_name: 'A|B^C', given_name: 'X\rOBX|1', birth_date: '1980-01-01', sex: 'female', address: 'a&b~c\\d' }
    const { payload, issues } = toHl7('ADT^A04', { facility: { country: 'AE' }, patient, identifiers: [{ type: 'emirates_id', value: '784198012345671' }], allergies: [], problems: [], observations: [], procedures: [], coverages: [] }, null, null, 'id')
    const lines = payload.trimEnd().split('\r')
    expect(lines.map((l) => l.slice(0, 3))).toEqual(['MSH', 'EVN', 'PID', 'PV1'])
    const pid = lines[2].split('|')
    expect(pid[5]).toBe('A\\F\\B\\S\\C^X\\.br\\OBX\\F\\1^'); expect(pid[7]).toBe('19800101'); expect(pid[19]).toBe('784198012345671')
    expect(lines[0].split('|')[8]).toBe('ADT^A04'); expect(lines[0].split('|')[11]).toBe('2.5')
    expect(issues).toContain('Mobile number'); expect(issues.join()).not.toContain('Emirates')
  })
})
