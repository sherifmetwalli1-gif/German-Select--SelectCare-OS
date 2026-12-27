import { Hono } from 'hono'
import QRCode from 'qrcode-generator'
import { commit } from './audit'
import { entry, need, openPatient, save, type Ctx, type Env } from './context'
import { FACTORS, GOAE, GOAE_SOURCE, NEEDS_TIME, STAYS, divide, excluded, factorAllowed, fee, needsDetail, needsReason, reductionOf } from './goae'
import { ApiError, all, bad, insert, must, now, ok, oneOf, readBody, text, uuid, type Row } from './http'
import { addDays, localAt } from '../platform/schedule'
import { isDate } from './rules'

/**
 * Private invoices. Mounted by routes.ts behind the staff login.
 * Issued invoices are fixed by the database (migrations/0008): they can be cancelled by a second document, never changed.
 */
export const billingRoutes = new Hono<Env>()

const facility = (c: Ctx) => c.get('staff').facility_id
const german = (c: Ctx) => c.get('staff').country === 'DE'
const today = (c: Ctx) => localAt(c.get('staff').country).slice(0, 10)
/** Every currency here has cents. Currencies with three decimals or none would need other arithmetic. */
const CURRENCIES = ['EUR', 'AED', 'EGP', 'SAR', 'QAR', 'CHF', 'GBP', 'USD', 'TRY'] as const
const HOME: Record<string, (typeof CURRENCIES)[number]> = { AE: 'AED', EG: 'EGP', SA: 'SAR', QA: 'QAR', CH: 'CHF', LI: 'CHF', GB: 'GBP', US: 'USD', TR: 'TRY' }
const MAX_AMOUNT = 10_000_000 // 100,000.00

function pastDay(c: Ctx, b: Row, key: string): string {
  const v = must(b, key, 10)
  if (!isDate(v)) throw bad(`${key} must be a real date (YYYY-MM-DD).`)
  if (v > today(c)) throw bad(`${key} is in the future.`)
  return v
}
const flag = (b: Row, key: string) => b[key] === true

// --- The clinic's details ---------------------------------------------------------------------------------------

/** ISO 13616 check digits. The length is only known for sure for Germany (22). */
export function isIban(s: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s) || (s.startsWith('DE') && s.length !== 22)) return false
  let rest = 0
  for (const ch of s.slice(4) + s.slice(0, 4)) rest = Number(`${rest}${parseInt(ch, 36)}`) % 97
  return rest === 1
}

interface Details {
  name: string | null; street: string | null; zip: string | null; city: string | null; phone: string | null; email: string | null
  taxNumber: string | null; accountHolder: string | null; iban: string | null; bic: string | null; currency: string; termDays: number; prefix: string; footer: string | null
}
/** § 14 (4) UStG no. 1 and 2: name, address and tax number. The bank account is needed to be paid at all. */
const missing = (c: Ctx, d: Details) =>
  (['name', 'street', 'zip', 'city', ...(german(c) ? ['taxNumber', 'accountHolder', 'iban'] as const : [])] as const).filter((k) => !d[k])

async function details(c: Ctx): Promise<Details> {
  const f = facility(c), r = await c.env.DB.prepare('SELECT details FROM billing_settings WHERE facility_id = ?').bind(f).first<Row>()
  if (r) return JSON.parse(await c.get('vault').open('billing-settings:' + f, r.details))
  return {
    name: c.get('staff').facility_name, street: null, zip: null, city: null, phone: null, email: null, taxNumber: null, accountHolder: null, iban: null, bic: null,
    currency: german(c) ? 'EUR' : HOME[c.get('staff').country] ?? 'EUR', termDays: 30, prefix: '', footer: null,
  }
}

billingRoutes.get('/billing/settings', async (c) => {
  need(c, 'billing:setup')
  const d = await details(c)
  return ok(c, { ...d, missing: missing(c, d), currencies: german(c) ? ['EUR'] : CURRENCIES })
})

billingRoutes.put('/billing/settings', async (c) => {
  need(c, 'billing:setup')
  const b = await readBody(c), f = facility(c), termDays = Number(b.termDays)
  const compact = (key: string) => text(b, key, 60)?.toUpperCase().replace(/\s/g, '') ?? null
  if (!Number.isInteger(termDays) || termDays < 1 || termDays > 90) throw bad('The time to pay must be 1 to 90 days.')
  const d: Details = {
    name: must(b, 'name', 120), street: text(b, 'street', 120), zip: text(b, 'zip', 12), city: text(b, 'city', 80), phone: text(b, 'phone', 40), email: text(b, 'email', 120),
    taxNumber: text(b, 'taxNumber', 40), accountHolder: text(b, 'accountHolder', 70), iban: compact('iban'), bic: compact('bic'),
    currency: german(c) ? 'EUR' : oneOf(b, 'currency', CURRENCIES), termDays, prefix: text(b, 'prefix', 8) ?? '', footer: text(b, 'footer', 1000),
  }
  if (d.iban && !isIban(d.iban)) throw bad('The IBAN is wrong. Please check every digit.')
  if (d.bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(d.bic)) throw bad('The BIC is wrong.')
  if (d.prefix && !/^[A-Z][A-Z0-9-]*$/.test(d.prefix)) throw bad('The prefix starts with a letter and has only capital letters, digits and hyphens.')
  const sealed = await c.get('vault').seal('billing-settings:' + f, JSON.stringify(d))
  await commit(c.env.DB, [c.env.DB.prepare('INSERT INTO billing_settings (facility_id, details, updated_at) VALUES (?, ?, ?) ON CONFLICT (facility_id) DO UPDATE SET details = excluded.details, updated_at = excluded.updated_at').bind(f, sealed, now())],
    entry(c, 'update', 'billing_settings', { resourceId: f }))
  return ok(c, { missing: missing(c, d) })
})

