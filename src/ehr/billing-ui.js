/**
 * Invoices: list, editor, print view, payments, reminders, settings. Loaded before client.js, which hands over its helpers.
 * The server does all arithmetic. This file only turns "12,50" into 1250 and back.
 */
function createBilling({ me, api, guard, form, table, cells, card, fold, tag, empty, can, shell, patient, newTab }) {
  const { L, E, h, toast, locale, day } = UI
  const short = (d) => (d ? day(d, { dateStyle: 'medium' }) : '')
  const money = (cents, currency) => new Intl.NumberFormat(locale(), { style: 'currency', currency }).format(cents / 100)
  /** Whole hundredths from what people type, or NaN. Never through a decimal number. */
  const hundredths = (s) => { const m = /^\s*(\d{1,7})(?:[.,](\d{1,2}))?\s*$/.exec(s); return m ? Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0')) : NaN }
  const plain = (n) => `${Math.floor(n / 100)}${UI.lang() === 'de' ? ',' : '.'}${String(n % 100).padStart(2, '0')}`
  const factorText = (f) => plain(f).replace(/0$/, '')
  const STATE = { draft: ['Draft', 'warn'], issued: ['Not paid yet', ''], part_paid: ['Partly paid', 'warn'], paid: ['Paid', 'good'], overdue: ['Overdue', 'bad'], cancelled: ['Invoice cancelled', ''], cancellation: ['Cancellation document', ''] }
  const state = (s) => tag(L(STATE[s][0]), STATE[s][1])
  const METHODS = () => [['transfer', L('Bank transfer')], ['cash', L('Cash')], ['card', L('Card')], ['other', L('Other method')]]
  const LEVELS = () => [null, L('Friendly reminder'), L('Dunning letter'), L('Last dunning letter')]
  const small = (label, fn, main) => h('button', { type: 'button', class: 'small' + (main ? ' main' : ''), onclick: guard(fn) }, label)
  let catalogue = null
  const loadCatalogue = async () => (catalogue = catalogue || await api('/billing/catalogue'))

  // --- Overview -----------------------------------------------------------------------------------------------------
  async function overview(view = 'open', q = '') {
    const pay = can('billing:pay'), d = pay ? await api(`/billing/invoices?view=${view}&q=${encodeURIComponent(q)}`) : null
    const pick = (v, t) => h('button', { 'aria-pressed': String(view === v), class: view === v ? 'main' : '', onclick: guard(() => overview(v, q)) }, t)
    const search = h('input', { type: 'search', value: q, 'aria-label': L('Search invoices'), placeholder: L('Number, name or MRN') })
    shell('billing', h('h1', {}, L('Invoices')), h('br'),
      pay && card(null, h('div', { class: 'row' }, pick('open', L('Not paid yet')), pick('overdue', L('Overdue')), can('billing:write') && pick('drafts', L('Drafts')), pick('all', L('All')),
        h('form', { class: 'row push', onsubmit: guard(async (e) => { e.preventDefault(); await overview(view, search.value.trim()) }) }, search, h('button', { type: 'submit' }, L('Search')))), h('br'),
      d.invoices.length ? table([L('Number'), L('Patient'), L('Issued on'), L('To pay by'), L('Total'), L('Open amount'), L('Status'), ''], d.invoices.map((r) => cells(r.number || '–', [`${r.family_name}, ${r.given_name}`, h('div', { class: 'mute' }, r.mrn)], short(r.issued_on), short(r.due_on), money(r.total, r.currency),
        r.status === 'issued' && r.kind === 'invoice' ? money(r.total - r.paid, r.currency) : '', [state(r.state), r.level ? h('div', { class: 'mute' }, LEVELS()[r.level]) : ''], small(L('Open'), () => show(r.id))))) : empty(L('No invoices here.')),
      can('billing:write') && h('p', { class: 'mute' }, L('Write a new invoice from the patient record, tab "Invoices", or from a finished appointment in the calendar.'))),
      can('billing:totals') && card(null, fold(L('Totals for each month'), totals)), can('billing:totals') && card(null, fold(L('Export for the tax adviser (CSV)'), exporter)),
      can('billing:setup') && card(null, fold(L('The clinic\'s details for invoices'), settings)), can('billing:setup') && card(null, fold(L('Own services and prices'), services)))
  }
  /** Content that arrives later, inside a part of the page that is there at once. */
  const later = (load) => { const box = h('div', {}); guard(async () => box.replaceChildren(...[await load()].flat(3).filter(Boolean)))(); return box }

  function totals(year) {
    const box = later(async () => {
      const d = await api('/billing/totals' + (year ? '?year=' + year : '')), go = (y) => box.replaceWith(totals(y))
      return [h('div', { class: 'row' }, h('button', { class: 'small', 'aria-label': L('Back'), onclick: () => go(d.year - 1) }, '←'), h('strong', {}, String(d.year)), h('button', { class: 'small', 'aria-label': L('Forward'), onclick: () => go(d.year + 1) }, '→')),
        d.open.map((o) => h('p', {}, L`Open now: ${money(o.open, o.currency)}, of this overdue: ${money(o.overdue, o.currency)}`)),
        d.months.length ? table([L('Month'), L('Invoices'), L('Cancellations'), L('Billed'), L('VAT in it'), L('Received')], d.months.map((m) => cells(day(m.month + '-01', { month: 'long', year: 'numeric' }), String(m.invoices), String(m.cancellations), money(m.billed, m.currency), money(m.tax, m.currency), money(m.received, m.currency)))) : empty(L('No invoices in this year.'))]
    })
    return box
  }
  function exporter() {
    const y = new Date().getFullYear(), links = h('div', { class: 'row wide' })
    const f = h('div', { class: 'grid' }, ...['from', 'to'].map((n) => h('label', {}, h('span', {}, n === 'from' ? L('From') : L('To')), h('input', { type: 'date', name: n, value: n === 'from' ? `${y}-01-01` : `${y}-12-31`, onchange: () => draw() }))), links)
    const draw = () => { const [from, to] = [...f.querySelectorAll('input')].map((i) => i.value); links.replaceChildren(...(from && to ? [['invoices', L('Invoices')], ['payments', L('Payments')]].map(([t, l]) => h('a', { class: 'button', download: true, href: `/api/ehr/billing/export?type=${t}&from=${from}&to=${to}` }, l)) : [])) }
    draw(); return h('div', {}, f, h('p', { class: 'mute' }, L('Contains record numbers instead of names, and no diagnoses.')))
  }
  const DETAILS = () => ({ name: L('Name of the clinic or doctor'), street: L('Street and number'), zip: L('Postcode'), city: L('Town'), taxNumber: L('Tax number or VAT number'), accountHolder: L('Account holder'), iban: L('IBAN') })
  const gaps = (list) => list.map((k) => DETAILS()[k]).join(', ')
  const settings = () => later(async () => {
    const d = await api('/billing/settings'), T = DETAILS(), v = (k, o) => [k, T[k], { value: d[k] || '', required: ['name', 'street', 'zip', 'city', ...(me.country === 'DE' ? ['taxNumber', 'accountHolder', 'iban'] : [])].includes(k), ...o }]
    return [d.missing.length ? h('div', { class: 'box warn' }, L`Still missing, no invoice can be issued: ${gaps(d.missing)}`) : null,
      form([v('name'), v('street'), v('zip'), v('city'), ['phone', L('Phone'), { value: d.phone || '' }], ['email', L('Email'), { value: d.email || '', type: 'email' }], v('taxNumber'), v('accountHolder'), v('iban'), ['bic', L('BIC (optional)'), { value: d.bic || '' }],
        ['currency', L('Currency'), { choices: d.currencies.map((c) => [c, c]), value: d.currency }], ['termDays', L('Days to pay'), { value: String(d.termDays), mode: 'numeric' }], ['prefix', L('Letters before the number (optional)'), { value: d.prefix, max: 8 }], ['footer', L('Note at the end of each invoice (optional)'), { type: 'area', wide: true, value: d.footer || '' }]],
      L('Save'), async (x) => { const r = await api('/billing/settings', 'PUT', { ...x, termDays: Number(x.termDays) }); catalogue = null; toast(r.missing.length ? L`Still missing, no invoice can be issued: ${gaps(r.missing)}` : L('Saved')) }),
      h('p', { class: 'mute' }, L('Issued invoices keep the details they were issued with.'))].filter(Boolean)
  })
  const vatChoices = () => (me.country === 'DE' ? [['0', L('No VAT')], ['19', '19 %']] : null)
  function services() {
    const box = later(async () => {
      catalogue = null
      const d = await loadCatalogue(), again = () => box.replaceWith(services())
      const edit = (x) => form([['name', L('Name'), { required: true, value: x?.name || '', wide: true, max: 200 }], ['price', L`Price with VAT (${d.currency})`, { required: true, mode: 'decimal', value: x ? plain(x.price) : '' }], ['vat', L('VAT in percent'), vatChoices() ? { choices: vatChoices(), value: String(x?.vat ?? 0) } : { mode: 'numeric', value: String(x?.vat ?? 0) }],
        ...(x ? [['active', L('Offer this service'), { type: 'checkbox', checked: !!x.active }]] : [])], x ? L('Save') : L('Add'), async (y) => { await api('/billing/items' + (x ? '/' + x.id : ''), x ? 'PUT' : 'POST', { ...y, price: hundredths(y.price), vat: Number(y.vat) }); toast(L('Saved')); again() })
      return [me.country === 'DE' && h('div', { class: 'box warn' }, L('Doctors have to bill medical services by the official fee schedule (GOÄ). Use own prices only for services it does not cover, and ask an expert if you are not sure.')),
        d.items.map((x) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, x.name), money(x.price, d.currency), h('span', { class: 'mute' }, x.vat ? L`includes ${x.vat} % VAT` : L('No VAT')), !x.active && tag(L('Not offered'), '')), fold(L('Change'), () => edit(x)))), fold(L('Add service'), () => edit())].flat().filter(Boolean)
    })
    return box
  }

  // --- In the record ---------------------------------------------------------------------------------------------------
  const inRecord = (id) => later(async () => {
    const d = await api(`/patients/${id}/invoices`)
    return [card(L('Invoices'), h('button', { class: 'main', onclick: guard(() => editor(id)) }, L('New invoice')), h('br'), h('br'),
      d.invoices.length ? table([L('Number'), L('Issued on'), L('Total'), L('Status'), ''], d.invoices.map((r) => cells(r.number || '–', short(r.issued_on || r.created_at.slice(0, 10)), money(r.total, r.currency), state(r.state), small(L('Open'), () => show(r.id))))) : empty(L('No invoices yet.')))]
  })

  // --- Editor ---------------------------------------------------------------------------------------------------------------
  /** `old`: a draft to go on with. `from`: the appointment it starts from. */
  async function editor(patientId, old, from) {
    const [d, cat] = [await api(`/patients/${patientId}/invoices`), await loadCatalogue()], german = me.country === 'DE', by = new Map(cat.goae.map((g) => [g.nr, g])), doc = old?.doc
    const lines = (doc?.lines || []).map((l) => ({ ...l }))
    const box = h('div', {}), hits = h('div', {}), field = (l, key, label, o = {}) => h('label', { class: o.wide ? 'wide' : '' }, h('span', {}, label), h('input', { name: key, type: o.type || 'text', inputmode: o.mode, maxlength: o.max, value: o.value ?? l[key] ?? '', oninput: (e) => { l[key] = o.read ? o.read(e.target.value) : e.target.value; o.after?.() } }))
    let lastDate = from?.date || lines.at(-1)?.date || d.today
    const add = (l) => { lines.push({ date: lastDate, qty: 1, vat: 0, ...l }); draw(); box.lastChild?.querySelector('input')?.focus() }
    const vatField = (l) => h('label', {}, h('span', {}, L('VAT')), h('select', { name: 'vat', onchange: (e) => { l.vat = Number(e.target.value) } }, vatChoices().map(([v, t]) => h('option', { value: v, selected: Number(v) === l.vat }, t))))
    function draw() {
      box.replaceChildren(...lines.map((l, i) => {
        const g = l.kind === 'goae' && by.get(l.nr), limit = g && cat.factors[g.cls].limit
        const reason = g && field(l, 'reason', L('Reason for this multiplier (printed on the invoice)'), { wide: true, max: 1000 })
        const needs = () => reason && (reason.hidden = !(l.factor > limit)); needs()
        const detail = field(l, 'detail', g?.detail ? L('Examined organ or body part *') : L('Addition, for example time or organ'), { max: 200 })
        const requested = l.kind !== 'expense' && h('label', { class: 'check' }, h('span', {}, L('Not medically necessary, at the patient\'s request')), h('input', { type: 'checkbox', name: 'requested', checked: !!l.requested, onchange: (e) => { l.requested = e.target.checked } }))
        return h('fieldset', { class: 'item line' }, h('legend', {}, g ? L`${i + 1}. GOÄ ${g.nr}` : l.kind === 'expense' ? L`${i + 1}. Expense` : L`${i + 1}. Own service`),
          h('div', { class: 'row' }, h('div', { class: 'grow' }, g ? g.text : l.kind === 'item' ? `${l.text}, ${money(l.single, cat.currency)}` : ''), small(L('Remove'), () => { lines.splice(i, 1); draw() })),
          g?.note && h('details', {}, h('summary', {}, L('Official notes')), h('p', { class: 'mute' }, g.note)),
          h('div', { class: 'grid' }, field(l, 'date', L('Date'), { type: 'date', read: (v) => (lastDate = v) }), field(l, 'qty', L('Number of times'), { mode: 'numeric', read: Number }),
            g && field(l, 'factor', L`Multiplier (reason needed above ${factorText(limit)}, at most ${factorText(cat.factors[g.cls].max)})`, { mode: 'decimal', value: factorText(l.factor), read: hundredths, after: needs }),
            l.kind === 'expense' && [field(l, 'text', L('What for'), { max: 200 }), field(l, 'single', L`Actual cost with VAT (${cat.currency})`, { mode: 'decimal', value: l.single ? plain(l.single) : '', read: hundredths })],
            (g?.detail || l.kind !== 'goae') && detail, reason,
            l.kind === 'expense' && h('label', { class: 'check wide' }, h('span', {}, L('Receipt is attached (needed above 25.56 euros)')), h('input', { type: 'checkbox', name: 'receipt', checked: !!l.receipt, onchange: (e) => { l.receipt = e.target.checked } })),
            l.kind === 'expense' && vatField(l), l.kind === 'item' && requested),
          g && h('details', { open: !!(l.analog || l.requested || l.vat || (l.detail && !g.detail)) }, h('summary', {}, L('More: similar service, time, VAT')), h('div', { class: 'grid' }, !g.detail && detail,
            field(l, 'analog', L('Service really given, if this number only stands for a similar one (§ 6 (2) GOÄ)'), { wide: true, max: 500 }), vatField(l), requested)))
      }))
    }
    const query = h('input', { type: 'search', name: 'service', 'aria-label': L('Find a service'), placeholder: german ? L('GOÄ number or word, for example 1 or Ultraschall') : L('Name of the service'), oninput: () => find() })
    function find() {
      const words = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
      if (!words.length) return hits.replaceChildren()
      const own = cat.items.filter((x) => x.active && words.every((w) => x.name.toLowerCase().includes(w))), found = cat.goae.filter((g) => g.nr.toLowerCase() === words.join(' ') || words.every((w) => !/^\d+$/.test(w) && g.text.toLowerCase().includes(w)))
      const hit = (title, price, l) => h('button', { type: 'button', class: 'hit', onclick: () => { query.value = ''; find(); add(l) } }, h('span', {}, title), h('span', { class: 'mute' }, price))
      const all = [...own.map((x) => hit(x.name, money(x.price, cat.currency), { kind: 'item', itemId: x.id, text: x.name, single: x.price, vat: x.vat })), ...found.map((g) => hit(`GOÄ ${g.nr}: ${g.text}`, L`${money(g.single, cat.currency)} simple rate`, { kind: 'goae', nr: g.nr, factor: cat.factors[g.cls].limit }))]
      hits.replaceChildren(...all.slice(0, 25), all.length > 25 ? h('p', { class: 'mute' }, L`${all.length - 25} more. Type another word.`) : '', all.length ? '' : empty(L('Nothing found.')))
    }
    const head = form([
      ['recipientName', L('Invoice to'), { required: true, value: doc?.recipient.name || d.patient.name, max: 200 }], ['recipientAddress', L('Address'), { type: 'area', value: (doc ? doc.recipient.address : d.patient.address) || '', max: 300 }],
      ['doctor', L('Treated by'), { value: (doc ? doc.doctor : from?.doctor || (me.role === 'physician' ? me.name : '')) || '', max: 120 }], ['bookingId', L('Appointment'), { choices: [['', L('None')], ...d.appointments.map((a) => [a.id, `${short(a.date)}, ${a.time}, ${a.visit_name}`])], value: (old ? old.bookingId : from?.id) || '' }],
      ...(german ? [['stay', L('Hospital stay (reduction under § 6a GOÄ)'), { choices: [['none', L('No, outpatient')], ['hospital', L('Yes, 25 % less')], ['own_practice', L('Yes, 15 % less (affiliated doctor or own practice)')]], value: doc?.stay || 'none' }]] : []),
      ['diagnosis', L('Diagnosis on the invoice'), { type: 'area', wide: true, value: doc?.diagnosis || '', max: 2000 }],
    ], L('Save draft and check'), async (x) => {
      try {
        const body = { ...x, version: old?.version, lines: lines.map((l) => ({ ...l, amount: l.single })) }
        const r = await api(old ? '/invoices/' + old.id : `/patients/${patientId}/invoices`, old ? 'PUT' : 'POST', body); await show(r.id)
      } catch (e) { throw e.line ? Object.assign(new Error(L`Line ${e.line}: ${E(e.message)}`), { after: () => {} }) : e }
    })
    head.inputs.recipientAddress.classList.add('low'); head.inputs.diagnosis.classList.add('low')
    if (d.problems.length) head.inputs.diagnosis.after(h('div', { class: 'row chips' }, h('span', { class: 'mute' }, L('Take from the record:')), d.problems.map((p) => h('button', { type: 'button', class: 'small', onclick: (e) => { const t = head.inputs.diagnosis; t.value = (t.value.trim() ? t.value.trim() + '\n' : '') + `${p.description} (${p.icd10})`; e.target.disabled = true } }, `${p.icd10} ${p.description}`))))
    const save = head.lastChild; save.before(h('div', { class: 'wide' }, h('h2', {}, L('Services')), h('p', { class: 'mute' }, german ? L('Laboratory services (section M) and rare services are not in the list yet.') : ''), box, h('div', { class: 'item' }, query, hits), german && small(L('Add expense'), () => add({ kind: 'expense', text: '', single: 0 }))))
    draw()
    shell('billing', h('div', { class: 'row' }, h('h1', {}, old ? L('Change draft') : L('New invoice')), h('span', { class: 'mute' }, `${d.patient.name}, ${d.patient.mrn}`), h('span', { class: 'push' }), small(L('Open record'), () => record(patientId))), h('br'), card(null, head))
  }
  const record = (id) => { newTab('invoices'); return patient(id) }

  // --- One invoice --------------------------------------------------------------------------------------------------------------
  const HINT = {
    exclusion: (x) => L`On the same day, GOÄ ${x.a} and GOÄ ${x.b} may usually not be billed side by side. Read the official notes.`,
    time: (x) => L`GOÄ ${x.a} is billed more than once on a day. Put each one on its own line with its time.`,
    vat: () => L('A service at the patient\'s request is without VAT. Please check: only medical treatment is exempt.'),
  }
  async function show(id) {
    const full = can('billing:write'), d = await api('/invoices/' + id + (full ? '' : '/payments')), again = () => show(id), m = (n) => money(n, d.currency), draft = d.state === 'draft', invoice = d.kind === 'invoice'
    const open = invoice && ['issued', 'part_paid', 'overdue'].includes(d.state) ? d.total - d.paid : 0
    const act = (path, text) => async (x) => { await api(`/invoices/${id}/${path}`, 'POST', x); toast(text); await again() }
    const issue = async () => {
      if (!confirm(L('Issue this invoice? It gets its number and cannot be changed afterwards.'))) return
      try { const r = await api(`/invoices/${id}/issue`, 'POST', { version: d.version }); toast(L`Issued as ${r.number}`); await again() } catch (e) { throw e.missing ? new Error(L`Still missing, no invoice can be issued: ${gaps(e.missing)}`) : e }
    }
    shell('billing', h('div', { class: 'row' }, h('h1', {}, draft ? L('Draft') : invoice ? L`Invoice ${d.number}` : L`Cancellation ${d.number}`), state(d.state), full && h('span', { class: 'push' }), full && small(L('Open record'), () => record(d.patientId))), h('br'),
      d.intact === false && h('div', { class: 'box bad' }, L('The stored content does not match what was issued. Do not use it, and tell the person responsible for the system.')),
      d.partner && h('div', { class: 'box warn row' }, invoice ? L`Cancelled by ${d.partner.number}.` : L`Cancels invoice ${d.partner.number}.`, small(L('Open'), () => show(d.partner.id))),
      d.hints?.length ? h('div', { class: 'box warn' }, h('strong', {}, L('Please check')), h('ul', {}, d.hints.map((x) => h('li', {}, HINT[x.code](x))))) : null,
      full ? card(null, h('div', { class: 'paper' }, page(d)), h('br'), h('div', { class: 'row' }, draft ? [h('button', { class: 'main', onclick: guard(issue) }, L('Issue invoice')), h('button', { onclick: guard(() => editor(d.patientId, d)) }, L('Change')), h('button', { onclick: guard(async () => { if (!confirm(L('Delete this draft?'))) return; await api(`/invoices/${id}/delete`, 'POST'); toast(L('Draft deleted')); await record(d.patientId) }) }, L('Delete draft'))]
        : h('button', { class: 'main', onclick: () => print(page(d)) }, L('Print or save as PDF')))) : card(null, h('p', {}, d.name)),
      !draft && invoice && card(L('Payments'), h('p', {}, L`Total ${m(d.total)}, paid ${m(d.paid)}`, open ? [', ', h('strong', {}, L`open ${m(open)}`)] : '', d.dueOn ? `. ${L`To pay by ${short(d.dueOn)}`}` : ''),
        d.state === 'cancelled' && d.paid > 0 && h('div', { class: 'box warn' }, L('This invoice is cancelled, but money was received. Pay it back and enter the refund.')),
        d.payments.length ? table([L('Date'), L('Amount'), L('Method'), L('Entered by')], d.payments.map((p) => cells(short(p.paid_on), m(p.amount), METHODS().find(([k]) => k === p.method)[1], p.by_name))) : empty(L('No payments yet.')),
        open > 0 && can('billing:pay') && fold(L('Enter payment'), () => pay(d, open, 1, act('payments', L('Payment saved')))), d.paid > 0 && can('billing:pay') && fold(L('Refund or correction'), () => pay(d, d.paid, -1, act('payments', L('Saved'))))),
      !draft && invoice && (d.reminders.length || d.state === 'overdue') ? card(L('Reminders'), d.reminders.map((r) => h('div', { class: 'item row' }, h('strong', {}, LEVELS()[r.level]), `${short(r.created_on)}, ${m(r.open_amount)}, ${L`To pay by ${short(r.due_on)}`}`, h('span', { class: 'push' }), small(L('Print or save as PDF'), async () => print(reminder(await api(`/invoices/${id}/reminders/${r.id}`)))))),
        d.state === 'overdue' && d.reminders.length < 3 && fold(L`Write: ${LEVELS()[d.reminders.length + 1]}`, () => form([['days', L('New time to pay in days'), { mode: 'numeric', value: '14' }]], L('Write letter'), (x) => act('reminders', L('Saved. Print the letter and send it, no message is sent.'))({ days: Number(x.days) }))),
        h('p', { class: 'mute' }, L('No fees or interest are added.'))) : null,
      full && invoice && ['issued', 'part_paid', 'overdue', 'paid'].includes(d.state) && card(null, fold(L('Cancel this invoice'), () => form([['reason', L('Reason (printed on the cancellation)'), { required: true, wide: true, max: 500 }]], L('Cancel invoice'), async (x) => {
        if (!confirm(L('Cancel this invoice? A cancellation document with its own number is made. This cannot be undone.'))) return
        const r = await api(`/invoices/${id}/cancel`, 'POST', x); toast(L`Cancelled by ${r.number}.`); await show(r.id)
      }))))
  }
  const pay = (d, most, sign, send) => form([['amount', L`Amount (${d.currency})`, { required: true, mode: 'decimal', value: sign > 0 ? plain(most) : '' }], ['paidOn', L('Date'), { type: 'date', required: true, value: new Date().toLocaleDateString('sv-SE') }], ['method', L('Method'), { choices: METHODS() }]], sign > 0 ? L('Save payment') : L('Save refund'),
    (x) => send({ ...x, amount: sign * hundredths(x.amount) }))

  // --- Paper. In German for clinics in Germany, whatever language the screen has, and in English elsewhere. ---------------------------
  function print(sheet) {
    const el = h('div', { class: 'letter bill' }, sheet)
    // A long invoice must not start printing before its logo is there.
    const go = () => { document.body.append(el); addEventListener('afterprint', () => el.remove(), { once: true }); window.print() }
    const img = el.querySelector('img'); img.complete ? go() : (img.onload = img.onerror = go)
  }
  function paper(country, currency) {
    const de = country === 'DE', loc = de ? 'de-DE' : 'en-GB'
    return { t: (a, b) => (de ? a : b), date: (s) => new Date(s + 'T12:00').toLocaleDateString(loc, { day: '2-digit', month: '2-digit', year: 'numeric' }), m: (n) => new Intl.NumberFormat(loc, { style: 'currency', currency }).format(n / 100), n: (f) => new Intl.NumberFormat(loc, { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(f / 100) }
  }
  const letterhead = (i, facility) => [h('img', { src: '/static/images/brand/german-select-logo.png', alt: 'German Select' }), h('p', { class: 'from' }, [i?.name || facility, i?.street, i && [i.zip, i.city].filter(Boolean).join(' '), i?.phone, i?.email].filter(Boolean).join(' · '))]
  const iban = (s) => s.match(/.{1,4}/g).join(' ')
  function payBlock(i, qr, t, amount, number) {
    if (!i?.iban) return null
    const row = (a, b) => b && [h('dt', {}, a), h('dd', {}, b)]
    const code = qr && (() => {
      const n = qr.length + 8, NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path')
      svg.setAttribute('viewBox', `0 0 ${n} ${n}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', t('QR-Code für die Überweisung', 'QR code for the bank transfer'))
      path.setAttribute('d', qr.flatMap((r, y) => [...r].map((v, x) => (v === '1' ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')); svg.append(path)
      return h('div', { class: 'giro' }, svg, h('div', {}, t('Überweisen per Code', 'Pay by code')))
    })()
    return h('div', { class: 'pay' }, h('dl', {}, row(t('Empfänger', 'Account holder'), i.accountHolder), row('IBAN', iban(i.iban)), row('BIC', i.bic), row(t('Betrag', 'Amount'), amount), row(t('Verwendungszweck', 'Reference'), t('Rechnung ', 'Invoice ') + number)), code)
  }
  function page(d) {
    const x = d.doc, i = x.issuer, { t, date, m, n } = paper(x.country, d.currency), cancel = d.kind === 'cancellation', fees = x.lines.some((l) => l.kind === 'goae')
    const what = (l) => [l.analog ? h('div', {}, `${l.analog}, ${t('entsprechend', 'equivalent to')} Nr. ${l.nr} GOÄ: ${l.text}`) : h('div', {}, l.text), l.detail && h('div', {}, l.detail), l.reason && h('div', {}, `${t('Begründung', 'Reason')}: ${l.reason}`), l.requested && h('div', {}, t('Leistung auf Verlangen', 'Service at the patient’s request')),
      l.receipt && h('div', {}, t('Beleg liegt bei', 'Receipt attached')), l.reduction !== 0 && h('div', {}, `Minderung nach § 6a GOÄ: ${m(-l.reduction)}`), l.vat > 0 && h('div', {}, l.kind === 'goae' ? t(`zzgl. ${l.vat} % USt`, `plus ${l.vat} % VAT`) : t(`inkl. ${l.vat} % USt`, `includes ${l.vat} % VAT`))]
    const sum = (a, b, strong) => h('tr', { class: strong ? 'total' : '' }, h('td', {}, a), h('td', {}, b))
    return h('div', { class: 'sheet' }, letterhead(i, me.facility), h('div', { class: 'ends' }, h('p', { class: 'to' }, x.recipient.name + (x.recipient.address ? '\n' + x.recipient.address : '')),
      h('dl', {}, [[cancel ? t('Stornonummer', 'Cancellation no.') : t('Rechnungsnummer', 'Invoice no.'), d.number || t('Entwurf', 'Draft')], [t('Datum', 'Date'), d.issuedOn && date(d.issuedOn)], [t('Patient/in', 'Patient'), `${x.patient.name}, ${t('geb.', 'born')} ${date(x.patient.birthDate)}`], [t('Behandelt durch', 'Treated by'), x.doctor], [t('Steuernummer/USt-IdNr.', 'Tax number'), i?.taxNumber]].filter(([, v]) => v).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]))),
    h('h2', {}, cancel ? t(`Stornorechnung zur Rechnung ${x.cancels.number} vom ${date(x.cancels.issuedOn)}`, `Cancellation of invoice ${x.cancels.number} of ${date(x.cancels.issuedOn)}`) : t('Rechnung', 'Invoice')),
    cancel && h('p', {}, t('Die genannte Rechnung wird vollständig storniert. Grund: ', 'The invoice named above is cancelled in full. Reason: ') + x.reason),
    x.diagnosis && h('p', { class: 'pre' }, h('strong', {}, t('Diagnose: ', 'Diagnosis: ')), x.diagnosis),
    h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, [t('Datum', 'Date'), fees && 'GOÄ-Nr.', t('Leistung', 'Service'), fees && t('Faktor', 'Factor'), t('Anzahl', 'Number'), t('Einzeln', 'Each'), t('Betrag', 'Amount')].filter(Boolean).map((k) => h('th', {}, k)))),
      h('tbody', {}, x.lines.map((l) => h('tr', {}, [date(l.date), fees && (l.nr || ''), what(l), fees && (l.factor ? n(l.factor) : ''), String(l.qty), m(l.single), m(l.amount)].filter((c) => c !== false).map((c) => h('td', {}, c))))))),
    h('table', { class: 'sums' }, h('tbody', {}, x.reduction !== 0 && sum('Minderung nach § 6a GOÄ (oben je Leistung)', m(-x.reduction)), d.taxes.some((r) => r.rate) && d.taxes.map((r) => [sum(r.rate ? t(`Netto zu ${r.rate} %`, `Net at ${r.rate} %`) : t('Ohne Umsatzsteuer', 'Without VAT'), m(r.net)), r.rate > 0 && sum(t(`Umsatzsteuer ${r.rate} %`, `VAT ${r.rate} %`), m(r.tax))]), sum(cancel ? t('Stornobetrag', 'Amount cancelled') : t('Rechnungsbetrag', 'Total'), m(d.total), true))),
    x.country === 'DE' && d.taxes.some((r) => !r.rate) && h('p', {}, 'Leistungen ohne ausgewiesene Umsatzsteuer sind nach § 4 Nr. 14 UStG steuerfrei.'),
    fees && h('p', {}, 'Abrechnung nach der Gebührenordnung für Ärzte (GOÄ): Punktzahl × Punktwert 5,82873 Cent × Faktor.'),
    !cancel && d.dueOn && h('p', {}, t(`Bitte zahlen Sie ${m(d.total)} bis zum ${date(d.dueOn)}.`, `Please pay ${m(d.total)} by ${date(d.dueOn)}.`), x.country === 'DE' && i.termDays <= 30 && ' Sie kommen spätestens in Verzug, wenn Sie nicht innerhalb von 30 Tagen nach Fälligkeit und Zugang dieser Rechnung zahlen (§ 286 Abs. 3 BGB).'),
    !cancel && d.number && payBlock(i, d.qr, t, m(d.total), d.number), i?.footer && h('p', { class: 'pre' }, i.footer))
  }
  function reminder(d) {
    const { t, date, m } = paper(d.country, d.currency), i = d.issuer, title = [null, t('Zahlungserinnerung', 'Payment reminder'), t('Mahnung', 'Second payment reminder'), t('Letzte Mahnung', 'Final payment reminder')][d.level]
    const facts = t(`die Rechnung ${d.number} vom ${date(d.issuedOn)} über ${m(d.total)} war am ${date(d.firstDue)} fällig. Offen sind noch ${m(d.open)}.`, `invoice ${d.number} of ${date(d.issuedOn)} for ${m(d.total)} was due on ${date(d.firstDue)}. ${m(d.open)} is still open.`)
    const ask = [null, t(`sicher haben Sie es nur übersehen. Bitte überweisen Sie den Betrag bis zum ${date(d.dueOn)}.`, `you may simply have overlooked it. Please pay by ${date(d.dueOn)}.`), t(`Auf unsere Zahlungserinnerung haben wir keinen vollständigen Zahlungseingang festgestellt. Bitte zahlen Sie bis zum ${date(d.dueOn)}.`, `We have not received full payment after our reminder. Please pay by ${date(d.dueOn)}.`), t(`Trotz Erinnerung und Mahnung ist der Betrag noch offen. Bitte zahlen Sie spätestens bis zum ${date(d.dueOn)}. Danach prüfen wir weitere Schritte.`, `The amount is still open despite two letters. Please pay by ${date(d.dueOn)} at the latest. After that we will consider further steps.`)][d.level]
    return h('div', { class: 'sheet' }, letterhead(i, me.facility), h('p', { class: 'to' }, d.recipient.name + (d.recipient.address ? '\n' + d.recipient.address : '')), h('p', {}, date(d.createdOn)), h('h2', {}, title), h('p', {}, t('Guten Tag,', 'Hello,')), h('p', {}, facts), h('p', {}, ask.replace(/^./, (c) => c.toUpperCase())),
      h('p', {}, t('Haben Sie schon gezahlt? Dann ist dieses Schreiben gegenstandslos. Bei Fragen oder Zahlungsschwierigkeiten sprechen Sie uns bitte an.', 'Have you already paid? Then please ignore this letter. If you have questions or cannot pay at once, please talk to us.')), payBlock(i, d.qr, t, m(d.open), d.number), h('p', {}, t('Mit freundlichen Grüßen', 'Kind regards'), h('br'), i?.name || me.facility))
  }

  return { overview, inRecord, editor }
}
