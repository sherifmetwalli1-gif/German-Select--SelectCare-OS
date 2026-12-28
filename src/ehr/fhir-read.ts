import type { Row } from './http'
import { isIcd10, isProcedureCode } from './rules'

/**
 * Reads allergies, diagnoses, medicines, vaccinations and procedures out of a FHIR R4 bundle, for example an export
 * from OpenEMR or an International Patient Summary. The result is only a proposal: a person ticks what goes into the record.
 */
export interface Proposal {
  kind: 'allergy' | 'problem' | 'medicine' | 'immunization' | 'procedure'
  substance?: string; reaction?: string | null; severity?: string
  icd10?: string | null; description?: string; onsetDate?: string | null; status?: 'active' | 'resolved'
  name?: string; dosage?: string | null; since?: string | null
  vaccine?: string; cvx?: string | null; occurredOn?: string | null; lot?: string | null
  performedOn?: string | null; codeSystem?: string; code?: string | null
}
export interface Reading { patient: { family: string; given: string; birthDate: string | null } | null; items: Proposal[]; left: number }

const list = (x: unknown): any[] => (Array.isArray(x) ? x : x && typeof x === 'object' ? [x] : [])
const str = (x: unknown, max = 200): string | null => (typeof x === 'string' && x.trim() ? x.replace(/\s+/g, ' ').trim().slice(0, max) : null)
const day = (x: unknown): string | null => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x) && !Number.isNaN(Date.parse(x.slice(0, 10))) ? x.slice(0, 10) : null)
const label = (c: any, max = 200): string | null => str(c?.text, max) ?? str(list(c?.coding).find((x) => str(x?.display))?.display, max)
const codeOf = (c: any): string => String(list(c?.coding)[0]?.code ?? '').toLowerCase()
/** ICD-10 comes under many names: hl7.org/fhir/sid/icd-10-cm, fhir.de/…/icd-10-gm, or just its number in OpenEMR. */
const isIcdSystem = (s: unknown) => /icd-?10(?!-?pcs)|2\.16\.840\.1\.113883\.6\.(?:90|3)$|1\.2\.276\.0\.76\.5\.\d+$/i.test(String(s ?? ''))
/** "No known allergies" as a code. It says nothing new worth taking over, and must never become an allergy. */
const NOTHING = /^(716186003|409137002|429625007|428607008|160245001|787481004|787480003|no-known-.*|no-.*-info)$/

export class NotReadable extends Error {}