// --- Services --------------------------------------------------------------------------------------------------------

function vatOf(c: Ctx, b: Row): number {
  const vat = Number(b.vat ?? 0)
  // § 12 (1) UStG: 19 %. Medical treatment is free of VAT under § 4 no. 14 UStG.
  if (german(c) ? vat !== 0 && vat !== 19 : !Number.isInteger(vat) || vat < 0 || vat > 30) throw bad('This VAT rate is not possible.')
  return vat
}
const cents = (b: Row, key: string) => {
  const v = b[key]
  if (!Number.isInteger(v) || v < 1 || v > MAX_AMOUNT) throw bad('Please enter an amount between 0.01 and 100,000.')
  return v as number
}
const itemBody = (c: Ctx, b: Row) => ({ name: must(b, 'name', 200), price: cents(b, 'price'), vat: vatOf(c, b), active: b.active === false ? 0 : 1 })

billingRoutes.get('/billing/catalogue', async (c) => {
  if (c.get('staff').role !== 'admin') need(c, 'billing:write')
  const items = await all(c, 'SELECT id, name, price, vat, active FROM billing_items WHERE facility_id = ? ORDER BY active DESC, name LIMIT 1000', facility(c))
  return ok(c, { currency: (await details(c)).currency, items, source: GOAE_SOURCE, factors: FACTORS, goae: german(c) ? [...GOAE.values()].map((i) => ({ ...i, single: fee(i.points, 100), detail: needsDetail(i) })) : [] })
})
billingRoutes.post('/billing/items', async (c) => {
  need(c, 'billing:setup')
  const id = uuid()
  await commit(c.env.DB, [insert(c, 'billing_items', { id, facility_id: facility(c), ...itemBody(c, await readBody(c)), created_at: now() })], entry(c, 'create', 'billing_item', { resourceId: id }))
  return ok(c, { id }, 201)
})
billingRoutes.put('/billing/items/:id', async (c) => {
  need(c, 'billing:setup')
  const id = c.req.param('id'), d = itemBody(c, await readBody(c))
  if (!await c.env.DB.prepare('SELECT 1 FROM billing_items WHERE id = ? AND facility_id = ?').bind(id, facility(c)).first()) throw new ApiError(404, 'not_found', 'Service not found.')
  await commit(c.env.DB, [c.env.DB.prepare('UPDATE billing_items SET name = ?, price = ?, vat = ?, active = ? WHERE id = ?').bind(d.name, d.price, d.vat, d.active, id)], entry(c, 'update', 'billing_item', { resourceId: id }))
  return ok(c, null)
})

// --- Arithmetic of an invoice -----------------------------------------------------------------------------------------

export interface Line {
  kind: 'goae' | 'item' | 'expense'; date: string; text: string; qty: number; single: number; amount: number; reduction: number; vat: number
  nr?: string; points?: number; factor?: number; reason?: string | null; analog?: string | null; detail?: string | null; requested?: boolean; receipt?: boolean; itemId?: string
}
export interface Tax { rate: number; net: number; tax: number }

/**
 * GOÄ fees are net amounts: VAT, if any, comes on top. Prices of own services and expenses already contain it.
 * VAT is worked out once for each rate, not for each line.
 */
export function totals(lines: Pick<Line, 'kind' | 'vat' | 'amount' | 'reduction'>[]): { taxes: Tax[]; reduction: number; total: number } {
  const taxes = [...new Set(lines.map((l) => l.vat))].sort((a, b) => a - b).map((rate) => {
    const sum = (fees: boolean) => lines.filter((l) => l.vat === rate && (l.kind === 'goae') === fees).reduce((n, l) => n + l.amount - l.reduction, 0)
    const fees = sum(true), gross = sum(false), net = divide(gross * 100, 100 + rate)
    return { rate, net: fees + net, tax: divide(fees * rate, 100) + gross - net }
  })
  return { taxes, reduction: lines.reduce((n, l) => n + l.reduction, 0), total: taxes.reduce((n, t) => n + t.net + t.tax, 0) }
}

/** § 12 (2) no. 5 GOÄ: an expense above 50 Deutsche Mark (25.56 euros) needs its receipt attached. */
const RECEIPT_ABOVE = 2556

