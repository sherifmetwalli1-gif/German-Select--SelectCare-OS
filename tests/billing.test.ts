import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { person, setup } from './harness'
import { cell, epc, hints, isIban, totals, type Line } from '../src/ehr/billing'
import { FACTORS, GOAE, GOAE_SOURCE, divide, excluded, factorAllowed, fee, needsDetail, needsReason, reductionOf } from '../src/ehr/goae'
import { addDays, localAt } from '../src/platform/schedule'

vi.spyOn(console, 'log').mockImplementation(() => {})
const g = (nr: string) => GOAE.get(nr)!

describe('fee schedule', () => {
  it('worked examples: points x 5.82873 cent x multiplier, rounded once', () => {
    // [number, points in the Anlage, multiplier, exact cents, cents on the invoice]
    for (const [nr, points, factor, exact, cents] of [
      ['1', 80, 100, 466.2984, 466], ['1', 80, 230, 1072.48632, 1072], ['1', 80, 350, 1632.0444, 1632],
      ['3', 150, 230, 2010.91185, 2011], ['7', 160, 230, 2144.97264, 2145], ['410', 200, 230, 2681.2158, 2681],
      ['2', 30, 180, 314.75142, 315], ['651', 253, 180, 2654.403642, 2654], ['5010', 180, 180, 1888.50852, 1889], ['D', 220, 50, 641.1603, 641], ['437', 500, 115, 3351.51975, 3352],
    ] as const) { expect(g(nr).points, nr).toBe(points); expect(points * 5.82873 * factor / 100).toBeCloseTo(exact, 6); expect(fee(points, factor), nr).toBe(cents) }
  })
  it('every item at every allowed multiplier, checked with exact fractions', () => {
    let n = 0
    for (const i of GOAE.values()) for (let f = 50; f <= FACTORS[i.cls].max; f += 5) {
      const top = BigInt(i.points) * 582873n * BigInt(f), one = 10_000_000n
      expect(BigInt(fee(i.points, f)), `${i.nr} x ${f}`).toBe(top / one + (top % one * 2n >= one ? 1n : 0n)); n++
    }
    expect(n).toBeGreaterThan(30_000)
  })
  it('halves go up, less goes down', () => { expect([divide(5, 10), divide(49, 100), divide(50, 100), divide(149, 100), divide(150, 100), divide(0, 7)]).toEqual([1, 0, 1, 1, 2, 0]) })
  it('multiplier classes of § 5 and of section A', () => {
    const cls = (...nrs: string[]) => nrs.map((n) => g(n).cls)
    expect(cls('1', '5', '410', '491', '652', '2189')).toEqual(Array(6).fill('std')); expect(cls('2', '56', '250', '402', '602', '651', '661', '506', '5010')).toEqual(Array(9).fill('tech'))
    expect(cls('437')).toEqual(['lab']); expect(cls('A', 'H', 'K 1', 'K 2', '52', '95', '96', '440', '449')).toEqual(Array(9).fill('fixed'))
    expect(FACTORS).toEqual({ std: { limit: 230, max: 350 }, tech: { limit: 180, max: 250 }, lab: { limit: 115, max: 130 }, fixed: { limit: 100, max: 100 } })
    expect([[g('1'), 230], [g('1'), 231], [g('2'), 180], [g('2'), 181]].map(([i, f]: any) => needsReason(i, f))).toEqual([false, true, false, true])
    expect([['1', 350], ['1', 351], ['1', 99], ['2', 251], ['A', 101], ['D', 50], ['A', 50], ['1', 230.5]].map(([n, f]: any) => factorAllowed(g(n), f))).toEqual([true, false, false, false, false, true, false, false])
  })
  it('names the state of the text and carries the official notes', () => {
    expect(GOAE_SOURCE.published).toMatch(/^\d{4}-\d\d-\d\d$/); expect(GOAE_SOURCE.changed).toContain('19.7.2023')
    expect(g('3').text).toContain('mindestens 10 Minuten'); expect([...GOAE.values()].filter(needsDetail).map((i) => i.nr)).toEqual(expect.arrayContaining(['410', '420', '5035'])); expect(needsDetail(g('1'))).toBe(false)
    for (const i of GOAE.values()) { expect(i.text.length, i.nr).toBeGreaterThan(9); expect(i.text).not.toMatch(/^(jeweils|ergänzende)|\.{3}/) }
  })
  it('finds what may not stand side by side', () => {
    for (const [a, b] of [['5', '6'], ['5', '7'], ['8', '7'], ['4', '30'], ['1', '50'], ['442', '445'], ['A', 'B']]) { expect(excluded(a, b), `${a} ${b}`).toBe(true); expect(excluded(b, a)).toBe(true) }
    for (const [a, b] of [['1', '5'], ['1', '7'], ['3', '5'], ['1', '1'], ['410', '420']]) expect(excluded(a, b), `${a} ${b}`).toBe(false)
  })
  it('§ 6a: 25 or 15 % less, but not for surcharge J', () => { expect(reductionOf('1', 1072, 25)).toBe(268); expect(reductionOf('1', 1072, 15)).toBe(161); expect(reductionOf('J', 466, 25)).toBe(0) })
})

