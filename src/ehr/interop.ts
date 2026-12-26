/**
 * FHIR R4 export and HL7 v2.5 message drafts.
 *
 * The HL7 drafts follow the base standard plus the NABIDH points DHA publishes
 * openly (Emirates ID in PID-19, ICD-10-CM in DG1-3, LOINC in OBX-3). The full
 * segment profile is behind the NABIDH developer portal, so these messages must
 * be validated there before any connection is built.
 */

export interface Chart {
  facility: Record<string, any>
  patient: Record<string, any>
  identifiers: Record<string, any>[]
  allergies: Record<string, any>[]
  problems: Record<string, any>[]
  encounters: Record<string, any>[]
  observations: Record<string, any>[]
  prescriptions: Record<string, any>[]
  devices: Record<string, any>[]
}

const ID_SYSTEMS: Record<string, { code: string; text: string }> = {
  emirates_id: { code: 'NI', text: 'Emirates ID' },
  egypt_national_id: { code: 'NI', text: 'Egyptian National ID' },
  passport: { code: 'PPN', text: 'Passport' },
  de_insurance_no: { code: 'SN', text: 'Krankenversichertennummer' },
}
const LOINC = 'http://loinc.org'
const CLASS: Record<string, [string, string]> = {
  outpatient: ['AMB', 'ambulatory'], follow_up: ['AMB', 'ambulatory'], procedure: ['AMB', 'ambulatory'],
  telehealth: ['VR', 'virtual'], inpatient: ['IMP', 'inpatient encounter'],
}
const drop = (o: Record<string, any>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null))

export function toFhir(c: Chart) {
  const p = c.patient
  const subject = { reference: `Patient/${p.id}` }
  const cat = (system: string, code: string) => [{ coding: [{ system, code }] }]
  const enc = (id: string | null) => (id ? { reference: `Encounter/${id}` } : undefined)

  const resources: Record<string, any>[] = [
    drop({
      resourceType: 'Patient',
      id: p.id,
      identifier: [
        { type: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v2-0203', code: 'MR' }] }, value: p.mrn, assigner: { display: c.facility.name } },
        ...c.identifiers.map((i) => ({
          type: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v2-0203', code: ID_SYSTEMS[i.type].code }], text: ID_SYSTEMS[i.type].text },
          value: i.value,
        })),
      ],
      name: [{ use: 'official', family: p.family_name, given: [p.given_name, p.middle_name].filter(Boolean) }],
      gender: p.sex,
      birthDate: p.birth_date,
      telecom: [p.phone && { system: 'phone', value: p.phone }, p.email && { system: 'email', value: p.email }].filter(Boolean),
      address: p.address ? [{ text: p.address }] : undefined,
      communication: [{ language: { coding: [{ system: 'urn:ietf:bcp:47', code: p.language }] }, preferred: true }],
    }),
    ...c.encounters.map((e) => drop({
      resourceType: 'Encounter', id: e.id, status: e.status === 'open' ? 'in-progress' : 'finished',
      class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: CLASS[e.type][0], display: CLASS[e.type][1] },
      subject, reasonCode: [{ text: e.reason }], period: drop({ start: e.started_at, end: e.ended_at }),
    })),
    ...(p.allergy_status === 'none_known'
      ? [{
          resourceType: 'AllergyIntolerance', id: `${p.id}-nka`, patient: subject,
          clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical', code: 'active' }] },
          code: { coding: [{ system: 'http://snomed.info/sct', code: '716186003', display: 'No known allergy' }] },
        }]
      : []),
    ...c.allergies.map((a) => drop({
      resourceType: 'AllergyIntolerance', id: a.id, patient: subject, recordedDate: a.recorded_at,
      clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical', code: 'active' }] },
      code: { text: a.substance },
      reaction: a.reaction ? [drop({ manifestation: [{ text: a.reaction }], severity: a.severity === 'unknown' ? undefined : a.severity })] : undefined,
    })),
    ...c.problems.map((d) => drop({
      resourceType: 'Condition', id: d.id, subject, encounter: enc(d.encounter_id), onsetDateTime: d.onset_date, recordedDate: d.recorded_at,
      clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: d.status }] },
      code: { coding: [{ system: 'http://hl7.org/fhir/sid/icd-10-cm', code: d.icd10 }], text: d.description },
    })),
    ...c.observations.map((o) => {
      const n = Number(o.value)
      const numeric = o.value.trim() !== '' && Number.isFinite(n)
      return drop({
        resourceType: 'Observation', id: o.id, status: 'final', subject, encounter: enc(o.encounter_id), effectiveDateTime: o.recorded_at,
        category: cat('http://terminology.hl7.org/CodeSystem/observation-category', o.category === 'vital' ? 'vital-signs' : 'laboratory'),
        code: drop({ coding: o.code.startsWith('local:') ? undefined : [{ system: LOINC, code: o.code }], text: o.label }),
        valueQuantity: numeric ? drop({ value: n, unit: o.unit }) : undefined,
        valueString: numeric ? undefined : o.value,
        referenceRange: o.ref_range ? [{ text: o.ref_range }] : undefined,
      })
    }),
    ...c.prescriptions.map((m) => drop({
      resourceType: 'MedicationRequest', id: m.id, subject, intent: 'order', status: m.status, encounter: enc(m.encounter_id), authoredOn: m.prescribed_at,
      medicationCodeableConcept: { text: m.drug_name },
      dosageInstruction: [{ text: [m.dose, m.route, m.frequency, m.duration_days && `${m.duration_days} days`, m.instructions].filter(Boolean).join(', ') }],
    })),
    ...c.devices.map((d) => drop({
      resourceType: 'Device', id: d.id, patient: subject, manufacturer: d.manufacturer, lotNumber: d.lot, serialNumber: d.serial,
      deviceName: [{ name: d.name, type: 'user-friendly-name' }], udiCarrier: d.udi ? [{ carrierHRF: d.udi }] : undefined,
    })),
  ]
  return {
    resourceType: 'Bundle',
    type: 'collection',
    timestamp: new Date().toISOString(),
    entry: resources.map((resource) => ({ fullUrl: `urn:uuid:${resource.id}`, resource })),
  }
}