async function readLines(c: Ctx, b: Row, percent: number, before: Line[] = []): Promise<Line[]> {
  if (!Array.isArray(b.lines) || !b.lines.length || b.lines.length > 100) throw bad('An invoice needs 1 to 100 lines.')
  const items = new Map((await all(c, 'SELECT id, name, price, vat, active FROM billing_items WHERE facility_id = ?', facility(c))).map((r) => [r.id as string, r]))
  return b.lines.map((x: Row, i: number): Line => {
    try {
      if (!x || typeof x !== 'object') throw bad('An invoice needs 1 to 100 lines.')
      const kind = oneOf(x, 'kind', ['goae', 'item', 'expense'] as const), date = pastDay(c, x, 'date'), qty = Number(x.qty ?? 1), detail = text(x, 'detail', 200), requested = flag(x, 'requested')
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) throw bad('The number of services must be 1 to 99.')
      if (kind !== 'item' && !german(c)) throw bad('The German fee schedule is only for clinics in Germany.')
      if (kind === 'goae') {
        const g = GOAE.get(must(x, 'nr', 6)), factor = Number(x.factor), analog = text(x, 'analog', 500), reason = text(x, 'reason', 1000)
        if (!g) throw bad('This number is not in the list.')
        // More than § 5 allows needs an agreement under § 2, which this program does not offer.
        if (!factorAllowed(g, factor)) throw bad('This multiplier is not allowed for this service.')
        if (needsReason(g, factor) && (reason ?? '').length < 10) throw bad('This multiplier needs a written reason (at least 10 characters).')
        if (needsDetail(g) && !detail) throw bad('Name the organ or body part. The fee schedule asks for it on the invoice.')
        const single = fee(g.points, factor)
        return { kind, date, nr: g.nr, text: g.text, points: g.points, factor, qty, single, amount: single * qty, reduction: reductionOf(g.nr, single, percent) * qty, vat: vatOf(c, x), reason: needsReason(g, factor) ? reason : null, analog, detail, requested }
      }
      if (kind === 'item') {
        const known = items.get(must(x, 'itemId', 40)), old = before.find((l) => l.itemId === x.itemId)
        if (!known || (!known.active && !old)) throw bad('This service is not in the list.')
        // A retired service keeps the price it had when it was put on this draft.
        const { name, price, vat } = known.active ? known as { name: string; price: number; vat: number } : { name: old!.text, price: old!.single, vat: old!.vat }
        return { kind, date, itemId: known.id, text: name, qty, single: price, amount: price * qty, reduction: 0, vat, detail, requested }
      }
      const single = cents(x, 'amount'), receipt = flag(x, 'receipt')
      if (single > RECEIPT_ABOVE && !receipt) throw bad('An expense above 25.56 euros needs its receipt attached.')
      return { kind, date, text: must(x, 'text', 200), qty, single, amount: single * qty, reduction: 0, vat: vatOf(c, x), detail, receipt }
    } catch (e) { throw e instanceof ApiError ? new ApiError(e.status, e.code, e.message, { ...e.extra, line: i + 1 }) : e }
  }).sort((a: Line, z: Line) => a.date.localeCompare(z.date)) // stable, so surcharges stay behind their service
}

/** Points a person has to look at. They do not stop the invoice, because the notes have exceptions. */
export function hints(lines: Line[]): Row[] {
  const out: Row[] = [], fees = lines.filter((l) => l.kind === 'goae')
  fees.forEach((a, i) => {
    for (const b of fees.slice(i + 1)) if (a.date === b.date && excluded(a.nr!, b.nr!)) out.push({ code: 'exclusion', a: a.nr, b: b.nr })
  })
  for (const nr of NEEDS_TIME) for (const day of new Set(fees.map((l) => l.date))) {
    const same = fees.filter((l) => l.nr === nr && l.date === day)
    if (same.reduce((n, l) => n + l.qty, 0) > 1 && same.some((l) => l.qty > 1 || !/\d{1,2}[:.]\d\d/.test(l.detail ?? ''))) out.push({ code: 'time', a: nr })
  }
  if (lines.some((l) => l.requested && l.vat === 0)) out.push({ code: 'vat' })
  return out.filter((h, i) => out.findIndex((x) => JSON.stringify(x) === JSON.stringify(h)) === i)
}

// --- Drafts -------------------------------------------------------------------------------------------------------------

interface Doc {
  recipient: { name: string; address: string | null }; patient: { name: string; birthDate: string; mrn: string }; doctor: string | null; diagnosis: string | null
  stay: keyof typeof STAYS; lines: Line[]; reduction: number; schedule: string; country: string
  issuer?: Details; cancels?: { number: string; issuedOn: string }; reason?: string
}

async function readDraft(c: Ctx, p: Row, b: Row, before?: Doc) {
  const stay = german(c) ? oneOf(b, 'stay', ['none', 'hospital', 'own_practice'] as const, 'none') : 'none'
  const lines = await readLines(c, b, STAYS[stay], before?.lines), t = totals(lines)
  const doc: Doc = {
    recipient: { name: must(b, 'recipientName', 200), address: text(b, 'recipientAddress', 300) },
    patient: { name: `${p.given_name} ${p.family_name}`, birthDate: p.birth_date, mrn: p.mrn },
    doctor: text(b, 'doctor', 120), diagnosis: text(b, 'diagnosis', 2000), stay, lines, reduction: t.reduction, schedule: GOAE_SOURCE.published, country: c.get('staff').country,
  }
  return { doc, total: t.total, taxes: JSON.stringify(t.taxes) }
}

const PAID = '(SELECT COALESCE(SUM(p.amount), 0) FROM invoice_payments p WHERE p.invoice_id = i.id)'
/** What people call the state of an invoice. Only draft, issued and cancelled are stored. */
const stateOf = (r: Row, day: string) =>
  r.kind === 'cancellation' ? 'cancellation' : r.status !== 'issued' ? r.status : r.paid >= r.total ? 'paid' : r.due_on < day ? 'overdue' : r.paid > 0 ? 'part_paid' : 'issued'

