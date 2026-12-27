/**
 * Clinical and validation rules. Pure functions, no I/O.
 */
import { MEDICATIONS_DATABASE, checkDrugInteractions, type Medication } from '../services/drug-interactions'

export type Role = 'admin' | 'physician' | 'nurse' | 'reception' | 'auditor'

export type Permission =
  | 'patient:read' | 'patient:write'
  | 'clinical:read' | 'clinical:write'
  | 'prescribe' | 'order'
  | 'break_glass' | 'staff:manage' | 'audit:read' | 'audit:review' | 'hie:read'
  // Invoices name diagnoses and treatments, so only clinical roles write and read them. The desk sees amounts and takes payments.
  | 'billing:write' | 'billing:pay' | 'billing:setup' | 'billing:totals'

const PERMISSIONS: Record<Role, Permission[]> = {
  // Admins run the system. They do not get to read charts by virtue of being admin.
  admin: ['patient:read', 'patient:write', 'staff:manage', 'audit:read', 'audit:review', 'hie:read', 'billing:setup', 'billing:totals'],
  physician: ['patient:read', 'patient:write', 'clinical:read', 'clinical:write', 'prescribe', 'order', 'break_glass', 'billing:write', 'billing:pay', 'billing:totals'],
  nurse: ['patient:read', 'patient:write', 'clinical:read', 'clinical:write', 'billing:write', 'billing:pay'],
  reception: ['patient:read', 'patient:write', 'billing:pay'],
  auditor: ['audit:read', 'hie:read'],
}

export const can = (role: Role, p: Permission): boolean => PERMISSIONS[role]?.includes(p) ?? false

// --- Identifiers ------------------------------------------------------------

export const IDENTIFIER_TYPES = ['emirates_id', 'passport', 'egypt_national_id', 'de_insurance_no', 'nhs_number'] as const
export type IdentifierType = (typeof IDENTIFIER_TYPES)[number]

/** Returns the normalised value, or null if the format is wrong. */
export function normaliseIdentifier(type: IdentifierType, raw: string): string | null {
  const v = raw.toUpperCase().replace(/[\s-]/g, '')
  const formats: Record<IdentifierType, RegExp> = {
    emirates_id: /^784\d{12}$/,
    passport: /^[A-Z0-9]{5,15}$/,
    egypt_national_id: /^[23]\d{13}$/,
    de_insurance_no: /^[A-Z]\d{9}$/,
    nhs_number: /^\d{10}$/,
  }
  return formats[type].test(v) && (type !== 'nhs_number' || nhsCheckDigit(v)) ? v : null
}

/** Modulus 11, https://www.datadictionary.nhs.uk/attributes/nhs_number.html */
function nhsCheckDigit(v: string): boolean {
  const rest = 11 - ([...v.slice(0, 9)].reduce((sum, d, i) => sum + Number(d) * (10 - i), 0) % 11)
  return rest !== 10 && (rest === 11 ? 0 : rest) === Number(v[9])
}

export const isIcd10 = (code: string): boolean => /^[A-Z]\d[0-9A-Z](\.[0-9A-Z]{1,4})?$/.test(code)

/** Checks the form of a code only. Whether it exists is for the licensed code list to say. */
export function isProcedureCode(system: 'cpt' | 'cdt' | 'ops' | 'none', code: string | null): boolean {
  if (system === 'none') return !code
  return !!code && { cpt: /^\d{4}[0-9A-Z]$/, cdt: /^D\d{4}$/, ops: /^\d-\d{2}[0-9A-Z](\.[0-9A-Z]{1,2})?$/ }[system].test(code)
}

export function isDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s)
}

export function ageOn(birthDate: string, on: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number)
  const [y, m, d] = on.slice(0, 10).split('-').map(Number)
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0)
}

// --- Vitals -----------------------------------------------------------------

export interface VitalSpec {
  code: string
  label: string
  unit: string
  /** Outside this range the entry is rejected as a typing error. */
  plausible: [number, number]
  /** Adult reference range used for flags. */
  normal?: [number, number]
}

export const VITALS: Record<string, VitalSpec> = {
  systolic: { code: '8480-6', label: 'Systolic BP', unit: 'mm[Hg]', plausible: [40, 300], normal: [90, 139] },
  diastolic: { code: '8462-4', label: 'Diastolic BP', unit: 'mm[Hg]', plausible: [20, 200], normal: [50, 89] },
  heartRate: { code: '8867-4', label: 'Heart rate', unit: '/min', plausible: [20, 300], normal: [50, 100] },
  respiratoryRate: { code: '9279-1', label: 'Respiratory rate', unit: '/min', plausible: [3, 80], normal: [12, 20] },
  temperature: { code: '8310-5', label: 'Temperature', unit: 'Cel', plausible: [25, 45], normal: [36.1, 38] },
  spo2: { code: '59408-5', label: 'SpO2', unit: '%', plausible: [40, 100], normal: [94, 100] },
  weight: { code: '29463-7', label: 'Weight', unit: 'kg', plausible: [0.3, 500] },
  height: { code: '8302-2', label: 'Height', unit: 'cm', plausible: [20, 250] },
  pain: { code: '72514-3', label: 'Pain (0-10)', unit: '{score}', plausible: [0, 10], normal: [0, 3] },
}

export type Consciousness = 'alert' | 'confused' | 'voice' | 'pain' | 'unresponsive'
export const CONSCIOUSNESS: Consciousness[] = ['alert', 'confused', 'voice', 'pain', 'unresponsive']

export interface News2Input {
  respiratoryRate: number
  spo2: number
  onOxygen: boolean
  systolic: number
  heartRate: number
  consciousness: Consciousness
  temperature: number
}