// --- HL7 v2 -------------------------------------------------------------------

export const hl7Escape = (v: unknown): string =>
  String(v ?? '')
    .replace(/\\/g, '\\E\\').replace(/\|/g, '\\F\\').replace(/\^/g, '\\S\\')
    .replace(/&/g, '\\T\\').replace(/~/g, '\\R\\').replace(/\r\n|\r|\n/g, '\\.br\\')

const x = hl7Escape
const ts = (iso: string) => iso.replace(/[-:T]/g, '').slice(0, 14)
const day = (d: string) => d.replace(/-/g, '')
/** Builds a segment from {fieldNumber: value}; values are already escaped. */
function segment(name: string, fields: Record<number, string>): string {
  const last = Math.max(...Object.keys(fields).map(Number))
  return [name, ...Array.from({ length: last }, (_, i) => fields[i + 1] ?? '')].join('|')
}

export type Hl7Event = 'ADT^A04' | 'ADT^A03' | 'ORU^R01'

export function toHl7(
  event: Hl7Event,
  c: Pick<Chart, 'facility' | 'patient' | 'identifiers' | 'allergies' | 'problems' | 'observations'>,
  encounter: Record<string, any> | null,
  clinician: Record<string, any> | null,
  controlId: string,
): { payload: string; issues: string[] } {
  const { patient: p, facility: f } = c
  const now = ts(new Date().toISOString())
  const id = (t: string) => c.identifiers.find((i) => i.type === t)?.value
  const national = id('emirates_id') ?? id('passport')
  const doctor = clinician ? `${x(clinician.license_no)}^${x(clinician.name)}` : ''

  const issues: string[] = []
  const need = (ok: unknown, what: string) => { if (!ok) issues.push(what) }
  need(national, 'Emirates ID (or passport if the patient has none)')
  need(p.phone, 'Mobile number')
  need(p.nationality, 'Nationality')
  need(p.address, 'Address')
  need(f.license_no, 'Facility licence number')
  need(clinician?.license_no, 'Clinician licence number')

  // MSH-1 is the separator itself, so MSH fields are written out by hand.
  const [type, trigger] = event.split('^')
  const out = [
    `MSH|^~\\&|SELECTCAREOS|${x(f.license_no)}|NABIDH|DHA|${now}||${type}^${trigger}|${x(controlId)}|T|2.5|||||${x(f.country)}|UNICODE UTF-8`,
  ]
  if (type === 'ADT') out.push(segment('EVN', { 1: trigger, 2: now }))
  out.push(segment('PID', {
    1: '1',
    3: `${x(p.mrn)}^^^${x(f.license_no)}^MR`,
    5: `${x(p.family_name)}^${x(p.given_name)}^${x(p.middle_name)}`,
    7: day(p.birth_date),
    8: ({ male: 'M', female: 'F', other: 'O', unknown: 'U' } as Record<string, string>)[p.sex],
    11: x(p.address),
    13: x(p.phone),
    15: x(p.language),
    19: x(national),
    28: x(p.nationality),
  }))
  out.push(segment('PV1', {
    1: '1',
    2: encounter?.type === 'inpatient' ? 'I' : 'O',
    7: doctor,
    19: x(encounter?.id),
    44: encounter ? ts(encounter.started_at) : '',
    45: encounter?.ended_at ? ts(encounter.ended_at) : '',
  }))
  if (type === 'ADT') {
    c.allergies.forEach((a, i) => out.push(segment('AL1', {
      1: String(i + 1), 3: `^${x(a.substance)}`,
      4: ({ severe: 'SV', moderate: 'MO', mild: 'MI', unknown: 'U' } as Record<string, string>)[a.severity], 5: x(a.reaction),
    })))
    c.problems.filter((d) => d.status === 'active').forEach((d, i) => out.push(segment('DG1', {
      1: String(i + 1), 3: `${x(d.icd10)}^${x(d.description)}^I10`, 5: ts(d.recorded_at), 6: 'W',
    })))
  } else {
    const at = ts(c.observations[0]?.recorded_at ?? new Date().toISOString())
    out.push(segment('OBR', { 1: '1', 3: x(controlId), 4: c.observations[0]?.category === 'lab' ? '^Laboratory result' : '^Vital signs', 7: at, 16: doctor, 25: 'F' }))
    c.observations.forEach((o, i) => {
      const numeric = o.value.trim() !== '' && Number.isFinite(Number(o.value))
      const local = o.code.startsWith('local:')
      if (local && o.category === 'lab') issues.push(`LOINC code for ${o.label}`)
      out.push(segment('OBX', {
        1: String(i + 1), 2: numeric ? 'NM' : 'ST', 3: `${x(local ? o.code.slice(6) : o.code)}^${x(o.label)}^${local ? 'L' : 'LN'}`,
        5: x(o.value), 6: x(o.unit), 7: x(o.ref_range),
        8: ({ low: 'L', high: 'H', critical: 'AA', abnormal: 'A' } as Record<string, string>)[o.flag] ?? '',
        11: 'F', 14: at,
      }))
    })
  }
  return { payload: out.join('\r') + '\r', issues }
}
