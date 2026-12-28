/**
 * FHIR R4 export and HL7 v2.5 message drafts.
 *
 * The HL7 drafts follow the base standard plus the NABIDH points DHA publishes
 * openly for identifiers and code systems. The full segment profile is behind
 * the NABIDH developer portal, so these messages must be validated there before
 * any connection is built.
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
  /** Taken by the patient, prescribed elsewhere. */
  outsideMedicines: Record<string, any>[]
  devices: Record<string, any>[]
  history: Record<string, any>[]
  immunizations: Record<string, any>[]
  procedures: Record<string, any>[]
  coverages: Record<string, any>[]
}

const ID_SYSTEMS: Record<string, { code: string; text: string }> = {
  emirates_id: { code: 'NI', text: 'Emirates ID' },
  egypt_national_id: { code: 'NI', text: 'Egyptian National ID' },
  passport: { code: 'PPN', text: 'Passport' },
  de_insurance_no: { code: 'SN', text: 'Krankenversichertennummer' },
  nhs_number: { code: 'NH', text: 'NHS number' },
}
const LOINC = 'http://loinc.org'
const CLASS: Record<string, [string, string]> = {
  outpatient: ['AMB', 'ambulatory'], follow_up: ['AMB', 'ambulatory'], procedure: ['AMB', 'ambulatory'],
  telehealth: ['VR', 'virtual'], inpatient: ['IMP', 'inpatient encounter'],
}
const PROCEDURE_SYSTEMS: Record<string, string> = {
  cpt: 'http://www.ama-assn.org/go/cpt', cdt: 'http://www.ada.org/cdt', ops: 'http://fhir.de/CodeSystem/bfarm/ops',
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
    ...c.outsideMedicines.map((m) => drop({
      resourceType: 'MedicationStatement', id: m.id, subject, status: 'active', effectivePeriod: m.since ? { start: m.since } : undefined, dateAsserted: m.recorded_at,
      medicationCodeableConcept: { text: m.name }, dosage: m.dosage ? [{ text: m.dosage }] : undefined, informationSource: m.source ? { display: m.source } : undefined,
    })),
    ...c.devices.map((d) => drop({
      resourceType: 'Device', id: d.id, patient: subject, manufacturer: d.manufacturer, lotNumber: d.lot, serialNumber: d.serial,
      deviceName: [{ name: d.name, type: 'user-friendly-name' }], udiCarrier: d.udi ? [{ carrierHRF: d.udi }] : undefined,
    })),
    ...c.history.map((x) => (x.kind === 'family'
      ? {
          resourceType: 'FamilyMemberHistory', id: x.id, status: 'completed', patient: subject, date: x.recorded_at, relationship: { text: x.topic },
          condition: [{ code: drop({ coding: x.icd10 ? [{ system: 'http://hl7.org/fhir/sid/icd-10-cm', code: x.icd10 }] : undefined, text: x.detail }) }],
        }
      : {
          resourceType: 'Observation', id: x.id, status: 'final', subject, effectiveDateTime: x.recorded_at,
          category: cat('http://terminology.hl7.org/CodeSystem/observation-category', 'social-history'), code: { text: x.topic }, valueString: x.detail,
        })),
    ...c.immunizations.map((v) => drop({
      resourceType: 'Immunization', id: v.id, status: v.status === 'given' ? 'completed' : 'not-done', patient: subject, encounter: enc(v.encounter_id), occurrenceDateTime: v.occurred_on,
      vaccineCode: drop({ coding: v.cvx ? [{ system: 'http://hl7.org/fhir/sid/cvx', code: v.cvx }] : undefined, text: v.vaccine }), primarySource: !!v.given_here,
      statusReason: v.status === 'refused' ? { text: 'Refused' } : undefined, lotNumber: v.lot, manufacturer: v.manufacturer ? { display: v.manufacturer } : undefined, site: v.body_site ? { text: v.body_site } : undefined,
    })),
    ...c.procedures.map((x) => drop({
      resourceType: 'Procedure', id: x.id, status: 'completed', subject, encounter: enc(x.encounter_id), performedDateTime: x.performed_on,
      code: drop({ coding: x.code ? [{ system: PROCEDURE_SYSTEMS[x.code_system], code: x.code }] : undefined, text: x.description }),
      performer: x.performer ? [{ actor: { display: x.performer } }] : undefined,
    })),
    ...c.coverages.map((v) => drop({
      resourceType: 'Coverage', id: v.id, status: 'active', beneficiary: subject, payor: [{ display: v.payer }], subscriberId: v.member_no,
      period: v.valid_from || v.valid_to ? drop({ start: v.valid_from, end: v.valid_to }) : undefined,
      class: v.plan ? [{ type: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/coverage-class', code: 'plan' }] }, value: v.plan }] : undefined,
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

export type Hl7Event = 'ADT^A04' | 'ADT^A03' | 'ORU^R01' | 'VXU^V04'

export function toHl7(
  event: Hl7Event,
  c: Pick<Chart, 'facility' | 'patient' | 'identifiers' | 'allergies' | 'problems' | 'observations' | 'procedures' | 'coverages'> & { immunization?: Record<string, any> },
  encounter: Record<string, any> | null,
  clinician: Record<string, any> | null,
  controlId: string,
): { payload: string; issues: string[] } {
  const { patient: p, facility: f } = c
  const now = ts(new Date().toISOString())
  const id = (t: string) => c.identifiers.find((i) => i.type === t)?.value
  const emirates = id('emirates_id'), passport = id('passport')
  // Staff names are one field here: the last word is taken as the surname.
  const words = String(clinician?.name ?? '').replace(/^(dr|prof)\.?\s+/i, '').trim().split(/\s+/)
  const surname = words.pop()
  const doctor = clinician ? `${x(clinician.license_no)}^${x(surname)}^${x(words.join(' '))}^^^^^^SHERYAN` : ''
  const site = x(f.license_no)

  const issues: string[] = []
  const need = (ok: unknown, what: string) => { if (!ok) issues.push(what) }
  need(emirates || passport, 'Emirates ID (or passport if the patient has none)')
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
  if (type === 'ADT') out.push(segment('EVN', { 1: trigger, 2: now, 7: site }))
  out.push(segment('PID', {
    1: '1',
    // The Emirates ID has its own field; a passport travels as a second identifier.
    3: `${x(p.mrn)}^^^${site}^MRN${passport ? `~${x(passport)}^^^GOVERNMENT^PPN` : ''}`,
    5: `${x(p.family_name)}^${x(p.given_name)}^${x(p.middle_name)}`,
    7: day(p.birth_date),
    8: ({ male: 'M', female: 'F', other: 'O', unknown: 'U' } as Record<string, string>)[p.sex],
    11: x(p.address),
    13: x(p.phone),
    15: x(p.language),
    19: x(emirates),
    28: x(p.nationality),
  }))
  out.push(segment('PV1', {
    1: '1',
    2: encounter?.type === 'inpatient' ? 'I' : 'O',
    7: doctor,
    19: encounter ? `${x(encounter.id)}^^^${site}` : '',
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
    c.procedures.forEach((d, i) => {
      if (!d.code || d.code_system === 'ops') issues.push(`CPT or CDT code for ${d.description}`)
      out.push(segment('PR1', { 1: String(i + 1), 3: `${x(d.code)}^${x(d.description)}^${d.code ? { cpt: 'C4', cdt: 'CDT', ops: 'L' }[d.code_system as 'cpt'] : ''}`, 5: day(d.performed_on) }))
    })
    c.coverages.forEach((v, i) => out.push(segment('IN1', {
      1: String(i + 1), 2: x(v.plan), 3: x(v.payer_code), 4: x(v.payer), 12: day(v.valid_from ?? ''), 13: day(v.valid_to ?? ''), 36: x(v.member_no),
    })))
  } else if (c.immunization) {
    const v = c.immunization
    need(v.cvx, `CVX code for ${v.vaccine}`)
    out.push(segment('ORC', { 1: 'RE', 3: x(v.id) }))
    out.push(segment('RXA', {
      1: '0', 2: '1', 3: day(v.occurred_on), 4: day(v.occurred_on), 5: `${x(v.cvx)}^${x(v.vaccine)}^CVX`, 6: '999',
      9: v.given_here ? '00^New immunization record^NIP001' : '01^Historical information^NIP001', 15: x(v.lot), 17: v.manufacturer ? `^${x(v.manufacturer)}` : '',
      20: v.status === 'given' ? 'CP' : 'RE',
    }))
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