describe('totals, bank code and cells', () => {
  const l = (kind: Line['kind'], amount: number, vat: number, reduction = 0) => ({ kind, amount, vat, reduction })
  it('VAT is added to fees and taken out of own prices', () => {
    expect(totals([l('goae', 1072, 0), l('goae', 2011, 0)])).toEqual({ taxes: [{ rate: 0, net: 3083, tax: 0 }], reduction: 0, total: 3083 })
    expect(totals([l('goae', 1072, 19)]).taxes).toEqual([{ rate: 19, net: 1072, tax: 204 }]) // 203.68
    expect(totals([l('item', 11900, 19)]).taxes).toEqual([{ rate: 19, net: 10000, tax: 1900 }])
    const mix = totals([l('goae', 1072, 0, 268), l('item', 5000, 19), l('expense', 1250, 0)])
    expect(mix).toEqual({ taxes: [{ rate: 0, net: 2054, tax: 0 }, { rate: 19, net: 4202, tax: 798 }], reduction: 268, total: 7054 })
  })
  it('own prices always add up to the price', () => { for (let p = 1; p < 3000; p++) expect(totals([l('item', p, 19)]).total).toBe(p) })
  it('IBAN check digits', () => {
    for (const ok of ['DE89370400440532013000', 'GB82WEST12345698765432', 'AE070331234567890123456']) expect(isIban(ok), ok).toBe(true)
    for (const no of ['DE88370400440532013000', 'DE8937040044053201300', 'DE98370400440532013000', '', 'GB82WEST12345698765423']) expect(isIban(no), no).toBe(false)
  })
  it('EPC069-12 content, line by line', () => {
    expect(epc({ bic: null, accountHolder: 'Praxis Müller', iban: 'DE89370400440532013000' }, 123405, 'Rechnung 2027-00001')).toBe('BCD\n002\n1\nSCT\n\nPraxis Müller\nDE89370400440532013000\nEUR1234.05\n\n\nRechnung 2027-00001')
    expect(epc({ bic: 'COBADEFFXXX', accountHolder: 'x'.repeat(90), iban: 'DE89370400440532013000' }, 7, 'y'.repeat(200)).split('\n').map((s) => s.length)).toEqual([3, 3, 1, 3, 11, 70, 22, 7, 0, 0, 140])
  })
  it('no cell can be a formula', () => {
    for (const s of ['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', ' =1', '\r=1', '＝1']) expect(cell(s).replace(/^"/, ''), JSON.stringify(s)).toMatch(/^'/)
    expect(cell('=HYPERLINK("http://x";"y")')).toBe(`"'=HYPERLINK(""http://x"";""y"")"`); expect(cell('a;b')).toBe('"a;b"'); expect(cell('2027-00001')).toBe('2027-00001'); expect(cell(null)).toBe('')
  })
  it('hints for a person to check', () => {
    const x = (nr: string, more = {}) => ({ kind: 'goae', nr, date: '2027-01-04', qty: 1, vat: 0, ...more }) as Line
    expect(hints([x('5'), x('6')])).toEqual([{ code: 'exclusion', a: '5', b: '6' }]); expect(hints([x('5'), x('6', { date: '2027-01-05' })])).toEqual([])
    expect(hints([x('1'), x('1')])).toEqual([{ code: 'time', a: '1' }]); expect(hints([x('1', { detail: '9:10 Uhr' }), x('1', { detail: '16:30 Uhr' })])).toEqual([]); expect(hints([x('1', { requested: true })])).toEqual([{ code: 'vat' }])
  })
})

describe('invoices', () => {
  let t: Awaited<ReturnType<typeof setup>>, doc: any, other: any, nurse: any, desk: any, auditor: any, pid = '', item = ''
  const today = () => localAt('DE').slice(0, 10), year = () => today().slice(0, 4)
  const SETTINGS = { name: 'Test Practice', street: 'Musterweg 1', zip: '12345', city: 'Musterstadt', taxNumber: '12/345/67890', accountHolder: 'Test Practice', iban: 'DE89 3704 0044 0532 0130 00', termDays: 30 }
  const line = (more = {}) => ({ kind: 'goae', nr: '1', date: today(), factor: 230, ...more })
  const draft = (more = {}) => ({ recipientName: 'Test Person', recipientAddress: 'Weg 2\n12345 Musterstadt', diagnosis: 'Secret diagnosis', lines: [line()], ...more })
  const create = async (more = {}, c = doc, p = pid) => { const r = await c.post(`/patients/${p}/invoices`, draft(more)); expect(r.status, JSON.stringify(r.json)).toBe(201); return r.data.id as string }
  const issue = async (id: string, c = doc) => c.post(`/invoices/${id}/issue`, { version: (await c.get('/invoices/' + id)).data.version })
  const issued = async (more = {}, c = doc, p = pid) => { const id = await create(more, c, p), r = await issue(id, c); expect(r.status, JSON.stringify(r.json)).toBe(200); return { id, number: r.data.number as string } }
  /** Moves the due date into the past. The rule against changes is lifted for this one statement. */
  const overdue = async (id: string) => {
    const rule = (await t.DB.prepare("SELECT sql FROM sqlite_master WHERE name = 'invoices_fixed'").first<any>()).sql
    await t.DB.batch([t.DB.prepare('DROP TRIGGER invoices_fixed'), t.DB.prepare('UPDATE invoices SET due_on = ? WHERE id = ?').bind(addDays(today(), -1), id), t.DB.prepare(rule)])
  }
  beforeAll(async () => {
    t = await setup({ country: 'DE' }); doc = await t.member('physician', 'Doc'); other = await t.member('physician', 'Second'); nurse = await t.member('nurse', 'Nurse'); desk = await t.member('reception', 'Desk'); auditor = await t.member('auditor', 'Audit')
    pid = (await desk.post('/patients', person({ address: 'Weg 2' }))).data.id
  })
  afterAll(() => t.mf.dispose())

  it('cannot be issued before the details are complete, and says which are missing', async () => {
    const id = await create(), r = await issue(id)
    expect(r.status).toBe(409); expect(r.json.missing).toEqual(['street', 'zip', 'city', 'taxNumber', 'accountHolder', 'iban'])
    expect((await t.admin.put('/billing/settings', { ...SETTINGS, iban: 'DE88370400440532013000' })).status).toBe(400)
    expect((await t.admin.put('/billing/settings', { ...SETTINGS, taxNumber: '' })).data.missing).toEqual(['taxNumber']); expect((await issue(id)).json.missing).toEqual(['taxNumber'])
    expect((await t.admin.put('/billing/settings', SETTINGS)).data.missing).toEqual([])
    const noAddress = await create({ recipientAddress: '' }); expect((await issue(noAddress)).json.error).toBe('address_missing')
    expect((await issue(id)).data.number).toBe(`${year()}-00001`); await doc.post(`/invoices/${noAddress}/delete`)
    const raw = (await t.DB.prepare('SELECT details FROM billing_settings').first<any>()).details; expect(raw).not.toContain('Muster'); expect(raw).not.toContain('DE89')
  })
  it('own services: only the admin sets them, prices come from the list', async () => {
    expect((await doc.post('/billing/items', { name: 'x', price: 100, vat: 0 })).status).toBe(403)
    for (const bad of [{ price: 0 }, { price: 1.5 }, { price: '100' }, { vat: 7 }, { name: '' }]) expect((await t.admin.post('/billing/items', { name: 'x', price: 100, vat: 0, ...bad })).status, JSON.stringify(bad)).toBe(400)
    item = (await t.admin.post('/billing/items', { name: 'Certificate', price: 11900, vat: 19 })).data.id
    const id = await create({ lines: [{ kind: 'item', itemId: item, date: today(), price: 1, single: 1, vat: 0 }] }), d = (await doc.get('/invoices/' + id)).data
    expect(d.total).toBe(11900); expect(d.taxes).toEqual([{ rate: 19, net: 10000, tax: 1900 }])
    await t.admin.put('/billing/items/' + item, { name: 'Certificate', price: 11900, vat: 19, active: false })
    expect((await doc.post(`/patients/${pid}/invoices`, draft({ lines: [{ kind: 'item', itemId: item, date: today() }] }))).status).toBe(400)
    expect((await doc.put('/invoices/' + id, draft({ version: 1, lines: [{ kind: 'item', itemId: item, date: today() }] }))).data.total).toBe(11900); await doc.post(`/invoices/${id}/delete`)
  })
  it('amounts are worked out by the server', async () => {
    const id = await create({ stay: 'hospital', lines: [line({ amount: 1, single: 1 }), line({ nr: 'J', factor: 100 }), { kind: 'expense', date: today(), text: 'Special dressing', amount: 1250 }] }), d = (await doc.get('/invoices/' + id)).data
    const j = fee(g('J').points, 100); expect(d.doc.lines.map((l: any) => [l.amount, l.reduction])).toEqual([[1072, 268], [j, 0], [1250, 0]]); expect(d.total).toBe(1072 - 268 + j + 1250); await doc.post(`/invoices/${id}/delete`)
  })
  it('refuses what the fee schedule does not allow, and names the line', async () => {
    for (const [bad, says] of [
      [line({ factor: 231 }), 'written reason'], [line({ factor: 231, reason: 'short' }), 'written reason'], [line({ factor: 351, reason: 'A long enough reason' }), 'not allowed'], [line({ nr: '2', factor: 181 }), 'written reason'], [line({ nr: '2', factor: 230 + 21, reason: 'A long enough reason' }), 'not allowed'],
      [line({ nr: '437', factor: 116 }), 'written reason'], [line({ nr: 'A', factor: 230 }), 'not allowed'], [line({ nr: '9999' }), 'not in the list'], [line({ nr: '410' }), 'Name the organ'], [line({ factor: 'NaN' }), 'not allowed'], [line({ qty: 0 }), 'number of services'], [line({ qty: 1.5 }), 'number of services'], [line({ vat: 7 }), 'VAT rate'],
      [line({ date: addDays(today(), 1) }), 'future'], [line({ date: '2026-02-30' }), 'real date'], [{ kind: 'expense', date: today(), text: 'x', amount: 2557 }, 'receipt'], [{ kind: 'expense', date: today(), text: 'x', amount: -5 }, 'amount'], [{ kind: 'other', date: today() }, 'one of'], [null, '100 lines'],
    ] as const) { const r = await doc.post(`/patients/${pid}/invoices`, draft({ lines: [line(), bad] })); expect(r.status, JSON.stringify(bad)).toBe(400); expect(r.json.message).toContain(says); expect(r.json.line).toBe(2) }
    for (const lines of [[], 'x', Array(101).fill(line())]) expect((await doc.post(`/patients/${pid}/invoices`, draft({ lines }))).status).toBe(400)
    const id = await create({ lines: [line({ factor: 350, reason: 'Interpreter needed, twice the usual time' }), line({ nr: '410', factor: 230, detail: 'Leber' }), { kind: 'expense', date: today(), text: 'x', amount: 2557, receipt: true }] }); await doc.post(`/invoices/${id}/delete`)
  })
  it('drafts can be changed and deleted, and two people do not overwrite each other', async () => {
    const id = await create(); expect((await nurse.put('/invoices/' + id, draft({ version: 1, diagnosis: 'New' }))).status).toBe(200)
    expect((await doc.put('/invoices/' + id, draft({ version: 1 }))).json.error).toBe('changed_elsewhere'); expect((await doc.post(`/invoices/${id}/issue`, { version: 1 })).json.error).toBe('changed_elsewhere')
    expect((await doc.get('/invoices/' + id)).data.doc.diagnosis).toBe('New'); expect((await doc.post(`/invoices/${id}/delete`)).status).toBe(200); expect((await doc.get('/invoices/' + id)).status).toBe(404)
  })
  it('numbers have no gaps and no doubles when everybody issues at once', async () => {
    const ids: string[] = []; for (let i = 0; i < 12; i++) ids.push(await create())
    const once = (id: string) => doc.post(`/invoices/${id}/issue`, { version: 1 }), done = await Promise.all(ids.flatMap((id) => [once(id), once(id)]))
    expect(done.filter((r: any) => r.status === 200)).toHaveLength(12); expect(done.filter((r: any) => r.status === 409)).toHaveLength(12)
    const seq = (await t.DB.prepare('SELECT seq FROM invoices WHERE seq IS NOT NULL ORDER BY seq').all<any>()).results.map((r) => r.seq); expect(seq).toEqual(seq.map((_, i) => i + 1))
  })
  it('an issued invoice stays as it is, even for direct database access', async () => {
    const { id } = await issued()
    expect((await doc.put('/invoices/' + id, draft({ version: 1 }))).status).toBe(409); expect((await doc.post(`/invoices/${id}/delete`)).status).toBe(409); expect((await issue(id)).status).toBe(409)
    for (const set of ['total = 1', "document = 'x'", "number = 'x'", 'seq = 999', "due_on = '2099-01-01'", "patient_id = 'x'", "status = 'draft', number = NULL", "content_hash = 'x'", "currency = 'USD'", "taxes = '[]'"]) await expect(t.DB.prepare(`UPDATE invoices SET ${set} WHERE id = ?`).bind(id).run(), set).rejects.toThrow()
    await expect(t.DB.prepare('DELETE FROM invoices WHERE id = ?').bind(id).run()).rejects.toThrow('issued'); await expect(t.DB.prepare('DELETE FROM ehr_patients WHERE id = ?').bind(pid).run()).rejects.toThrow()
    await t.admin.put('/billing/settings', { ...SETTINGS, name: 'New Name' }); const d = (await doc.get('/invoices/' + id)).data; expect(d.doc.issuer.name).toBe('Test Practice'); expect(d.intact).toBe(true); await t.admin.put('/billing/settings', SETTINGS)
  })
  it('content is encrypted, and a change behind the back of the app shows', async () => {
    const { id } = await issued(), row = await t.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(id).first<any>()
    expect(JSON.stringify(row)).not.toContain('Secret diagnosis'); expect(JSON.stringify(row)).not.toContain('Musterstadt')
    await overdue(id); expect((await doc.get('/invoices/' + id)).data.intact).toBe(false)
  })
  it('is cancelled once, by a document with the next number', async () => {
    const { id, number } = await issued(), all = await Promise.all([1, 2, 3].map(() => doc.post(`/invoices/${id}/cancel`, { reason: 'Wrong recipient' })))
    expect(all.map((r: any) => r.status).sort()).toEqual([201, 409, 409]); const c = all.find((r: any) => r.status === 201).data
    expect(Number(c.number.slice(-5))).toBe(Number(number.slice(-5)) + 1)
    const d = (await doc.get('/invoices/' + c.id)).data; expect(d.total).toBe(-1072); expect(d.kind).toBe('cancellation'); expect(d.doc.cancels.number).toBe(number); expect(d.doc.lines[0].amount).toBe(-1072); expect(d.intact).toBe(true); expect(d.qr).toBe(null)
    const old = (await doc.get('/invoices/' + id)).data; expect(old.state).toBe('cancelled'); expect(old.intact).toBe(true); expect(old.partner.number).toBe(c.number)
    expect((await doc.post(`/invoices/${c.id}/cancel`, { reason: 'again' })).status).toBe(409); expect((await desk.post(`/invoices/${id}/payments`, { amount: 1, paidOn: today(), method: 'cash' })).status).toBe(409)
  })
  it('payments: in part, in full, never too much, also at the same moment', async () => {
    const { id } = await issued(), pay = (amount: unknown, more = {}) => desk.post(`/invoices/${id}/payments`, { amount, paidOn: today(), method: 'transfer', ...more }), state = async () => (await desk.get(`/invoices/${id}/payments`)).data
    expect((await state()).state).toBe('issued'); expect((await pay(500)).status).toBe(201); expect((await state()).state).toBe('part_paid')
    for (const x of [0, 1.5, '5', null]) expect((await pay(x)).status).toBe(400); expect((await pay(5, { paidOn: addDays(today(), 1) })).status).toBe(400); expect((await pay(5, { method: 'x' })).status).toBe(400); expect((await pay(573)).status).toBe(409)
    expect((await Promise.all([1, 2, 3, 4].map(() => pay(572)))).map((r: any) => r.status).sort()).toEqual([201, 409, 409, 409]); expect(await state()).toMatchObject({ state: 'paid', paid: 1072 })
    expect((await pay(-1073)).status).toBe(409); expect((await pay(-72)).status).toBe(201); expect((await state()).state).toBe('part_paid')
    await doc.post(`/invoices/${id}/cancel`, { reason: 'Wrong' }); expect((await pay(-1000)).status).toBe(201); expect((await state()).paid).toBe(0)
    await expect(t.DB.prepare('UPDATE invoice_payments SET amount = 1').run()).rejects.toThrow(); await expect(t.DB.prepare('DELETE FROM invoice_payments').run()).rejects.toThrow()
  })
  it('reminders go up one step at a time, only when overdue, without health data', async () => {
    const { id, number } = await issued(), remind = () => desk.post(`/invoices/${id}/reminders`, { days: 14 }); expect((await remind()).json.error).toBe('not_overdue')
    await overdue(id); expect((await desk.get('/billing/invoices?view=overdue')).data.invoices.map((r: any) => r.number)).toContain(number)
    await desk.post(`/invoices/${id}/payments`, { amount: 72, paidOn: today(), method: 'cash' })
    const r = await remind(); expect(r.data.level).toBe(1); expect((await remind()).json.error).toBe('not_overdue')
    const letter = (await desk.get(`/invoices/${id}/reminders/${r.data.id}`)).data; expect(letter).toMatchObject({ level: 1, open: 1000, number, dueOn: addDays(today(), 14) }); expect(JSON.stringify(letter)).not.toMatch(/Secret|lines|Beratung/); expect(letter.qr.length).toBeGreaterThan(20)
    for (const level of [2, 3]) { await t.DB.prepare('UPDATE invoice_reminders SET due_on = ? WHERE invoice_id = ?').bind(addDays(today(), -1), id).run(); expect((await remind()).data.level).toBe(level) }
    await t.DB.prepare('UPDATE invoice_reminders SET due_on = ? WHERE invoice_id = ?').bind(addDays(today(), -1), id).run(); expect((await remind()).json.error).toBe('last_level')
  })
  it('roles: the desk sees money, not treatments; admin and auditor see no invoice', async () => {
    const { id } = await issued(), list = await desk.get('/billing/invoices?view=all'); expect(list.status).toBe(200); expect(JSON.stringify(list.json)).not.toMatch(/Secret|Beratung|document/)
    const status = async (c: any) => [await c.get('/invoices/' + id), await c.get(`/patients/${pid}/invoices`), await c.post(`/patients/${pid}/invoices`, draft()), await c.post(`/invoices/${id}/issue`), await c.post(`/invoices/${id}/cancel`, { reason: 'Because' }), await c.get('/billing/invoices?view=drafts'), await c.get('/billing/catalogue')].map((r) => r.status)
    expect(await status(desk)).toEqual(Array(7).fill(403)); expect(await status(auditor)).toEqual(Array(7).fill(403)); expect((await status(t.admin)).slice(0, 6)).toEqual(Array(6).fill(403))
    for (const c of [t.admin, auditor]) { expect((await c.get('/billing/invoices')).status).toBe(403); expect((await c.get(`/invoices/${id}/payments`)).status).toBe(403); expect((await c.post(`/invoices/${id}/payments`, { amount: 1, paidOn: today(), method: 'cash' })).status).toBe(403) }
    for (const c of [doc, nurse, desk, auditor]) { expect((await c.get('/billing/settings')).status).toBe(403); expect((await c.put('/billing/settings', SETTINGS)).status).toBe(403) }
    for (const c of [nurse, desk, auditor]) { expect((await c.get('/billing/totals')).status).toBe(403); expect((await c.get('/billing/export?from=2026-01-01&to=2026-12-31')).status).toBe(403) }
    for (const p of ['/billing/invoices', '/billing/settings', '/billing/totals', '/billing/export', '/billing/catalogue', '/invoices/' + id]) expect((await t.client().get(p)).status, p).toBe(401)
    const d = await create(); expect((await desk.get(`/invoices/${d}/payments`)).status).toBe(404); await doc.post(`/invoices/${d}/delete`)
  })
  it('restricted records: only the care team or emergency access opens the invoice', async () => {
    const vip = (await doc.post('/patients', person())).data.id; await doc.post(`/patients/${vip}/encounters`, { type: 'outpatient', reason: 'x', clinicianId: doc.id })
    expect((await doc.post(`/patients/${vip}/privacy`, { restricted: true, vip: true, hieOptOut: false })).status).toBe(200); const { id } = await issued({}, doc, vip)
    for (const r of [await other.get('/invoices/' + id), await other.get(`/patients/${vip}/invoices`), await other.post(`/invoices/${id}/cancel`, { reason: 'Because' })]) expect(r.json.error).toBe('restricted')
    expect((await other.post(`/patients/${vip}/break-glass`, { reason: 'Unconscious in the emergency room' })).status).toBe(201); expect((await other.get('/invoices/' + id)).status).toBe(200)
  })
  it('another clinic sees nothing', async () => {
    const { id } = await issued({}), remind = 'r'
    await t.DB.batch([t.DB.prepare("INSERT INTO ehr_facilities (id,name,country,created_at) VALUES ('f2','Two','DE','x')"), t.DB.prepare("UPDATE ehr_staff SET facility_id = 'f2' WHERE id = ?").bind(other.id)])
    for (const [m, p] of [['get', `/invoices/${id}`], ['get', `/invoices/${id}/payments`], ['get', `/invoices/${id}/reminders/${remind}`], ['get', `/patients/${pid}/invoices`], ['put', `/invoices/${id}`], ['post', `/patients/${pid}/invoices`], ['post', `/invoices/${id}/issue`], ['post', `/invoices/${id}/cancel`], ['post', `/invoices/${id}/delete`], ['post', `/invoices/${id}/payments`], ['post', `/invoices/${id}/reminders`]]) expect((await other[m](p, { reason: 'Because' })).status, m + p).toBe(404)
    expect((await other.get('/billing/invoices?view=all')).data.invoices).toEqual([]); expect((await other.get('/billing/catalogue')).data.items).toEqual([]); expect((await other.get('/billing/totals')).data).toMatchObject({ months: [], open: [] })
    const csv = await (await t.app.request(`/api/ehr/billing/export?from=2020-01-01&to=2099-12-31`, { headers: { Cookie: other.cookie() } }, t.env)).text(); expect(csv.trim().split('\r\n')).toHaveLength(1)
    await t.DB.prepare('UPDATE ehr_staff SET facility_id = (SELECT facility_id FROM ehr_staff WHERE id = ?) WHERE id = ?').bind(doc.id, other.id).run()
  })
  it('an appointment has to belong to the patient', async () => { expect((await doc.post(`/patients/${pid}/invoices`, draft({ bookingId: 'nope' }))).status).toBe(400) })
  it('totals and CSV agree with the invoices', async () => {
    const d = (await doc.get('/billing/totals')).data, m = d.months.find((x: any) => x.month === today().slice(0, 7)), sum = (await t.DB.prepare("SELECT SUM(total) AS n, COUNT(*) AS c FROM invoices WHERE status <> 'draft'").first<any>())
    expect(m.billed).toBe(sum.n); expect(m.invoices + m.cancellations).toBe(sum.c)
    await t.DB.prepare("UPDATE ehr_patients SET mrn = '=1+1' WHERE id = ?").bind(pid).run()
    const r = await t.app.request(`/api/ehr/billing/export?from=${today()}&to=${today()}`, { headers: { Cookie: doc.cookie() } }, t.env), rows = (new TextDecoder('utf-8', { ignoreBOM: true, fatal: false }).decode(await r.arrayBuffer())).trimEnd().split('\r\n')
    expect(r.headers.get('Content-Type')).toContain('text/csv'); expect(r.headers.get('Content-Disposition')).toMatch(/^attachment/); expect(rows[0].startsWith('\ufeffBelegnummer;')).toBe(true); expect(rows).toHaveLength(sum.c + 1); expect(rows.every((x) => x.split(';').length === 13)).toBe(true)
    expect(rows[1]).toContain(";'=1+1;EUR;10,72;0,00;;0,00;10,72;"); expect(rows.join()).not.toMatch(/Secret|Person/); expect(rows.slice(1).reduce((n, x) => n + Math.round(Number(x.split(';')[11].replace(',', '.')) * 100), 0)).toBe(sum.n)
    const pay = await (await t.app.request(`/api/ehr/billing/export?type=payments&from=${today()}&to=${today()}`, { headers: { Cookie: doc.cookie() } }, t.env)).text(); expect(pay).toContain('Überweisung'); expect((await doc.get('/billing/export?from=x&to=y')).status).toBe(400)
  })
  it('every view and step is in the access log', async () => {
    const seen = new Set((await t.DB.prepare('SELECT action, resource FROM ehr_audit').all<any>()).results.map((r) => r.action + ' ' + r.resource))
    for (const x of ['create invoice', 'update invoice', 'delete invoice', 'view invoice', 'view invoices', 'issue invoice', 'cancel invoice', 'payment invoice', 'refund invoice', 'reminder invoice', 'view invoice_payments', 'view invoice_reminder', 'view invoice_totals', 'export invoices', 'export invoice_payments', 'update billing_settings', 'create billing_item', 'update billing_item']) expect(seen, x).toContain(x)
  })
})

describe('a clinic outside Germany', () => {
  it('has its own services and currency, and no German fee schedule', async () => {
    const t = await setup({ country: 'EG' }), doc = await t.member('physician', 'Doc'), pid = (await doc.post('/patients', person())).data.id, date = localAt('EG').slice(0, 10)
    try {
      expect((await t.admin.get('/billing/settings')).data).toMatchObject({ currency: 'EGP', missing: ['street', 'zip', 'city'] }); expect((await doc.get('/billing/catalogue')).data.goae).toEqual([])
      expect((await t.admin.put('/billing/settings', { name: 'Clinic', street: 'Street 1', zip: '1', city: 'Hurghada', currency: 'JPY', termDays: 14 })).status).toBe(400)
      expect((await t.admin.put('/billing/settings', { name: 'Clinic', street: 'Street 1', zip: '1', city: 'Hurghada', currency: 'EGP', termDays: 14, prefix: 'HRG-' })).status).toBe(200)
      const itemId = (await t.admin.post('/billing/items', { name: 'Consultation', price: 114000, vat: 14 })).data.id, lines = [{ kind: 'item', itemId, date }], b = { recipientName: 'A', recipientAddress: 'B', lines }
      for (const bad of [{ kind: 'goae', nr: '1', factor: 230, date }, { kind: 'expense', text: 'x', amount: 5, date }]) expect((await doc.post(`/patients/${pid}/invoices`, { ...b, lines: [bad] })).status).toBe(400)
      const { id } = (await doc.post(`/patients/${pid}/invoices`, b)).data; expect((await doc.post(`/invoices/${id}/issue`, { version: 1 })).data.number).toBe(`HRG-${date.slice(0, 4)}-00001`)
      expect((await doc.get('/invoices/' + id)).data).toMatchObject({ currency: 'EGP', total: 114000, taxes: [{ rate: 14, net: 100000, tax: 14000 }], qr: null })
    } finally { await t.mf.dispose() }
  })
})