/** The caller has to open the patient next: that checks the role and the rules for restricted records. */
async function find(c: Ctx, permission: 'billing:write' | 'billing:pay'): Promise<Row> {
  need(c, permission)
  const r = await c.env.DB.prepare(`SELECT i.*, ${PAID} AS paid FROM invoices i WHERE i.id = ? AND i.facility_id = ?`).bind(c.req.param('id'), facility(c)).first<Row>()
  // The desk works with issued invoices. A draft is still part of the treatment.
  if (!r || (r.status === 'draft' && permission === 'billing:pay')) throw new ApiError(404, 'not_found', 'Invoice not found.')
  return r
}
async function openInvoice(c: Ctx) {
  const r = await find(c, 'billing:write'), a = await openPatient(c, r.patient_id, 'billing:write')
  return { r, a, doc: JSON.parse(await c.get('vault').open('invoice:' + r.id, r.document)) as Doc }
}
const changed = () => new ApiError(409, 'changed_elsewhere', 'This invoice was changed in the meantime. Please reload.')

async function bookingOf(c: Ctx, p: Row, b: Row): Promise<string | null> {
  const id = text(b, 'bookingId', 40)
  if (id && !await c.env.DB.prepare('SELECT 1 FROM bookings WHERE id = ? AND patient_id = ? AND facility_id = ?').bind(id, p.id, facility(c)).first()) throw bad('That appointment does not belong to this patient.')
  return id
}

/** All the invoice form needs, so that writing an invoice does not open the whole record. */
billingRoutes.get('/patients/:id/invoices', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'billing:write'), p = a.p
  const [rows, problems, appointments] = await Promise.all([
    all(c, `SELECT i.id, i.kind, i.status, i.number, i.currency, i.total, i.issued_on, i.due_on, i.created_at, ${PAID} AS paid FROM invoices i WHERE i.patient_id = ? ORDER BY i.created_at DESC LIMIT 200`, p.id),
    all(c, "SELECT icd10, description FROM ehr_problems WHERE patient_id = ? AND withdrawn_at IS NULL AND status = 'active' ORDER BY recorded_at DESC LIMIT 50", p.id),
    all(c, "SELECT id, date, time, visit_name, doctor_name FROM bookings WHERE patient_id = ? AND date <= ? AND status IN ('confirmed','arrived','done') ORDER BY date DESC, time DESC LIMIT 20", p.id, today(c)),
  ])
  await save(c, a, [], 'view', 'invoices', p.id)
  return ok(c, {
    invoices: rows.map((r) => ({ ...r, state: stateOf(r, today(c)) })), problems, appointments, today: today(c),
    patient: { id: p.id, name: `${p.given_name} ${p.family_name}`, address: p.address, birthDate: p.birth_date, mrn: p.mrn },
  })
})

billingRoutes.post('/patients/:id/invoices', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'billing:write'), b = await readBody(c), id = uuid(), d = await readDraft(c, a.p, b)
  await save(c, a, [insert(c, 'invoices', {
    id, facility_id: facility(c), patient_id: a.p.id, booking_id: await bookingOf(c, a.p, b), currency: (await details(c)).currency, total: d.total, taxes: d.taxes,
    document: await c.get('vault').seal('invoice:' + id, JSON.stringify(d.doc)), created_by: c.get('staff').id, created_at: now(), updated_at: now(),
  })], 'create', 'invoice', id)
  return ok(c, { id, total: d.total, hints: hints(d.doc.lines) }, 201)
})

billingRoutes.put('/invoices/:id', async (c) => {
  const { r, a, doc } = await openInvoice(c), b = await readBody(c)
  if (r.status !== 'draft') throw new ApiError(409, 'issued', 'An issued invoice cannot be changed. Cancel it and write a new one.')
  const d = await readDraft(c, a.p, b, doc)
  const [done] = await save(c, a, [c.env.DB.prepare("UPDATE invoices SET booking_id = ?, currency = ?, total = ?, taxes = ?, document = ?, version = version + 1, updated_at = ? WHERE id = ? AND status = 'draft' AND version = ?")
    .bind(await bookingOf(c, a.p, b), (await details(c)).currency, d.total, d.taxes, await c.get('vault').seal('invoice:' + r.id, JSON.stringify(d.doc)), now(), r.id, Number(b.version ?? r.version))], 'update', 'invoice', r.id)
  if (!done.meta.changes) throw changed()
  return ok(c, { id: r.id, total: d.total, hints: hints(d.doc.lines) })
})

billingRoutes.post('/invoices/:id/delete', async (c) => {
  const { r, a } = await openInvoice(c)
  if (r.status !== 'draft') throw new ApiError(409, 'issued', 'An issued invoice cannot be deleted. Cancel it instead.')
  const [done] = await save(c, a, [c.env.DB.prepare("DELETE FROM invoices WHERE id = ? AND status = 'draft'").bind(r.id)], 'delete', 'invoice', r.id)
  if (!done.meta.changes) throw changed()
  return ok(c, null)
})

// --- Issue and cancel -----------------------------------------------------------------------------------------------------