export interface News2Result { score: number; risk: 'low' | 'low-medium' | 'medium' | 'high' }

/**
 * National Early Warning Score 2 (Royal College of Physicians, 2017), SpO2 scale 1.
 * Not for patients under 16 or in pregnancy, and scale 1 is wrong for patients
 * with a prescribed 88-92 % saturation target.
 */
export function news2(v: News2Input): News2Result {
  const rr = v.respiratoryRate, s = v.spo2, bp = v.systolic, hr = v.heartRate, t = v.temperature
  const parts = [
    rr <= 8 ? 3 : rr <= 11 ? 1 : rr <= 20 ? 0 : rr <= 24 ? 2 : 3,
    s <= 91 ? 3 : s <= 93 ? 2 : s <= 95 ? 1 : 0,
    v.onOxygen ? 2 : 0,
    bp <= 90 ? 3 : bp <= 100 ? 2 : bp <= 110 ? 1 : bp <= 219 ? 0 : 3,
    hr <= 40 ? 3 : hr <= 50 ? 1 : hr <= 90 ? 0 : hr <= 110 ? 1 : hr <= 130 ? 2 : 3,
    v.consciousness === 'alert' ? 0 : 3,
    t <= 35 ? 3 : t <= 36 ? 1 : t <= 38 ? 0 : t <= 39 ? 1 : 2,
  ]
  const score = parts.reduce((a, b) => a + b, 0)
  const risk = score >= 7 ? 'high' : score >= 5 ? 'medium' : parts.includes(3) ? 'low-medium' : 'low'
  return { score, risk }
}

// --- Medication safety --------------------------------------------------------

export interface Alert {
  kind: 'allergy' | 'interaction' | 'duplicate' | 'allergy_status_unknown' | 'not_covered' | 'controlled_telehealth'
  /** block = cannot be overridden, override = needs a documented reason, info = shown only */
  level: 'block' | 'override' | 'info'
  message: string
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Finds a drug by id, generic, name or brand at the start of what was typed ("Aspirin 100 mg"). */
export function findDrug(typed: string): Medication | null {
  const t = `${norm(typed)} `
  for (const m of Object.values(MEDICATIONS_DATABASE)) {
    const names = [m.id, m.name, m.genericName, ...m.brandNames, ...m.genericName.split('/')].map(norm).filter(Boolean)
    if (names.some((n) => t.startsWith(`${n} `))) return m
  }
  return null
}

const CONTROLLED_CLASSES = /opioid|benzodiazepine/i
export const isControlledClass = (m: Medication | null): boolean => !!m && CONTROLLED_CLASSES.test(m.drugClass)

export interface PrescriptionContext {
  drugName: string
  controlled: boolean
  allergyStatus: string
  allergies: { substance: string }[]
  activeDrugs: { drug_name: string }[]
  telehealth: boolean
  country: string
}

export function checkPrescription(ctx: PrescriptionContext): { drug: Medication | null; controlled: boolean; alerts: Alert[] } {
  const drug = findDrug(ctx.drugName)
  const controlled = ctx.controlled || isControlledClass(drug)
  const alerts: Alert[] = []

  if (controlled && ctx.telehealth) {
    // DHA Standards for Telehealth Services: controlled, semi-controlled and
    // narcotic medicines may not be prescribed by telehealth.
    alerts.push({
      kind: 'controlled_telehealth',
      level: ctx.country === 'AE' ? 'block' : 'override',
      message: 'Controlled medicine in a telehealth visit.',
    })
  }

  if (ctx.allergyStatus === 'unknown') {
    alerts.push({ kind: 'allergy_status_unknown', level: 'override', message: 'Allergy status has not been recorded for this patient.' })
  }

  const haystack = norm([ctx.drugName, drug?.name, drug?.genericName, drug?.drugClass, ...(drug?.brandNames ?? [])].filter(Boolean).join(' '))
  for (const a of ctx.allergies) {
    const allergen = findDrug(a.substance)
    const tokens = norm(a.substance).split(' ').filter((w) => w.length >= 4 || w === 'ssa' || w === 'ass')
    const singular = tokens.map((w) => w.replace(/s$/, ''))
    const sameClass = !!allergen && !!drug && allergen.drugClass.split('/')[0].trim() === drug.drugClass.split('/')[0].trim()
    if ((allergen && allergen === drug) || sameClass || singular.some((w) => haystack.includes(w))) {
      alerts.push({ kind: 'allergy', level: 'override', message: `Recorded allergy: ${a.substance}.` })
    }
  }

  const uncovered: string[] = drug ? [] : [ctx.drugName]
  for (const active of ctx.activeDrugs) {
    const other = findDrug(active.drug_name)
    if (norm(active.drug_name) === norm(ctx.drugName) || (drug && other === drug)) {
      alerts.push({ kind: 'duplicate', level: 'override', message: `Already prescribed: ${active.drug_name}.` })
      continue
    }
    if (!other) { uncovered.push(active.drug_name); continue }
    if (!drug) continue
    for (const i of checkDrugInteractions([drug.id, other.id])) {
      alerts.push({
        kind: 'interaction',
        level: i.severity === 'major' ? 'override' : 'info',
        message: `${i.severity.toUpperCase()}: ${i.drugs.join(' + ')}. ${i.effect}. ${i.recommendation}.`,
      })
    }
  }
  if (uncovered.length) {
    alerts.push({
      kind: 'not_covered',
      level: 'info',
      message: `Interactions NOT checked for: ${uncovered.join(', ')}. Not in the interaction database.`,
    })
  }
  return { drug, controlled, alerts }
}
