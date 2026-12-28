import type { Chart } from './interop'
import type { Row } from './http'
import { VITALS } from './rules'

/**
 * The patient summary as an openEHR composition (canonical JSON, reference model 1.0.4). Structure and names come from
 * the International Patient Summary template, see scripts/openehr-template.mjs. It holds no name, address or birth date:
 * who the patient is stays in our own database, the openEHR server only knows a random number.
 */
export const TEMPLATE_ID = 'Global Select patient summary v1'

type Node = Record<string, unknown>
const text = (value: unknown): Node => ({ _type: 'DV_TEXT', value: String(value) })
const code = (terminology: string, code_string: string): Node => ({ _type: 'CODE_PHRASE', terminology_id: { _type: 'TERMINOLOGY_ID', value: terminology }, code_string })
const coded = (value: string, at: string, terminology = 'local'): Node => ({ _type: 'DV_CODED_TEXT', value, defining_code: code(terminology, at) })
/** openEHR allows a plain date where the hour is not known. */
const time = (value: unknown): Node => ({ _type: 'DV_DATE_TIME', value: String(value) })
const quantity = (magnitude: number, units: string): Node => ({ _type: 'DV_QUANTITY', magnitude, units })
const el = (at: string, name: string, value: Node | null | undefined | false): Node | null => (value ? { _type: 'ELEMENT', name: text(name), archetype_node_id: at, value } : null)
const some = (...items: (Node | null | undefined | false)[]) => items.filter(Boolean) as Node[]
const root = (archetype: string): Node => ({ archetype_node_id: archetype, archetype_details: { _type: 'ARCHETYPED', archetype_id: { _type: 'ARCHETYPE_ID', value: archetype }, rm_version: '1.0.4' } })
const cluster = (at: string, name: string, ...items: (Node | null)[]): Node | null => {
  const kept = some(...items)
  return kept.length ? { _type: 'CLUSTER', name: text(name), ...(at.startsWith('openEHR') ? root(at) : { archetype_node_id: at }), items: kept } : null
}
const tree = (at: string, name: string, ...items: (Node | null | undefined | false)[]): Node => ({ _type: 'ITEM_TREE', name: text(name), archetype_node_id: at, items: some(...items) })

const LANGUAGE = code('ISO_639-1', 'en')
const entry = (type: string, archetype: string, name: string, more: Node): Node => ({
  _type: type, name: text(name), ...root(archetype), language: LANGUAGE, encoding: code('IANA_character-sets', 'UTF-8'), subject: { _type: 'PARTY_SELF' }, ...more,
})
const evaluation = (archetype: string, name: string, data: Node, protocol?: Node) => entry('EVALUATION', `openEHR-EHR-EVALUATION.${archetype}`, name, { data, ...(protocol ? { protocol } : {}) })
const action = (archetype: string, name: string, at: unknown, description: Node, state: [string, string]) =>
  entry('ACTION', `openEHR-EHR-ACTION.${archetype}`, name, { time: time(at), description, ism_transition: { _type: 'ISM_TRANSITION', current_state: coded(state[0], state[1], 'openehr') } })
const ACTIVE: [string, string] = ['active', '245'], COMPLETED: [string, string] = ['completed', '532']

const absence = (what: string, at: string) => evaluation('absence.v2', 'Absence of information', tree('at0001', 'Tree', el('at0002', 'Absence statement', text('No information about ' + what))), tree('at0003', 'Tree', el('at0004', 'Last updated', time(at))))
const section = (name: string, items: Node[]): Node => ({ _type: 'SECTION', name: text(name), ...root('openEHR-EHR-SECTION.adhoc.v1'), items })

/** Archetype, its name, then id and name of history, event, tree and element. */
type Vital = [archetype: string, name: string, history: [string, string], event: string, tree: [string, string], element: [string, string]]
const SINGLE: Record<string, Vital> = {
  weight: ['body_weight.v2', 'Body weight', ['at0002', 'history'], 'at0003', ['at0001', 'Simple'], ['at0004', 'Weight']],
  height: ['height.v2', 'Height/Length', ['at0001', 'history'], 'at0002', ['at0003', 'Simple'], ['at0004', 'Height/Length']],
  respiratoryRate: ['respiration.v2', 'Respiration', ['at0001', 'history'], 'at0002', ['at0003', 'List'], ['at0004', 'Rate']],
  heartRate: ['pulse.v2', 'Pulse/Heart beat', ['at0002', 'history'], 'at0003', ['at0001', 'structure'], ['at0004', 'Rate']],
  temperature: ['body_temperature.v2', 'Body temperature', ['at0002', 'History'], 'at0003', ['at0001', 'Tree'], ['at0004', 'Temperature']],
  spo2: ['pulse_oximetry.v1', 'Pulse oximetry', ['at0001', 'Event Series'], 'at0002', ['at0003', 'Tree'], ['at0006', 'SpO₂']],
}
const PRESSURE: Vital = ['blood_pressure.v2', 'Blood pressure', ['at0001', 'History'], 'at0006', ['at0003', 'blood pressure'], ['at0004', 'Systolic']]
const observation = ([archetype, name, history, event, t]: Vital, at: unknown, items: (Node | null)[]) => entry('OBSERVATION', `openEHR-EHR-OBSERVATION.${archetype}`, name, {
  data: { _type: 'HISTORY', name: text(history[1]), archetype_node_id: history[0], origin: time(at), events: [{ _type: 'POINT_EVENT', name: text('Any event'), archetype_node_id: event, time: time(at), data: tree(t[0], t[1], ...items) }] },
})