/** What the stored fingerprint covers. */
const fingerprint = (c: Ctx, r: Row, document: string) =>
  c.get('vault').blind('issued-invoice', JSON.stringify([r.id, r.facility_id, r.patient_id, r.kind, r.of_id ?? null, r.year, r.seq, r.number, r.currency, r.total, r.taxes, r.issued_on, r.due_on ?? null, r.issued_by, document]))

/**
 * Numbers without gaps: the next number is read, and the invoice is written with it in one transaction. If another
 * request was faster, the unique index refuses the whole transaction, nothing is used up, and it is tried again.
 */
async function numbered<T>(c: Ctx, prefix: string, write: (n: { year: number; seq: number; number: string }) => Promise<T>): Promise<T> {
  const year = Number(today(c).slice(0, 4))
  for (let attempt = 0; ; attempt++) {
    const seq = (await c.env.DB.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM invoices WHERE facility_id = ? AND year = ?').bind(facility(c), year).first<Row>())!.n as number
    try { return await write({ year, seq, number: `${prefix}${year}-${String(seq).padStart(5, '0')}` }) } catch (e) {
      // The second one is the access log, whose entries also follow each other one by one.
      if (!/invoices\.seq|ehr_audit\.prev_hash/.test(String(e)) || attempt >= 40) throw e
      await new Promise((r) => setTimeout(r, Math.random() * 15 * (attempt + 1)))
    }
  }
}
/** The database refuses to touch an issued invoice, or a second cancellation. */
const taken = (e: unknown) => /invoice is issued|invoices\.of_id/.test(String(e))

billingRoutes.post('/invoices/:id/issue', async (c) => {
  const { r, a, doc } = await openInvoice(c), b = await readBody(c), v = c.get('vault'), issuer = await details(c), gaps = missing(c, issuer)
  if (r.status !== 'draft') throw changed()
  if (Number(b.version) !== r.version) throw changed()
  if (gaps.length) throw new ApiError(409, 'details_missing', "The clinic's details for invoices are not complete.", { missing: gaps })
  if (!doc.recipient.address) throw new ApiError(409, 'address_missing', 'The address of the recipient is missing.')
  if (doc.schedule !== GOAE_SOURCE.published || r.currency !== issuer.currency) throw new ApiError(409, 'draft_old', 'Prices or settings have changed since this draft was saved. Open it, check it and save it again.')
  if (r.total <= 0) throw bad('Please enter an amount between 0.01 and 100,000.')
  const issued_on = today(c), due_on = addDays(issued_on, issuer.termDays), document = JSON.stringify({ ...doc, issuer })
  const sealed = await v.seal('invoice:' + r.id, document)
  try {
    const number = await numbered(c, issuer.prefix, async (n) => {
      const row = { ...r, ...n, issued_on, due_on, issued_by: c.get('staff').id }
      const [done] = await save(c, a, [c.env.DB.prepare("UPDATE invoices SET status = 'issued', year = ?, seq = ?, number = ?, issued_on = ?, due_on = ?, issued_by = ?, document = ?, content_hash = ?, updated_at = ? WHERE id = ? AND version = ?")
        .bind(n.year, n.seq, n.number, issued_on, due_on, row.issued_by, sealed, await fingerprint(c, row, document), now(), r.id, r.version)], 'issue', 'invoice', r.id, n.number)
      if (!done.meta.changes) throw changed()
      return n.number
    })
    return ok(c, { number })
  } catch (e) { throw taken(e) ? changed() : e }
})

billingRoutes.post('/invoices/:id/cancel', async (c) => {
  const { r, a, doc } = await openInvoice(c), reason = must(await readBody(c), 'reason', 500), v = c.get('vault'), id = uuid()
  if (r.kind !== 'invoice' || r.status !== 'issued') throw new ApiError(409, 'not_open', 'Only an issued invoice can be cancelled.')
  const minus = (n: number) => (n ? -n : 0)
  const document = JSON.stringify({
    ...doc, reduction: minus(doc.reduction), lines: doc.lines.map((l) => ({ ...l, amount: minus(l.amount), reduction: minus(l.reduction) })), cancels: { number: r.number, issuedOn: r.issued_on }, reason,
  } satisfies Doc)
  const base = {
    id, facility_id: r.facility_id, patient_id: r.patient_id, booking_id: r.booking_id, kind: 'cancellation', of_id: r.id, status: 'issued', currency: r.currency, total: minus(r.total),
    taxes: JSON.stringify((JSON.parse(r.taxes) as Tax[]).map((t) => ({ rate: t.rate, net: minus(t.net), tax: minus(t.tax) }))), issued_on: today(c), issued_by: c.get('staff').id,
  }
  const sealed = await v.seal('invoice:' + id, document)
  try {
    const number = await numbered(c, doc.issuer!.prefix, async (n) => {
      const row = { ...base, ...n }
      await save(c, a, [
        insert(c, 'invoices', { ...row, document: sealed, content_hash: await fingerprint(c, row, document), created_by: row.issued_by, created_at: now(), updated_at: now() }),
        c.env.DB.prepare("UPDATE invoices SET status = 'cancelled', updated_at = ? WHERE id = ?").bind(now(), r.id),
      ], 'cancel', 'invoice', r.id, `${r.number} by ${n.number}`)
      return n.number
    })
    return ok(c, { id, number }, 201)
  } catch (e) { throw taken(e) ? new ApiError(409, 'not_open', 'Only an issued invoice can be cancelled.') : e }
})

// --- Read and print -------------------------------------------------------------------------------------------------------

/** What a bank app reads: EPC069-12, version 002, UTF-8, SEPA credit transfer. Only euros. */
export const epc = (d: { bic?: string | null; accountHolder: string; iban: string }, amount: number, purpose: string) =>
  ['BCD', '002', '1', 'SCT', d.bic ?? '', d.accountHolder.slice(0, 70), d.iban, `EUR${Math.floor(amount / 100)}.${String(amount % 100).padStart(2, '0')}`, '', '', purpose.slice(0, 140)].join('\n')

function girocode(d: Details | undefined, currency: string, amount: number, number: string): string[] | null {
  if (!d?.iban || !d.accountHolder || currency !== 'EUR' || amount < 1) return null
  const qr = QRCode(0, 'M')
  // The library takes one byte for each character, so the text is handed over as UTF-8 bytes.
  qr.addData(String.fromCharCode(...new TextEncoder().encode(epc({ bic: d.bic, accountHolder: d.accountHolder, iban: d.iban }, amount, 'Rechnung ' + number))), 'Byte')
  qr.make()
  const n = qr.getModuleCount()
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => (qr.isDark(y, x) ? '1' : '0')).join(''))
}