export function readFhir(bundle: any): Reading {
  if (!bundle || typeof bundle !== 'object' || bundle.resourceType !== 'Bundle') throw new NotReadable('This is not a FHIR bundle.')
  const entries = list(bundle.entry), all = entries.map((e) => e?.resource).filter((r) => r && typeof r === 'object')
  const patients = all.filter((r) => r.resourceType === 'Patient')
  if (patients.length > 1) throw new NotReadable('This file holds several patients. Export one patient only.')
  const person = patients[0], names = list(person?.name), name = names.find((n) => n?.use === 'official') ?? names[0]
  const byRef = new Map<string, any>()
  for (const e of entries) if (e?.resource) { if (e.fullUrl) byRef.set(String(e.fullUrl), e.resource); byRef.set(`${e.resource.resourceType}/${e.resource.id}`, e.resource) }
  const drug = (r: any) => {
    if (r.medicationCodeableConcept) return label(r.medicationCodeableConcept)
    const ref = String(r.medicationReference?.reference ?? ''), m = ref.startsWith('#') ? list(r.contained).find((x) => '#' + x?.id === ref) : byRef.get(ref) ?? byRef.get(ref.split('/').slice(-2).join('/'))
    return label(m?.code) ?? str(r.medicationReference?.display)
  }
  const items: Proposal[] = [], seen = new Set<string>()
  let left = 0
  const add = (p: Proposal | null) => { const key = JSON.stringify(p); if (!p) left++; else if (!seen.has(key)) { seen.add(key); items.push(p) } }

  for (const r of all) {
    const wrong = ['refuted', 'entered-in-error'].includes(codeOf(r.verificationStatus)) || r.status === 'entered-in-error', state = codeOf(r.clinicalStatus)
    if (r.resourceType === 'AllergyIntolerance') {
      const substance = label(r.code)
      if (NOTHING.test(codeOf(r.code))) continue
      if (wrong || !substance || ['inactive', 'resolved'].includes(state)) { left++; continue }
      const reactions = list(r.reaction), grade = ['severe', 'moderate', 'mild'].find((s) => reactions.some((x) => x?.severity === s))
      add({ kind: 'allergy', substance, reaction: str(reactions.flatMap((x) => list(x?.manifestation)).map((m) => label(m)).filter(Boolean).join(', ')), severity: grade ?? (r.criticality === 'high' ? 'severe' : 'unknown') })
    } else if (r.resourceType === 'Condition') {
      if (NOTHING.test(codeOf(r.code))) continue
      const codings = list(r.code?.coding), icd = codings.map((x) => (isIcdSystem(x?.system) ? String(x.code ?? '').toUpperCase().trim() : '')).find(isIcd10) ?? null, description = label(r.code, 300) ?? icd
      // A diagnosis without ICD-10 is still offered: the person adds the code.
      add(wrong || !description ? null : { kind: 'problem', icd10: icd, description, onsetDate: day(r.onsetDateTime ?? r.onsetPeriod?.start), status: ['inactive', 'remission', 'resolved'].includes(state) ? 'resolved' : 'active' })
    } else if (r.resourceType === 'MedicationStatement' || r.resourceType === 'MedicationRequest') {
      if (NOTHING.test(codeOf(r.medicationCodeableConcept))) continue
      const n = drug(r), dose = list(r.dosage ?? r.dosageInstruction)[0]
      const amount = dose?.doseAndRate?.[0]?.doseQuantity
      add(wrong || !n || !['active', 'unknown', undefined].includes(r.status) ? null
        : { kind: 'medicine', name: n, dosage: str(dose?.text) ?? str([amount?.value, amount?.unit, label(dose?.route), str(dose?.timing?.code?.text)].filter(Boolean).join(' ')), since: day(r.effectivePeriod?.start ?? r.effectiveDateTime ?? r.authoredOn) })
    } else if (r.resourceType === 'Immunization') {
      const cvx = list(r.vaccineCode?.coding).find((x) => /cvx|2\.16\.840\.1\.113883\.12\.292/.test(String(x?.system)))?.code
      const vaccine = label(r.vaccineCode)
      add(wrong || r.status !== 'completed' || !vaccine ? null : { kind: 'immunization', vaccine, cvx: /^\d{1,3}$/.test(cvx ?? '') ? cvx : null, occurredOn: day(r.occurrenceDateTime), lot: str(r.lotNumber, 80) })
    } else if (r.resourceType === 'Procedure') {
      if (NOTHING.test(codeOf(r.code))) continue
      const ops = list(r.code?.coding).find((x) => /\/ops|1\.2\.276\.0\.76\.5\.|cpt/i.test(String(x?.system))), system = /cpt/i.test(String(ops?.system)) ? 'cpt' : 'ops', code = String(ops?.code ?? '').toUpperCase(), good = !!ops && isProcedureCode(system as any, code)
      const description = label(r.code, 300)
      add(wrong || r.status !== 'completed' || !description ? null : { kind: 'procedure', description, performedOn: day(r.performedDateTime ?? r.performedPeriod?.start), codeSystem: good ? system : 'none', code: good ? code : null })
    }
    if (items.length > 300) throw new NotReadable('This file holds more than 300 entries.')
  }
  return { patient: person ? { family: str(name?.family) ?? '', given: str((Array.isArray(name?.given) ? name.given : []).filter((x: unknown) => typeof x === 'string').join(' ')) ?? '', birthDate: day(person.birthDate) } : null, items, left }
}

const same = (a: unknown, b: unknown) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase()
/** Is this already in the chart? */
export function known(p: Proposal, chart: Record<'allergies' | 'problems' | 'immunizations' | 'procedures' | 'outsideMedicines' | 'prescriptions', Row[]>): boolean {
  if (p.kind === 'allergy') return chart.allergies.some((x) => same(x.substance, p.substance))
  if (p.kind === 'problem') return chart.problems.some((x) => (p.icd10 ? same(x.icd10, p.icd10) : same(x.description, p.description)))
  if (p.kind === 'medicine') return chart.outsideMedicines.some((x) => same(x.name, p.name)) || chart.prescriptions.some((x) => x.status === 'active' && same(x.drug_name, p.name))
  if (p.kind === 'immunization') return chart.immunizations.some((x) => same(x.vaccine, p.vaccine) && x.occurred_on === p.occurredOn)
  return chart.procedures.some((x) => same(x.description, p.description) && x.performed_on === p.performedOn)
}