function vitals(observations: Row[]) {
  // The newest value of each kind: this is a summary, the full series stays in the chart.
  const newest = (key: string) => observations.filter((o) => o.category === 'vital' && o.code === VITALS[key].code && Number.isFinite(Number(o.value))).sort((a, b) => (a.recorded_at < b.recorded_at ? 1 : -1))[0]
  const items = Object.entries(SINGLE).flatMap(([key, v]) => {
    const o = newest(key)
    if (!o) return []
    const value = key === 'spo2' ? { _type: 'DV_PROPORTION', numerator: Number(o.value), denominator: 100, type: 2 } : quantity(Number(o.value), VITALS[key].unit)
    return [observation(v, o.recorded_at, [el(v[5][0], v[5][1], value)])]
  })
  const s = newest('systolic'), d = s && observations.find((o) => o.set_id === s.set_id && o.code === VITALS.diastolic.code)
  if (s) items.push(observation(PRESSURE, s.recorded_at, [el('at0004', 'Systolic', quantity(Number(s.value), 'mm[Hg]')), el('at0005', 'Diastolic', d && quantity(Number(d.value), 'mm[Hg]'))]))
  return items
}

const LAB: Vital = ['laboratory_test_result.v1', 'Laboratory test result', ['at0001', 'Event Series'], 'at0002', ['at0003', 'Tree'], ['at0005', 'Test name']]
const SEVERITY: Record<string, [string, string]> = { mild: ['Mild', 'at0093'], moderate: ['Moderate', 'at0092'], severe: ['Severe', 'at0090'] }