const paymentsOf = (c: Ctx, id: string) => all(c, 'SELECT p.id, p.amount, p.paid_on, p.method, s.name AS by_name FROM invoice_payments p JOIN ehr_staff s ON s.id = p.recorded_by WHERE p.invoice_id = ? ORDER BY p.paid_on, p.recorded_at', id)
const remindersOf = (c: Ctx, id: string) => all(c, 'SELECT id, level, open_amount, created_on, due_on FROM invoice_reminders WHERE invoice_id = ? ORDER BY level', id)

billingRoutes.get('/invoices/:id', async (c) => {
  const { r, a, doc } = await openInvoice(c), day = today(c)
  const [payments, reminders, partner] = await Promise.all([
    paymentsOf(c, r.id), remindersOf(c, r.id),
    c.env.DB.prepare('SELECT id, number FROM invoices WHERE facility_id = ? AND (of_id = ? OR id = ?)').bind(facility(c), r.id, r.of_id).first<Row>(),
  ])
  await save(c, a, [], 'view', 'invoice', r.id)
  const intact = r.status === 'draft' || r.content_hash === await fingerprint(c, r, await c.get('vault').open('invoice:' + r.id, r.document))
  return ok(c, {
    id: r.id, patientId: r.patient_id, bookingId: r.booking_id, kind: r.kind, number: r.number, currency: r.currency, total: r.total, taxes: JSON.parse(r.taxes), issuedOn: r.issued_on, dueOn: r.due_on, version: r.version,
    state: stateOf(r, day), paid: r.paid, intact, doc, payments, reminders, partner, hints: r.status === 'draft' ? hints(doc.lines) : [],
    // On the first print the full amount. Reminders make their own code for what is still open.
    qr: r.status === 'issued' && r.kind === 'invoice' ? girocode(doc.issuer, r.currency, r.total, r.number) : null,
  })
})

/** For the desk too: names and amounts, never diagnoses or services. */
billingRoutes.get('/billing/invoices', async (c) => {
  need(c, 'billing:pay')
  const view = oneOf({ view: c.req.query('view') }, 'view', ['open', 'overdue', 'drafts', 'all'] as const, 'open'), q = (c.req.query('q') ?? '').trim().slice(0, 60), day = today(c), f = facility(c)
  if (view === 'drafts') need(c, 'billing:write')
  const where = {
    open: `i.status = 'issued' AND i.kind = 'invoice' AND ${PAID} < i.total`, overdue: `i.status = 'issued' AND i.kind = 'invoice' AND i.due_on < ?2 AND ${PAID} < i.total`, drafts: "i.status = 'draft'", all: "i.status <> 'draft'",
  }[view]
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  const rows = await all(c, `SELECT i.id, i.patient_id, i.kind, i.status, i.number, i.currency, i.total, i.issued_on, i.due_on, i.created_at, ${PAID} AS paid, p.given_name, p.family_name, p.mrn,
      (SELECT MAX(level) FROM invoice_reminders m WHERE m.invoice_id = i.id) AS level, (SELECT MAX(due_on) FROM invoice_reminders m WHERE m.invoice_id = i.id) AS reminder_due
    FROM invoices i JOIN ehr_patients p ON p.id = i.patient_id
    WHERE i.facility_id = ?1 AND ?2 = ?2 AND ${where} AND (?3 = '%%' OR i.number LIKE ?3 ESCAPE '\\' OR p.mrn LIKE ?3 ESCAPE '\\' OR p.given_name || ' ' || p.family_name LIKE ?3 ESCAPE '\\')
    ORDER BY ${view === 'overdue' ? 'i.due_on' : 'COALESCE(i.issued_on, i.created_at) DESC, i.seq DESC'} LIMIT 300`, f, day, like)
  await commit(c.env.DB, [], entry(c, 'view', 'invoices', { detail: `${view}, ${rows.length} rows` }))
  return ok(c, { today: day, invoices: rows.map((r) => ({ ...r, state: stateOf(r, day) })) })
})

// --- Payments and reminders --------------------------------------------------------------------------------------------------

/** Payments and reminders show no health data, so the rule for restricted records is the one for names and addresses. */
async function openMoney(c: Ctx) {
  const r = await find(c, 'billing:pay')
  return { r, a: await openPatient(c, r.patient_id, 'patient:write') }
}
billingRoutes.get('/invoices/:id/payments', async (c) => {
  const { r, a } = await openMoney(c), [payments, reminders] = await Promise.all([paymentsOf(c, r.id), remindersOf(c, r.id)])
  await save(c, a, [], 'view', 'invoice_payments', r.id)
  return ok(c, { id: r.id, kind: r.kind, number: r.number, currency: r.currency, total: r.total, paid: r.paid, dueOn: r.due_on, state: stateOf(r, today(c)), name: `${a.p.given_name} ${a.p.family_name}`, payments, reminders })
})

/** A negative amount is a refund or corrects a wrong entry. The sum never leaves the range from 0 to the total. */
billingRoutes.post('/invoices/:id/payments', async (c) => {
  const { r, a } = await openMoney(c), b = await readBody(c), amount = b.amount, id = uuid()
  if (!Number.isInteger(amount) || !amount || Math.abs(amount) > MAX_AMOUNT * 100) throw bad('Please enter an amount.')
  const paid_on = pastDay(c, b, 'paidOn'), method = oneOf(b, 'method', ['transfer', 'cash', 'card', 'other'] as const)
  if (r.kind !== 'invoice') throw new ApiError(409, 'not_open', 'Payments belong to the invoice, not to its cancellation.')
  const [done] = await save(c, a, [c.env.DB.prepare(`INSERT INTO invoice_payments (id, invoice_id, amount, paid_on, method, recorded_by, recorded_at)
    SELECT ?1, i.id, ?2, ?3, ?4, ?5, ?6 FROM invoices i WHERE i.id = ?7 AND ((?2 > 0 AND i.status = 'issued' AND ${PAID} + ?2 <= i.total) OR (?2 < 0 AND ${PAID} + ?2 >= 0))`)
    .bind(id, amount, paid_on, method, c.get('staff').id, now(), r.id)], amount > 0 ? 'payment' : 'refund', 'invoice', r.id, `${r.number}: ${amount}`)
  if (!done.meta.changes) throw new ApiError(409, 'amount', amount > 0 ? 'More than the open amount cannot be recorded, and nothing on a cancelled invoice.' : 'More than what was paid cannot be taken back.')
  return ok(c, { id }, 201)
})

/** One step at a time, and only after the last date to pay has passed. No fees and no interest are added. */
billingRoutes.post('/invoices/:id/reminders', async (c) => {
  const { r, a } = await openMoney(c), days = Number((await readBody(c)).days ?? 14), day = today(c), id = uuid(), last = (await remindersOf(c, r.id)).at(-1)
  if (!Number.isInteger(days) || days < 7 || days > 60) throw bad('The new time to pay must be 7 to 60 days.')
  if (stateOf(r, day) !== 'overdue') throw new ApiError(409, 'not_overdue', 'This invoice is not overdue.')
  if (last && last.due_on >= day) throw new ApiError(409, 'not_overdue', 'The time given in the last reminder is not over yet.')
  if (last?.level === 3) throw new ApiError(409, 'last_level', 'The last dunning letter was already written. Decide with a lawyer or a collection service what comes next.')
  const level = (last?.level ?? 0) + 1
  try {
    await save(c, a, [insert(c, 'invoice_reminders', { id, invoice_id: r.id, level, open_amount: r.total - r.paid, created_on: day, due_on: addDays(day, days), created_by: c.get('staff').id, created_at: now() })], 'reminder', 'invoice', r.id, `${r.number}: level ${level}`)
  } catch (e) { throw String(e).includes('invoice_reminders') ? changed() : e }
  return ok(c, { id, level }, 201)
})

/** The letter: recipient, number and amount from the issued invoice, nothing about the treatment. */
billingRoutes.get('/invoices/:id/reminders/:reminder', async (c) => {
  const { r, a } = await openMoney(c), m = await c.env.DB.prepare('SELECT * FROM invoice_reminders WHERE id = ? AND invoice_id = ?').bind(c.req.param('reminder'), r.id).first<Row>()
  if (!m) throw new ApiError(404, 'not_found', 'Reminder not found.')
  const doc: Doc = JSON.parse(await c.get('vault').open('invoice:' + r.id, r.document))
  await save(c, a, [], 'view', 'invoice_reminder', m.id)
  return ok(c, {
    level: m.level, open: m.open_amount, createdOn: m.created_on, dueOn: m.due_on, number: r.number, issuedOn: r.issued_on, firstDue: r.due_on, total: r.total, currency: r.currency,
    recipient: doc.recipient, issuer: doc.issuer, country: doc.country, qr: girocode(doc.issuer, r.currency, m.open_amount, r.number),
  })
})

// --- Totals and export ---------------------------------------------------------------------------------------------------------