export function toOpenEhr(chart: Pick<Chart, 'facility' | 'patient' | 'allergies' | 'problems' | 'observations' | 'prescriptions' | 'outsideMedicines' | 'devices' | 'immunizations' | 'procedures'>, at: string): Node {
  const { facility, patient } = chart
  const medicines = chart.prescriptions.filter((x) => x.status === 'active').map((x) => action('medication.v1', 'Medication statement', x.prescribed_at, tree('at0017', 'Tree',
    el('at0020', 'Medication item', text(x.drug_name)),
    cluster('openEHR-EHR-CLUSTER.dosage.v1', 'Dosage', el('at0178', 'Dose description', text(x.dose)), cluster('openEHR-EHR-CLUSTER.timing_daily.v1', 'Timing - daily', el('at0027', 'Timing description', text(x.frequency)))),
    cluster('at0140', 'Administration details', el('at0147', 'Route', x.route && text(x.route))),
  ), ACTIVE)).concat(chart.outsideMedicines.map((x) => action('medication.v1', 'Medication statement', x.since ?? x.recorded_at, tree('at0017', 'Tree',
    el('at0020', 'Medication item', text(x.name)), cluster('openEHR-EHR-CLUSTER.dosage.v1', 'Dosage', el('at0178', 'Dose description', x.dosage && text(x.dosage))),
  ), ACTIVE)))
  const allergies = chart.allergies.map((x) => evaluation('adverse_reaction_risk.v1', 'Allergy Intolerance', tree('at0001', 'Tree',
    el('at0002', 'Substance', text(x.substance)),
    x.severity === 'severe' && el('at0101', 'Criticality', coded('High', 'at0103')),
    // The archetype wants the reaction by name before its severity.
    x.reaction && cluster('at0009', 'Reaction', el('at0011', 'Manifestation', text(x.reaction)), SEVERITY[x.severity] ? el('at0089', 'Severity', coded(...SEVERITY[x.severity])) : null),
    !x.reaction && x.severity !== 'unknown' && el('at0006', 'Comment', text(`Severity: ${x.severity}`)),
  ), tree('at0042', 'Tree', el('at0062', 'Last updated', time(x.recorded_at)))))
  const problems = chart.problems.map((x) => evaluation('problem_diagnosis.v1', 'Problem/Diagnosis', tree('at0001', 'structure',
    el('at0002', 'Problem/Diagnosis name', coded(x.description, x.icd10, 'ICD10')),
    el('at0077', 'Date/time of onset', x.onset_date && time(x.onset_date)),
    cluster('openEHR-EHR-CLUSTER.problem_qualifier.v1', 'Problem/Diagnosis qualifier', el('at0003', 'Active/Inactive?', x.status === 'active' ? coded('Active', 'at0026') : coded('Inactive', 'at0027'))),
  ), tree('at0032', 'Tree', el('at0070', 'Last updated', time(x.recorded_at)))))
  // The template knows only "active" for a dose given, openEHR's own word for "Dose administered".
  const vaccines = chart.immunizations.filter((x) => x.status === 'given').map((x) => action('medication.v1', 'Immunization statement', x.occurred_on, tree('at0017', 'Tree', el('at0020', 'Immunisation item', text(x.vaccine))), ACTIVE))
  const procedures = chart.procedures.map((x) => action('procedure.v1', 'Procedure', x.performed_on, tree('at0001', 'Tree', el('at0002', 'Procedure name', x.code && x.code_system !== 'none' ? coded(x.description, x.code, x.code_system.toUpperCase()) : text(x.description))), COMPLETED))
  const devices = chart.devices.map((x) => evaluation('device_summary.v0', 'Device use statement', tree('at0001', 'Tree', cluster('at0022', 'Device details', el('at0007', 'Device name', text(x.name)), el('at0012', 'Body site', x.body_site && text(x.body_site)),
    cluster('openEHR-EHR-CLUSTER.device.v1', 'Medical device', el('at0001', 'Device name', text(x.name)), el('at0004', 'Manufacturer', x.manufacturer && text(x.manufacturer)), el('at0020', 'Serial number', x.serial && text(x.serial)), el('at0006', 'Batch/Lot number', x.lot && text(x.lot)))))))
  const labs = chart.observations.filter((o) => o.category === 'lab').sort((a, b) => (a.recorded_at < b.recorded_at ? 1 : -1)).slice(0, 50).map((o) => observation(LAB, o.recorded_at, [
    el('at0005', 'Test name', o.code.startsWith('local:') ? text(o.label) : coded(o.label, o.code, 'LOINC')),
    cluster('openEHR-EHR-CLUSTER.laboratory_test_analyte.v1', 'Laboratory analyte result', el('at0024', 'Analyte name', text(o.label)),
      el('at0001', 'Analyte result', o.unit && String(o.value).trim() && Number.isFinite(Number(o.value)) ? quantity(Number(o.value), o.unit) : text([o.value, o.unit].filter(Boolean).join(' ')))),
    el('at0057', 'Interpretation', (o.ref_range || o.flag) && text([o.flag, o.ref_range && `reference ${o.ref_range}`].filter(Boolean).join(', '))),
  ]))
  const signs = vitals(chart.observations)
  const none = patient.allergy_status === 'none_known'
  const content = [
    section('Medication Summary', medicines.length ? medicines : [absence('medications', at)]),
    section('Allergies & Intolerances', allergies.length ? allergies : none ? [evaluation('exclusion_global.v1', 'Exclusion - global', tree('at0001', 'Tree', { _type: 'ELEMENT', name: coded('Global exclusion of adverse reactions', 'at0007'), archetype_node_id: 'at0002', value: text('No known allergies') }))] : [absence('allergies', at)]),
    section('Problem List', problems.length ? problems : [absence('current problems', at)]),
    ...([['Immunizations', vaccines], ['History of Procedures', procedures], ['Medical Devices', devices], ['Diagnostic Results', labs], ['Vital Signs', signs]] as [string, Node[]][]).filter(([, x]) => x.length).map(([name, x]) => section(name, x)),
  ]
  const archetype = 'openEHR-EHR-COMPOSITION.health_summary.v1', head = root(archetype)
  return {
    _type: 'COMPOSITION', name: text('International Patient Summary'), ...head, archetype_details: { ...(head.archetype_details as Node), template_id: { _type: 'TEMPLATE_ID', value: TEMPLATE_ID } },
    language: LANGUAGE, territory: code('ISO_3166-1', String(facility.country)), category: coded('event', '433', 'openehr'),
    composer: { _type: 'PARTY_IDENTIFIED', name: String(facility.name) },
    context: { _type: 'EVENT_CONTEXT', start_time: time(at), setting: coded('other care', '238', 'openehr'), health_care_facility: { _type: 'PARTY_IDENTIFIED', name: String(facility.name) } },
    content,
  }
}