billingRoutes.get('/billing/totals', async (c) => {
  need(c, 'billing:totals')
  const year = Number(c.req.query('year') ?? today(c).slice(0, 4)), f = facility(c)
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw bad('This year is not possible.')
  const [billed, received, open] = await Promise.all([
    all(c, `SELECT substr(issued_on, 1, 7) AS month, currency, SUM(kind = 'invoice') AS invoices, SUM(kind = 'cancellation') AS cancellations, SUM(total) AS billed,
      SUM((SELECT SUM(json_extract(t.value, '$.tax')) FROM json_each(taxes) t)) AS tax FROM invoices WHERE facility_id = ? AND year = ? GROUP BY 1, 2`, f, year),
    all(c, 'SELECT substr(p.paid_on, 1, 7) AS month, i.currency, SUM(p.amount) AS received FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id WHERE i.facility_id = ? AND p.paid_on BETWEEN ? AND ? GROUP BY 1, 2', f, `${year}-01-01`, `${year}-12-31`),
    all(c, `SELECT i.currency, SUM(i.total - ${PAID}) AS open, SUM(CASE WHEN i.due_on < ? THEN i.total - ${PAID} ELSE 0 END) AS overdue FROM invoices i WHERE i.facility_id = ? AND i.status = 'issued' AND i.kind = 'invoice' GROUP BY 1`, today(c), f),
  ])
  const months = new Map<string, Row>()
  for (const r of [...billed, ...received]) {
    const key = r.month + r.currency
    months.set(key, { month: r.month, currency: r.currency, invoices: 0, cancellations: 0, billed: 0, tax: 0, received: 0, ...months.get(key), ...r })
  }
  await commit(c.env.DB, [], entry(c, 'view', 'invoice_totals', { detail: String(year) }))
  return ok(c, { year, months: [...months.values()].sort((a, b) => (a.month + a.currency).localeCompare(b.month + b.currency)), open })
})

/**
 * One text cell. Spreadsheets run cells that start with = + - @ or a control character as a formula,
 * so those get an apostrophe in front. Amounts are made here from whole numbers and stay numbers.
 */
export const cell = (v: unknown) => {
  const s = String(v ?? ''), safe = /^[\s]*[=+\-@\t\r\n＝＋－＠]/.test(s) ? "'" + s : s
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}
const amount = (n: number) => `${n < 0 ? '-' : ''}${Math.floor(Math.abs(n) / 100)},${String(Math.abs(n) % 100).padStart(2, '0')}`

/** For the tax adviser. The record number instead of the name, and no diagnosis: the adviser does not need them to book. */
billingRoutes.get('/billing/export', async (c) => {
  need(c, 'billing:totals')
  const q = { from: c.req.query('from'), to: c.req.query('to') }, from = must(q, 'from', 10), to = must(q, 'to', 10), type = oneOf({ type: c.req.query('type') }, 'type', ['invoices', 'payments'] as const, 'invoices')
  if (!isDate(from) || !isDate(to) || from > to) throw bad('Please enter a valid period.')
  const [heads, rows] = type === 'invoices' ? [
    ['Belegnummer', 'Belegart', 'Belegdatum', 'Fällig am', 'Storno zu', 'Aktennummer', 'Währung', 'Steuerfrei', 'Netto steuerpflichtig', 'Steuersatz %', 'Umsatzsteuer', 'Gesamt', 'Bezahlt bis heute'],
    (await all(c, `SELECT i.*, ${PAID} AS paid, p.mrn, o.number AS of_number FROM invoices i JOIN ehr_patients p ON p.id = i.patient_id LEFT JOIN invoices o ON o.id = i.of_id WHERE i.facility_id = ? AND i.status <> 'draft' AND i.issued_on BETWEEN ? AND ? ORDER BY i.year, i.seq`, facility(c), from, to)).map((r) => {
      const t: Tax[] = JSON.parse(r.taxes), sum = (key: 'net' | 'tax', taxed: boolean) => t.filter((x) => !!x.rate === taxed).reduce((n, x) => n + x[key], 0)
      return [cell(r.number), r.kind === 'invoice' ? 'Rechnung' : 'Stornorechnung', r.issued_on, r.due_on ?? '', cell(r.of_number), cell(r.mrn), r.currency, amount(sum('net', false)), amount(sum('net', true)), t.filter((x) => x.rate).map((x) => x.rate).join('/'), amount(sum('tax', true)), amount(r.total), amount(r.paid)]
    }),
  ] : [
    ['Zahlungsdatum', 'Belegnummer', 'Aktennummer', 'Zahlungsart', 'Währung', 'Betrag'],
    (await all(c, 'SELECT y.*, i.number, i.currency, p.mrn FROM invoice_payments y JOIN invoices i ON i.id = y.invoice_id JOIN ehr_patients p ON p.id = i.patient_id WHERE i.facility_id = ? AND y.paid_on BETWEEN ? AND ? ORDER BY y.paid_on, y.recorded_at', facility(c), from, to))
      .map((r) => [r.paid_on, cell(r.number), cell(r.mrn), { transfer: 'Überweisung', cash: 'Bar', card: 'Karte', other: 'Sonstige' }[r.method as string], r.currency, amount(r.amount)]),
  ]
  await commit(c.env.DB, [], entry(c, 'export', type === 'invoices' ? 'invoices' : 'invoice_payments', { detail: `${from} to ${to}, ${rows.length} rows` }))
  c.header('Content-Type', 'text/csv; charset=utf-8')
  c.header('Content-Disposition', `attachment; filename="${type === 'invoices' ? 'rechnungen' : 'zahlungen'}_${from}_${to}.csv"`)
  return c.body('\ufeff' + [heads, ...rows].map((r) => r.join(';')).join('\r\n') + '\r\n')
})
