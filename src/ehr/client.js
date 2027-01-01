(() => {
  'use strict'
  const { L, E, h, toast, languages, locale, day, copy } = UI
  UI.begin(EHR_TEXTS)
  const root = document.getElementById('app')
  let me = null, staff = [], tab = 'overview', bills = null, care = null, links = null, asks = null, jobs = null, trips = null, admin = null

  const can = (p) => me.permissions.includes(p)
  const when = (s) => (s ? new Date(s).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : '')
  // For codes the system defines (roles, types, states), never for what people typed.
  const nice = (s) => L(String(s ?? '').replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase()))
  /** Safety alerts are built on the server around drug names. Medical wording of the interaction itself stays as written. */
  const alertText = (m) => {
    for (const [re, key] of [[/^Recorded allergy: (.*)\.$/, 'Recorded allergy: {0}.'], [/^Already prescribed: (.*)\.$/, 'Already prescribed: {0}.'], [/^Interactions NOT checked for: (.*)\. Not in the interaction database\.$/, 'Interactions NOT checked for: {0}. Not in the interaction database.']]) {
      const x = re.exec(m)
      if (x) return L([key.split('{0}')[0], key.split('{0}')[1]], x[1])
    }
    return L(m)
  }
  const tag = (t, cls) => h('span', { class: 'tag ' + (cls || '') }, t)
  const fullName = (p) => `${p.family_name}, ${p.given_name}`
  const empty = (t) => h('p', { class: 'mute' }, t)

  async function api(path, method = 'GET', body, background) {
    const r = await fetch('/api/ehr' + path, { method, headers: { ...(background ? { 'X-Background': '1' } : {}), ...(method === 'GET' ? {} : { 'Content-Type': body instanceof Blob ? body.type : 'application/json' }) }, body: method === 'GET' ? undefined : body instanceof Blob ? body : JSON.stringify(body || {}) })
    const j = await r.json().catch(() => ({ message: L('The server did not answer properly.') }))
    if (r.ok) return j.data
    if (r.status === 401 && me) { leave(); login(L('Your session has ended. Please sign in again.')) }
    throw Object.assign(new Error(j.message || L('Something went wrong.')), j)
  }
  const guard = (fn) => async (...a) => { try { await fn(...a) } catch (e) { if (me) toast(E(e.message)) } }

  /** fields: [name, label, options]. Options: type, required, value, choices, wide, max */
  function form(fields, submitLabel, onSubmit, cls = 'grid') {
    const err = h('p', { class: 'err wide', role: 'alert' })
    const inputs = {}
    const btn = h('button', { class: 'main', type: 'submit' }, submitLabel)
    const el = h('form', { class: cls, novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault(); err.textContent = ''; btn.disabled = true
      const data = {}
      for (const [k, i] of Object.entries(inputs)) data[k] = i.type === 'checkbox' ? i.checked : i.value
      try { await onSubmit(data, el) } catch (e) { err.textContent = E(e.message); if (e.after) e.after(el) } finally { btn.disabled = false }
    } }, fields.map(([name, label, o = {}]) => {
      const attrs = { name, value: o.value, autocomplete: o.auto || 'off', maxlength: o.max, inputmode: o.mode }
      const i = o.choices
        ? h('select', { name }, o.choices.map((c) => { const [v, t] = Array.isArray(c) ? c : [c, nice(c)]; return h('option', { value: v, selected: v === o.value }, t) }))
        : o.type === 'area' ? h('textarea', attrs) : h('input', { ...attrs, type: o.type || 'text', checked: o.checked })
      inputs[name] = i
      return h('label', { class: (o.wide ? 'wide ' : '') + (o.type === 'checkbox' ? 'check' : '') }, h('span', {}, label + (o.required ? ' *' : '')), i)
    }), err, h('div', { class: 'wide' }, btn))
    el.inputs = inputs
    return el
  }
  const table = (heads, rows) => h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((t) => h('th', {}, t)))), h('tbody', {}, rows)))
  const cells = (...c) => h('tr', {}, c.map((x) => h('td', {}, x)))
  const card = (title, ...kids) => h('section', { class: 'card' }, title && h('h2', {}, title), kids)
  function fold(label, make) {
    const slot = h('div', {})
    const b = h('button', { class: 'small', 'aria-expanded': 'false', onclick: () => {
      const open = !slot.firstChild
      slot.replaceChildren(...(open ? [make()] : [])); b.setAttribute('aria-expanded', String(open))
    } }, label)
    return h('div', { class: 'item' }, b, slot)
  }

  const langs = () => languages([['de', 'Deutsch'], ['en', 'English']], () => location.reload())

  // --- Shell ---
  function login(message) {
    const enter = async (d) => {
      try { await api('/auth/login', 'POST', d) } catch (e) {
        if (e.error === 'code_needed') return askCode(d)
        throw e
      }
      await start()
    }
    const screen = (title, text, body) => {
      root.replaceChildren(h('div', { class: 'login' }, h('div', {}, h('img', { src: '/static/images/brand/german-select-logo.png', alt: 'German Select' }), body, h('p', { class: 'center' }, langs()))))
      body.prepend(h('h1', {}, title), text || '')
      body.querySelector('input').focus()
    }
    const askCode = (d) => screen(L('Two-step login'), h('p', {}, L('Enter the 6-digit code from your authenticator app, or one of your recovery codes.')),
      form([['code', L('Code'), { auto: 'one-time-code' }]], L('Continue'), async (x) => { await api('/auth/login', 'POST', { ...d, code: x.code }); await start() }, ''))
    screen('Global Select EHR', message ? h('p', { class: 'err' }, message) : null,
      form([['email', L('Email'), { type: 'email', auto: 'username' }], ['password', L('Password'), { type: 'password', auto: 'current-password' }]], L('Sign in'), enter, ''))
  }
  async function setUpMfa() {
    const { secret, qr } = await api('/auth/mfa/start', 'POST')
    const n = qr.length + 8, NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path')
    svg.setAttribute('viewBox', `0 0 ${n} ${n}`); svg.setAttribute('class', 'qr'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', L('QR code for the authenticator app'))
    path.setAttribute('d', qr.flatMap((row, y) => [...row].map((v, x) => (v === '1' ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')); svg.append(path)
    root.replaceChildren(h('main', {}, h('h1', {}, L('Set up two-step login')), h('br'), card(null,
      h('p', {}, L('Patient records need a second step when you sign in: a code from an authenticator app on your phone, for example Google Authenticator or Microsoft Authenticator.')),
      h('div', { class: 'two' }, h('div', {}, h('p', {}, h('strong', {}, '1. Scan this in the app')), svg, h('p', { class: 'mute' }, L('Cannot scan? Enter this key by hand:')), h('p', { class: 'pre key' }, secret.match(/.{4}/g).join(' '))),
        h('div', {}, h('p', {}, h('strong', {}, '2. Enter the code the app shows')), form([['code', '6-digit code', { required: true, auto: 'one-time-code', mode: 'numeric', max: 6 }]], L('Turn on'), async (d) => {
          const { recoveryCodes } = await api('/auth/mfa/confirm', 'POST', { code: d.code.trim() })
          root.replaceChildren(h('main', {}, h('h1', {}, L('Your recovery codes')), h('br'), card(null, h('p', {}, L('If you lose your phone, each of these codes signs you in once. Print them or write them down now. They are not shown again.')),
            h('ul', { class: 'codes' }, recoveryCodes.map((x) => h('li', {}, x))), h('button', { class: 'main', onclick: guard(start) }, L('I have saved them')))))
        }))))))
  }

  // --- Automatic sign-out ---
  // The server ends the session after me.idleSeconds without activity. This keeps it alive while someone is
  // typing a long note, warns shortly before, and clears the screen in time.
  let lastInput = 0, lastPing = 0, clock = null, warning = null, connectTimer = null, live = null, connected = false
  for (const e of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(e, () => { lastInput = Date.now() }, { passive: true, capture: true })
  function leave() { me = null; clearInterval(clock); clearInterval(connectTimer); live?.stop(true); live = null; warning?.remove(); warning = null; SCRIBE.leave() }
  function watchIdle() {
    clearInterval(clock); lastInput = lastPing = Date.now()
    clock = setInterval(async () => {
      if (!me) return
      let idle = (Date.now() - lastInput) / 1000
      if ((live && connected) || SCRIBE.recording()) { lastInput = Date.now(); idle = 0 } // someone in a running consultation is present
      if (idle >= me.idleSeconds) { api('/auth/logout', 'POST', {}, true).catch(() => {}); leave(); return login(L('You were signed out because nothing happened for a while.')) }
      if (idle > me.idleSeconds - 60) { if (!warning) { warning = h('div', { class: 'box warn idle', role: 'alert' }, L('You will be signed out in a minute. Move on to stay signed in.')); document.body.append(warning) } }
      else { warning?.remove(); warning = null }
      if (lastInput > lastPing && Date.now() - lastPing > 120_000) { lastPing = Date.now(); api('/auth/me').catch(() => {}) }
    }, 5000)
  }

  function shell(active, ...content) {
    if (active !== 'connect') clearInterval(connectTimer)
    if (live && active !== 'call') { live.view.remove(); live.view.classList.add('mini'); document.body.append(live.view) } // the call goes on while the chart is open
    const nav = (id, label, fn, show = true) => show && h('button', { 'aria-current': active === id ? 'page' : null, onclick: guard(fn) }, label)
    const group = (title, ...links) => links.some(Boolean) && h('div', { class: 'group', role: 'group', 'aria-label': title }, h('span', {}, title), links)
    const rail = h('header', { class: 'top rail' },
      h('img', { src: '/static/images/brand/german-select-emblem.png', alt: 'German Select' }), h('span', { class: 'app' }, 'Global Select EHR'),
      h('button', { class: 'menu', 'aria-expanded': 'false', 'aria-controls': 'menu', onclick: (e) => e.currentTarget.setAttribute('aria-expanded', String(rail.classList.toggle('open'))) }, L('Menu')),
      h('div', { class: 'inner', id: 'menu' },
        h('nav', { 'aria-label': L('Main') },
          group(L('Today'), nav('work', L('My work'), worklist, can('clinical:read')), nav('bookings', L('Calendar'), () => bookings(), can('patient:read')), nav('connect', L('Video'), connect, can('prescribe')), nav('tasks', L('Team tasks'), () => jobs.page(), can('patient:write')), nav('enquiries', L('Enquiries'), () => asks.page(), can('patient:write')), nav('waitlist', L('Waiting list'), waitlist, can('patient:read'))),
          group(L('Patients and records'), nav('patients', L('Patients'), () => patients(), can('patient:read')), nav('followups', L('Follow-ups'), () => care.page(), can('patient:read')), nav('journeys', L('Treatment journeys'), () => trips.page(), can('patient:write')), nav('recall', L('Batch recall'), recall, can('clinical:read')), nav('exchange', L('Exchange'), exchange, can('hie:read') && !!me.hie)),
          group(L('Practice'), nav('billing', L('Invoices'), () => bills.overview(), can('billing:pay') || can('billing:totals')), nav('texts', L('Text modules'), textModules, can('clinical:write')), nav('setup', L('Hours and visit types'), () => setup(), can('patient:write'))),
          group(L('Administration'), nav('staff', L('Staff'), staffPage, can('staff:manage')), nav('audit', me.emergenciesToReview ? L`Access log (${me.emergenciesToReview} to review)` : L('Access log'), () => audit(), can('audit:read')), nav('compliance', L('Data protection'), compliance, can('audit:read')), nav('status', L('System'), () => admin.status(), can('staff:manage')))),
        h('div', { class: 'foot' }, h('button', { class: 'who', title: L('Change password'), onclick: () => admin.account(start) }, me.name, h('br'), `${nice(me.role)}, ${me.facility}`),
          h('div', { class: 'row' }, langs(), h('button', { onclick: guard(async () => { if (!(await SCRIBE.flush())) return; await api('/auth/logout', 'POST'); leave(); login() }) }, L('Sign out'))))))
    root.replaceChildren(rail,
      h('main', {}, content))
    rail.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
    window.scrollTo(0, 0)
  }
  async function start() {
    me = await api('/auth/me')
    admin = createAdmin({ me, api, guard, form, card, table, cells, tag, empty, when, shell })
    if (me.mustChangePassword) return root.replaceChildren(h('main', {}, admin.password(true, start)))
    if (!me.mfaOn) return setUpMfa()
    watchIdle()
    staff = await api('/staff')
    await SCRIBE.begin({ api, guard, form, card, tag, when, nice, can, expand, inCall: () => !!live }, me.id)
    bills = createBilling({ me, api, guard, form, table, cells, card, fold, tag, empty, can, shell, patient, newTab: (t) => { tab = t } })
    trips = createJourneys({ api, guard, form, card, table, cells, fold, tag, empty, can, shell, patient, staff: () => staff, newTab: (t) => { tab = t } })
    jobs = createTasks({ me, api, guard, form, card, fold, tag, empty, when, shell, staff: () => staff })
    asks = createEnquiries({ me, api, guard, form, card, table, cells, fold, tag, empty, when, shell, patient, nice, staff: () => staff })
    links = createExchange({ api, guard, form, card, tag, empty, can, when, nice })
    care = createCare({ me, api, guard, form, card, fold, tag, empty, can, when, shell, patient, staff: () => staff, newTab: (t) => { tab = t } })
    await (can('clinical:read') ? worklist() : can('patient:read') ? patients() : audit())
  }

  // --- Work list ---
  async function worklist() {
    const open = (r, t) => h('button', { class: 'small', onclick: guard(() => { tab = t; return patient(r.patient_id) }) }, L('Open'))
    const w = await api('/worklist'), unfinished = can('clinical:write') && await SCRIBE.waiting((r) => open(r, 'notes'))
    shell('work', h('h1', {}, L('My work')), h('p', { class: 'mute' }, L('Everything here is waiting for you.')),
      card(L`Results to review (${w.results.length})`, w.results.length ? table([L('Patient'), L('Order'), L('Received'), '', ''], w.results.map((r) => cells(fullName(r), r.description, when(r.resulted_at), r.has_critical ? tag(L('Critical'), 'bad') : '', open(r, 'orders')))) : empty(L('No results waiting.'))),
      care.newFiles(w.patientFiles), care.dueCard(w.followUps),
      card(L`Open visits (${w.visits.length})`, w.visits.length ? table([L('Patient'), L('Visit'), L('Reason'), L('Started'), ''], w.visits.map((r) => cells(fullName(r), nice(r.type), r.reason, when(r.started_at), open(r, 'overview')))) : empty(L('No open visits.'))),
      card(L`Unsigned notes (${w.notes.length})`, w.notes.length ? table([L('Patient'), L('Note'), L('Last saved'), ''], w.notes.map((r) => cells(fullName(r), nice(r.type), when(r.updated_at), open(r, 'notes')))) : empty(L('All notes are signed.'))), unfinished)
  }

  // --- Calendar ---
  let cal = null
  const typeName = (t) => (UI.lang() === 'de' ? t.name_de : t.name_en), typeChoices = (all) => cal.types.filter((t) => t.active || all).map((t) => [t.id, `${typeName(t)}, ${t.minutes} min, ${t.mode === 'onsite' ? L('In person') : L('Video')}`])
  const shift = (d, n) => new Date(Date.parse(d + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10)
  const STATE = { requested: ['New', 'warn'], confirmed: ['Confirmed', ''], arrived: ['In the waiting room', 'good'], done: ['Done', ''], no_show: ['Did not come', 'bad'], cancelled: ['Cancelled', ''] }
  const QUESTION = { reason: 'Reason for visit', conditions: 'Known illnesses', medication: 'Medication', allergies: 'Allergies', operations: 'Operations', anticoagulants: 'Blood thinners', smoking: 'Smoking', pregnancy: 'Possible pregnancy', other: 'Other' }
  const answers = (q) => h('dl', {}, Object.keys(QUESTION).filter((k) => q[k]).map((k) => [h('dt', {}, L(QUESTION[k])), h('dd', { class: 'pre' }, q[k])]))
  /** For staff to copy into their own email or messenger, when the system sent nothing. */
  const invitation = (b, code) => [L`Your appointment with ${b.doctor}: ${day(b.date)}, ${b.time}`, L('Use this private link to see, move or cancel it, to answer the questionnaire and to join a video consultation:'), `${location.origin}/account#booking=${b.id}.${code}`].join('\n')
  /** Doctor, visit type and one of the free times, or any other time typed by hand. */
  function when2(getDoctor, getType, f) {
    const box = h('div', { class: 'wide' })
    const load = guard(async (from) => {
      const times = await api(`/calendar/times?doctor=${getDoctor()}&type=${getType()}${from ? '&from=' + from : ''}`), start = from || shift(cal.today, 1)
      box.replaceChildren(h('div', { class: 'row' }, h('span', { class: 'mute' }, L('Free times:')), start > shift(cal.today, 1) && h('button', { type: 'button', class: 'small', onclick: () => load(shift(start, -14)) }, '←'), h('button', { type: 'button', class: 'small', onclick: () => load(shift(start, 14)) }, '→')),
        times.length ? h('div', { class: 'row times' }, [...new Set(times.map((t) => t.date))].slice(0, 6).map((x) => h('div', {}, h('strong', {}, day(x, { weekday: 'short', day: 'numeric', month: 'short' })), h('select', { 'aria-label': L`Free times on ${day(x)}`, onchange: (e) => { if (e.target.value) { f.inputs.date.value = x; f.inputs.time.value = e.target.value } } }, h('option', { value: '' }, '–'), times.filter((t) => t.date === x).map((t) => h('option', { value: t.time }, t.time)))))) : empty(L('No free times in these two weeks.')))
    })
    load(); return { box, load }
  }
  function newBooking(patientId, name, done) {
    const f = form([['doctorId', L('Doctor'), { choices: cal.doctors.map((d) => [d.id, d.name]), value: cal.doctors.find((d) => d.staffId === me.id)?.id || cal.doctors.find((d) => d.hours.length)?.id }], ['visitTypeId', L('Visit type'), { choices: typeChoices() }],
      ...(patientId ? [] : [['patientName', L('Patient name'), { required: true }], ['patientPhone', L('Phone')], ['patientEmail', L('Email'), { type: 'email' }], ...(cal.mail ? [['language', L('Language of the emails'), { choices: [['de', 'Deutsch'], ['en', 'English'], ['ar', 'العربية']] }]] : [])]),
      ['date', L('Date'), { type: 'date', required: true }], ['time', L('Time'), { type: 'time', required: true }], ['repeat', L('Number of appointments'), { mode: 'numeric', value: '1' }], ['everyDays', L('Days between them'), { mode: 'numeric', value: '7' }], ...(cal.mail ? [['inform', L('Email the patient about this appointment'), { type: 'checkbox', checked: true, wide: true }], ['reminder', L('The patient agrees to reminders by email'), { type: 'checkbox', wide: true }]] : [])],
    name ? L`Book for ${name}` : L('Book'), async (x) => {
      const r = await api('/bookings', 'POST', { ...x, patientId, repeat: Number(x.repeat), everyDays: Number(x.everyDays) }), doctor = cal.doctors.find((d) => d.id === x.doctorId).name
      if (r.taken.length) alert(L`Not booked because the time is taken: ${r.taken.map((t) => day(t)).join('; ')}`)
      toast(L`${r.booked.length} booked`); await done()
      document.querySelector('main').prepend(card(r.mailed ? L('Booked. The patient gets an email.') : L('Booked. Tell the patient, no message is sent.'), h('p', { class: 'pre' }, invitation({ ...r.booked[0], doctor }, r.booked[0].code)), h('button', { onclick: () => copy(r.booked.map((b) => invitation({ ...b, doctor }, b.code)).join('\n\n')) }, L('Copy text for the patient'))))
    })
    const w = when2(() => f.inputs.doctorId.value, () => f.inputs.visitTypeId.value, f)
    f.inputs.doctorId.onchange = f.inputs.visitTypeId.onchange = () => w.load(); f.inputs.date.closest('label').before(w.box)
    return f
  }
  async function bookings(from, view = 'day') {
    cal = await api('/calendar')
    from = from || cal.today
    const d = await api(view === 'new' ? '/bookings?view=new' : `/bookings?from=${from}&days=${view === 'week' ? 7 : 1}`), again = () => bookings(from, view)
    const set = (b, status) => guard(async () => {
      const r = await api(`/bookings/${b.id}/status`, 'POST', { status }); toast(L(STATE[status][0]) + (r.mailed ? '. ' + L('The patient gets an email.') : '')); await again()
      if (r.waiting) document.querySelector('main').prepend(h('div', { class: 'box good row' }, L`This time is free now. ${r.waiting} on the waiting list could take it.`, h('button', { class: 'small', onclick: guard(waitlist) }, L('Waiting list'))))
    })
    const btn = (label, fn, main) => h('button', { class: 'small' + (main ? ' main' : ''), onclick: fn }, label)
    /** Was the patient told about the appointment as it is now? */
    const informed = (b) => {
      if (!cal.mail || !['requested', 'confirmed', 'cancelled'].includes(b.status) || b.date < cal.today) return ''
      const m = b.message, why = { address: L('The address cannot be used.'), rejected: L('The mail service refused it.'), settings: L('The mail service is not set up correctly.'), busy: L('The mail service did not answer in time.'), network: L('The mail service could not be reached.'), expired: L('It took too long.') }
      const [text, cls] = !b.email ? [L('No email address'), ''] : !m ? [L('Not informed by email'), 'warn'] : m.status === 'sent' ? [L('Email sent'), 'good'] : m.status === 'waiting' ? [L('Email waiting'), 'warn'] : [L('Email failed'), 'bad']
      return h('div', { class: 'mail' }, tag(text, cls), m && h('div', { class: 'mute' }, m.status === 'sent' ? when(m.at) : why[m.reason]),
        b.email && can('patient:write') && btn(L('Send again'), guard(async () => { await api(`/bookings/${b.id}/message`, 'POST'); toast(L('The email is on its way.')); await again() })))
    }
    const line = (b) => {
      const more = h('div', {}), show = (make) => () => more.replaceChildren(...(more.firstChild ? [] : [make()])), open = ['requested', 'confirmed'].includes(b.status)
      const move = () => { const f = form([['date', L('Date'), { type: 'date', required: true, value: b.date }], ['time', L('Time'), { type: 'time', required: true, value: b.time }]], L('Move'), async (x) => { const r = await api(`/bookings/${b.id}/move`, 'POST', x); toast(r.mailed ? L('Moved. The patient gets an email.') : L('Moved. Tell the patient, no message is sent.')); await again() }); return f }
      const link = () => h('div', {}, h('div', { class: 'row' }, h('button', { class: 'small main', onclick: () => { const [g, ...rest] = b.name.split(' '); register({ given_name: rest.length ? g : '', family_name: rest.join(' ') || g, phone: b.phone, email: b.email }, b.id) } }, L('Create a new record'))),
        form([['mrn', L('Or link an existing record (MRN)'), { required: true }]], L('Link'), async (x) => { await api(`/bookings/${b.id}/patient`, 'POST', { mrn: x.mrn.trim() }); toast(L('Linked')); await again() }))
      return cells([view !== 'day' && [day(b.date, { weekday: 'short', day: 'numeric', month: 'short' }), h('br')], `${b.time}–${b.end}`], [h('strong', {}, b.name), ' ', b.mrn ? h('button', { class: 'small', onclick: guard(() => { tab = 'overview'; return patient(b.patientId) }) }, L('Open record')) : '',
        h('div', { class: 'mute' }, [b.phone, b.email].filter(Boolean).join(', ')), b.symptoms?.length ? h('div', {}, b.symptoms.join(', ')) : '', b.notes ? h('div', { class: 'pre' }, b.notes) : '', b.questionnaire ? h('details', {}, h('summary', {}, L('Questionnaire')), answers(b.questionnaire)) : '', b.hasHealthDetails ? h('div', { class: 'mute' }, L('Health details: visible to clinical staff')) : '', more],
      [b.visit, h('div', { class: 'mute' }, `${b.doctor}, ${b.type === 'onsite' ? L('In person') : L('Video')}`)], [tag(L(STATE[b.status][0]), STATE[b.status][1]), informed(b)],
      can('patient:write') && h('div', { class: 'row' },
        b.status === 'requested' && btn(L('Confirm'), set(b, 'confirmed'), true), b.status === 'confirmed' && b.date === cal.today && btn(L('Arrived'), set(b, 'arrived'), true), b.status === 'arrived' && btn(L('Done'), set(b, 'done'), true),
        b.status === 'confirmed' && b.date <= cal.today && btn(L('Did not come'), set(b, 'no_show')), ['arrived', 'done'].includes(b.status) && b.patientId && can('billing:write') && btn(L('Invoice'), guard(() => bills.editor(b.patientId, null, b))), ['done', 'no_show'].includes(b.status) && btn(L('Undo'), set(b, b.status === 'done' ? 'arrived' : 'confirmed')),
        open && btn(L('Move'), show(move)), !b.patientId && b.status !== 'cancelled' && btn(L('Record'), show(link)),
        open && btn(L('Patient link'), guard(async () => { if (!confirm(L('Make a new link for this patient? Earlier links stop working.'))) return; const { code } = await api(`/bookings/${b.id}/link`, 'POST'); await copy(invitation(b, code)) })),
        open && btn(L('Cancel'), (e) => confirm(cal.mail && b.email ? L('Cancel this appointment? The patient gets an email.') : L('Cancel this appointment? Tell the patient yourself, no message is sent.')) && set(b, 'cancelled')(e))))
    }
    const step = view === 'week' ? 7 : 1, date = h('input', { type: 'date', value: from, 'aria-label': L('Date'), onchange: guard((e) => e.target.value && bookings(e.target.value, view)) })
    const pick = (v, t) => h('button', { 'aria-pressed': String(view === v), class: view === v ? 'main' : '', onclick: guard(() => bookings(from, v)) }, t)
    const active = d.bookings.filter((b) => b.status !== 'cancelled'), off = d.bookings.filter((b) => b.status === 'cancelled'), heads = [L('When'), L('Patient'), L('Visit'), L('Status'), '']
    shell('bookings', h('div', { class: 'row' }, h('h1', {}, L('Calendar')), pick('day', L('Day')), pick('week', L('Week')), pick('new', L`New requests (${d.open})`),
      view !== 'new' && h('span', { class: 'row push' }, h('button', { 'aria-label': L('Back'), onclick: guard(() => bookings(shift(from, -step), view)) }, '←'), date, h('button', { 'aria-label': L('Forward'), onclick: guard(() => bookings(shift(from, step), view)) }, '→'))),
    h('p', { class: 'mute' }, view === 'new' ? cal.mail ? L('Requests from the website. The patient gets an email when you confirm or cancel.') : L('Requests from the website. No email or text message is sent: call or write to the patient, then confirm here.') : view === 'day' ? day(from) : `${day(from)} – ${day(shift(from, 6))}`),
    !cal.doctors.some((x) => x.hours.length) && h('div', { class: 'box warn' }, L('Nobody has working hours yet, so patients cannot book online. Set them under "Hours and visit types".')),
    can('patient:write') && card(null, fold(L('New appointment'), () => newBooking(null, null, again)), fold(L('Password code for a patient account'), () => h('div', {}, h('p', { class: 'mute' }, L('For patients who forgot their password and cannot use the email link. Check who the person is first: ask for an ID, or call them back on the number you know.')),
      form([['email', L('Email of the account'), { type: 'email', required: true }], ['identityChecked', L('I have checked who the person is'), { type: 'checkbox', wide: true }]], L('Create code'), async (x, el) => { const r = await api('/account-codes', 'POST', x); el.replaceWith(h('div', { class: 'box good' }, h('div', { class: 'key' }, r.code), h('p', {}, L`Shown only now. Valid once, for ${r.minutes} minutes. The patient enters it at ${location.origin}/account under "Forgot your password?".`))) })))),
    card(null, h('div', { class: 'agenda' }, active.length ? table(heads, active.map(line)) : empty(view === 'new' ? L('No new requests.') : L('No appointments.')))), off.length ? card(null, fold(L`Cancelled (${off.length})`, () => table(heads, off.map(line)))) : null)
  }

  async function waitlist() {
    cal = await api('/calendar')
    const rows = await api('/waitlist')
    shell('waitlist', h('h1', {}, L('Waiting list')), h('p', { class: 'mute' }, L('People who want an earlier time. Call them, agree on a time and book it here.')), card(null, rows.length ? rows.map((w) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, w.name), w.phone, h('span', { class: 'mute' }, `${w.doctor}, ${UI.lang() === 'de' ? w.visit : w.visitEn}, ${w.minutes} min, ${L`since ${when(w.since)}`}`)), w.note && h('p', { class: 'pre' }, w.note),
      can('patient:write') && [fold(L('Book a time'), () => {
        const f = form([['date', L('Date'), { type: 'date', required: true }], ['time', L('Time'), { type: 'time', required: true }]], L('Book'), async (x) => { const r = await api(`/waitlist/${w.id}/book`, 'POST', x); if (r.mailed) toast(L('Booked. The patient gets an email.')); else { await copy(invitation({ id: r.id, doctor: w.doctor, ...x }, r.code)); toast(L('Booked. The text for the patient is copied.')) }; await waitlist() })
        f.prepend(when2(() => w.doctorId, () => w.visitTypeId, f).box); return f
      }), h('button', { class: 'small', onclick: guard(async () => { if (!confirm(L('Remove this person from the waiting list?'))) return; await api(`/waitlist/${w.id}/delete`, 'POST'); await waitlist() }) }, L('Remove'))])) : empty(L('Nobody is waiting for a time.'))))
  }

  const DAYS = () => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'long' }))
  async function setup(open) {
    cal = await api('/calendar')
    const days = DAYS(), admin = can('staff:manage')
    const hours = (d) => {
      const rows = h('div', { class: 'wide' }), add = (x = { weekday: 1, from: '09:00', to: '12:00' }) => {
        const r = h('div', { class: 'row item hours' }, h('select', { 'aria-label': L('Weekday') }, days.map((n, i) => h('option', { value: i + 1, selected: i + 1 === x.weekday }, n))), h('input', { type: 'time', value: x.from, 'aria-label': L('From') }), h('input', { type: 'time', value: x.to, 'aria-label': L('To') }), h('button', { type: 'button', class: 'small', onclick: () => r.remove() }, L('Remove')))
        rows.append(r)
      }
      d.hours.forEach(add)
      const f = form([], L('Save working hours'), async () => { await api(`/doctors/${d.id}/hours`, 'PUT', { hours: [...rows.children].map((r) => { const [w, a, b] = r.querySelectorAll('select,input'); return { weekday: Number(w.value), from: a.value, to: b.value } }) }); toast(L('Saved')); await setup(d.id) })
      f.prepend(rows, h('div', { class: 'row wide' }, h('button', { type: 'button', class: 'small', onclick: () => add() }, L('Add hours')), h('button', { type: 'button', class: 'small', onclick: () => { for (let i = 1; i < 6; i++) { add({ weekday: i, from: '09:00', to: '12:00' }); add({ weekday: i, from: '14:00', to: '17:00' }) } } }, L('Fill Monday to Friday, 9–12 and 14–17'))))
      return h('div', {}, f, h('h3', {}, L('Absences')), d.absences.map((a) => h('div', { class: 'row item' }, `${day(a.from_date)} – ${day(a.to_date)}`, h('button', { class: 'small push', onclick: guard(async () => { await api(`/absences/${a.id}/delete`, 'POST'); await setup(d.id) }) }, L('Remove')))),
        form([['from', L('First day away'), { type: 'date', required: true }], ['to', L('Last day away'), { type: 'date', required: true }]], L('Add absence'), async (x) => { const r = await api(`/doctors/${d.id}/absences`, 'POST', x); if (r.affected) alert(L`${r.affected} appointments fall into this time. They stay booked until you move them.`); await setup(d.id) }),
        h('p', { class: 'mute' }, L('Direct link for patients:'), ' ', h('code', {}, `${location.origin}/booking?doctor=${d.id}`)))
    }
    const type = (t) => form([['nameDe', L('Name in German'), { required: true, value: t?.name_de }], ['nameEn', L('Name in English'), { required: true, value: t?.name_en }], ['minutes', L('Minutes'), { required: true, mode: 'numeric', value: t ? String(t.minutes) : '20' }], ['mode', L('Where'), { choices: [['onsite', L('In person')], ['telemedicine', L('Video')]], value: t?.mode }], ['price', L('Price in euros (empty: not shown)'), { mode: 'numeric', value: t?.price === null || !t ? '' : String(t.price) }],
      ['online', L('Patients can book this online'), { type: 'checkbox', checked: t ? !!t.online : true }], ['active', L('In use'), { type: 'checkbox', checked: t ? !!t.active : true }]], L('Save'), async (x) => { await api('/visit-types' + (t ? '/' + t.id : ''), t ? 'PUT' : 'POST', x); toast(L('Saved')); await setup() })
    shell('setup', h('h1', {}, L('Hours and visit types')), h('br'), h('div', { class: 'two' },
      card(L('Working hours'), h('p', { class: 'mute' }, L('Only doctors with working hours can be booked online, from tomorrow and up to 12 weeks ahead.')), cal.doctors.map((d) => h('details', { open: d.id === open }, h('summary', {}, d.name, ' ', d.hours.length ? tag(L('Bookable'), 'good') : tag(L('No hours'))), hours(d)))),
      card(L('Visit types'), cal.types.map((t) => h('details', {}, h('summary', {}, typeChoices(true).find(([id]) => id === t.id)[1], ' ', !t.active ? tag(L('Not in use')) : !t.online ? tag(L('Staff only')) : ''), admin ? type(t) : null)), admin ? fold(L('Add visit type'), () => type()) : empty(L('Administrators can change these.')))), admin && await SCRIBE.settings(() => setup()))
  }

  // --- Video consultations ---
  async function connect() {
    if (live) return callPage()
    const known = new Map(), list = h('div', {}), state = h('span', {}), button = h('button', { class: 'main' }), link = h('span', {})
    const refresh = async (background) => {
      const d = await api('/connect?known=' + [...known.keys()].join(','), 'GET', undefined, background)
      let fresh = 0
      const open = d.requests.map((r) => { if (!known.has(r.id)) fresh++; const x = Object.assign(known.get(r.id) || {}, r); known.set(r.id, x); return x })
      for (const id of [...known.keys()]) if (!open.some((r) => r.id === id)) known.delete(id)
      state.replaceChildren(d.onCall ? tag(L('Patients without an appointment can reach you'), 'good') : tag(L('Appointments only'), 'warn'))
      button.textContent = d.onCall ? L('Stop taking requests') : L('Take requests')
      button.onclick = guard(async () => { await api('/connect/on-call', 'POST', { on: !d.onCall }); await refresh() })
      const personal = `${location.origin}/video?doctor=${d.doctorId}`
      link.replaceChildren(...(d.doctorId ? [h('span', { class: 'mute' }, L('Your personal link:'), ' ', h('code', {}, personal)), ' ', h('button', { class: 'small', onclick: () => copy(personal) }, L('Copy'))] : [h('span', { class: 'mute' }, L('An administrator can connect you with your public profile under "Staff". Then you get a personal link.'))]))
      if (background && fresh) { toast(L('Someone is in the waiting room')); chime() }
      list.replaceChildren(card(L`Waiting room (${open.length})`, open.length ? open.map((r) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, r.name), tag(r.booked ? L('Appointment') : L('Without appointment'), r.booked ? 'good' : ''), h('span', { class: 'mute' }, [r.doctor && L`for ${r.doctor}`, r.phone || L('no phone'), r.language.toUpperCase(), L`since ${when(r.requestedAt)}`].filter(Boolean).join(', ')),
        h('span', { class: 'push row' }, h('button', { class: 'small main', onclick: guard(async () => { await call(r) }) }, r.status === 'accepted' ? L('Rejoin call') : L('Accept')), r.status === 'accepted' && h('button', { class: 'small', onclick: guard(async () => { await api(`/connect/${r.id}/end`, 'POST'); await refresh() }) }, L('Finish')))),
      h('p', { class: 'pre' }, r.reason))) : empty(L('Nobody is waiting.'))))
    }
    await refresh()
    shell('connect', h('div', { class: 'row' }, h('h1', {}, L('Video consultations')), state, h('span', { class: 'push' }, button)), h('p', {}, link), h('p', { class: 'mute' }, L('Keep this page open to see who arrives. Check who the patient is before you give advice, and record the call as a telehealth visit in the chart.')),
      me.country === 'DE' && h('p', { class: 'box warn' }, L('Private patients only: this video service is not certified under Annex 31b BMV-Ä and must not be billed to statutory health insurance.')), list)
    clearInterval(connectTimer)
    connectTimer = setInterval(() => refresh(true).catch(() => {}), 5_000)
  }
  function chime() {
    try { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); g.gain.value = 0.08; o.connect(g).connect(a.destination); o.start(); o.frequency.setValueAtTime(660, a.currentTime); o.frequency.setValueAtTime(880, a.currentTime + 0.15); o.stop(a.currentTime + 0.35); o.onended = () => a.close() } catch { /* no sound allowed */ }
  }
  let partner = null
  async function call(r) {
    if (SCRIBE.busy()) throw new Error('Finish the running recording first.')
    // Camera first: nobody should be let in to a doctor who cannot be seen or heard.
    const media = await getMedia()
    if (!media) throw new Error('Allow access to camera and microphone in your browser, then try again.')
    try { if (r.status === 'waiting') await api(`/connect/${r.id}/accept`, 'POST') } catch (e) { for (const t of media.getTracks()) t.stop(); throw e }
    partner = r; connected = false
    live = startCall({
      side: 'staff', media, onStatus: (on) => { connected = on }, send: (message) => api(`/connect/${r.id}/signal`, 'POST', { message }, true),
      receive: (after, ice) => api(`/connect/${r.id}?after=${after}${ice ? '&ice=1' : ''}`, 'GET', undefined, true),
      onClose: async (remote) => { live?.view.remove(); live = null; if (!me) return; if (!remote) await api(`/connect/${r.id}/end`, 'POST').catch(() => {}); toast(L('The consultation has ended')); if (r.patientId) { tab = 'notes'; await guard(() => patient(r.patientId))() } else await guard(connect)() },
    })
    callPage()
  }
  function callPage() {
    live.view.classList.remove('mini')
    shell('call', h('div', { class: 'row' }, h('h1', {}, L`Consultation with ${partner.name}`), partner.patientId && h('button', { class: 'push', onclick: guard(() => { tab = 'overview'; return patient(partner.patientId) }) }, L('Open record beside the call'))), h('p', { class: 'mute' }, L('Everyone in the room introduces themselves at the start. Recording is not allowed.')), h('p', { class: 'pre' }, partner.reason), live.view)
  }

  // --- Text modules ---
  let modules = null
  async function textModules() {
    modules = await api('/text-modules')
    shell('texts', h('h1', {}, L('Text modules')), h('p', { class: 'mute' }, L('Type # and the shortcut in a note or letter, then a space. The text replaces it. Shared by the whole clinic, so never store patient data here.')), h('div', { class: 'two' },
      card(L('Add or replace'), form([['shortcut', L('Shortcut, one word'), { required: true, max: 30 }], ['body', L('Text'), { type: 'area', wide: true, required: true }]], L('Save'), async (x) => { await api('/text-modules', 'POST', { ...x, shortcut: x.shortcut.replace(/^#/, '') }); toast(L('Saved')); await textModules() })),
      card(null, modules.length ? modules.map((m) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, '#' + m.shortcut), h('button', { class: 'small push', onclick: guard(async () => { if (!confirm(L('Delete this text module?'))) return; await api(`/text-modules/${m.id}/delete`, 'POST'); await textModules() }) }, L('Delete'))), h('p', { class: 'pre' }, m.body))) : empty(L('No text modules yet.')))), SCRIBE.phrases(textModules))
  }
  /** Replaces "#word " while typing. */
  function expand(area) {
    if (modules === null) { modules = []; api('/text-modules').then((m) => { modules = m }).catch(() => {}) }
    area.addEventListener('input', () => {
      const at = area.selectionStart, m = /(^|\s)#([\p{L}\p{N}_-]+)[ \n]$/u.exec(area.value.slice(0, at)), hit = m && [...SCRIBE.own(), ...modules].find((x) => x.shortcut === m[2].toLowerCase())
      if (hit) area.setRangeText(hit.body, at - m[2].length - 2, at, 'end')
    })
  }

  // --- Patients ---
  async function patients(q = '') {
    const rows = await api('/patients?q=' + encodeURIComponent(q))
    const search = h('input', { type: 'search', value: q, 'aria-label': L('Search patients'), placeholder: L('Name, MRN, birth date (YYYY-MM-DD) or ID number') })
    shell('patients', h('div', { class: 'row' }, h('h1', {}, L('Patients')), h('span', { class: 'push row' }, can('staff:manage') && h('button', { onclick: () => admin.importPage() }, L('Import patients')), can('patient:write') && h('button', { class: 'main', onclick: () => register() }, L('Register patient')))), h('br'),
      card(null, h('form', { class: 'row', onsubmit: guard(async (e) => { e.preventDefault(); await patients(search.value) }) }, h('div', { style: null, class: 'push wide' }), search, h('button', { type: 'submit' }, L('Search'))),
        rows.length ? table([L('Name'), 'MRN', L('Born'), L('Sex'), L('Phone'), ''], rows.map((p) => cells([fullName(p), ' ', p.vip ? tag('VIP', 'bad') : p.restricted ? tag(L('Restricted'), 'warn') : ''], p.mrn, p.birth_date, nice(p.sex), p.phone || '', h('button', { class: 'small', onclick: guard(() => { tab = 'overview'; return patient(p.id) }) }, L('Open'))))) : empty(q ? L('No patient matches this search.') : L('No patients yet.'))))
    if (q) root.querySelector('input[type=search]').focus()
  }
  const ID_LABEL = { emirates_id: L('Emirates ID'), passport: L('Passport'), egypt_national_id: L('Egyptian national ID'), de_insurance_no: L('German insurance number'), nhs_number: L('NHS number') }
  const patientFields = (p = {}, ids = []) => [
    ['givenName', L('Given name'), { required: true, value: p.given_name }], ['middleName', L('Middle or father\'s name'), { value: p.middle_name }], ['familyName', L('Family name'), { required: true, value: p.family_name }],
    ['birthDate', L('Birth date'), { type: 'date', required: true, value: p.birth_date }], ['sex', L('Sex'), { choices: ['female', 'male', 'other', 'unknown'], value: p.sex || 'unknown' }],
    ['nationality', L('Nationality (2 letters, e.g. DE)'), { max: 2, value: p.nationality }], ['language', L('Preferred language'), { choices: [['en', 'English'], ['de', 'Deutsch'], ['ar', 'العربية'], ['fr', 'Français']], value: p.language || 'en' }],
    ['phone', L('Mobile number'), { type: 'tel', value: p.phone }], ['email', L('Email'), { type: 'email', value: p.email }], ['address', L('Address'), { wide: true, value: p.address }],
    ...Object.entries(ID_LABEL).map(([k, l]) => ['id_' + k, l, { value: ids.find((i) => i.type === k)?.value }]),
    ['emergencyName', L('Emergency contact'), { value: p.emergency_name }], ['emergencyPhone', L('Emergency phone'), { value: p.emergency_phone }], ['previousNo', L('File number in the old system'), { value: p.previous_no, max: 60 }],
  ]
  const patientBody = (d) => ({ ...d, identifiers: Object.keys(ID_LABEL).filter((k) => d['id_' + k]).map((type) => ({ type, value: d['id_' + type] })) })
  /** `from`: details given with a booking. The booking is linked once the record exists. */
  function register(from, bookingId) {
    let confirmed = false
    shell('patients', h('h1', {}, L('Register patient')), h('br'), card(null, form(patientFields(from), L('Register'), async (d, el) => {
      try {
        const r = await api('/patients', 'POST', { ...patientBody(d), confirmNotDuplicate: confirmed })
        if (bookingId) await api(`/bookings/${bookingId}/patient`, 'POST', { patientId: r.id })
        toast(L`Registered with MRN ${r.mrn}`); tab = 'overview'; await patient(r.id)
      } catch (e) {
        el.querySelector('.dup')?.remove()
        const hits = e.similar || (e.patientId ? [{ id: e.patientId }] : [])
        if (hits.length) el.append(h('div', { class: 'box warn wide dup' }, h('strong', {}, L('Please check first: ')), hits.map((p) => h('div', { class: 'row' }, p.mrn ? L`${fullName(p)}, ${p.mrn}, born ${p.birth_date}` : L('Existing patient'), h('button', { type: 'button', class: 'small', onclick: guard(async () => { if (bookingId && confirm(L('Link the booking to this record?'))) await api(`/bookings/${bookingId}/patient`, 'POST', { patientId: p.id }); await patient(p.id) }) }, L('Open')))),
          e.similar && h('button', { type: 'button', class: 'small', onclick: () => { confirmed = true; el.requestSubmit() } }, L('This is a different person, register anyway'))))
        throw e
      }
    })))
  }

  // --- Chart ---
  async function patient(id) {
    let d
    try { d = await api('/patients/' + id) } catch (e) {
      if (e.error !== 'restricted') throw e
      return shell('patients', h('h1', {}, L('Restricted record')), h('br'), card(null, h('p', {}, E(e.message)), e.canBreakGlass
        ? [h('div', { class: 'box warn' }, L('Emergency access lasts 4 hours. Your name and reason are recorded permanently.')), form([['reason', L('Reason for emergency access'), { required: true, wide: true }]], L('Open with emergency access'), async (x) => { await api(`/patients/${id}/break-glass`, 'POST', x); await patient(id) })]
        : h('p', { class: 'mute' }, L('Ask a member of the care team.'))))
    }
    const p = d.patient, reload = () => patient(id)
    const post = (path, okText) => async (x) => { const r = await api(path, 'POST', x); toast(okText || L('Saved')); await reload(); return r }
    const visits = d.encounters.filter((e) => e.status === 'open'), visit = visits[0]
    const write = can('clinical:write') && d.clinical
    const visitField = ['encounterId', L('Visit'), { choices: [...visits.map((e) => [e.id, `${nice(e.type)}, ${when(e.started_at)}`]), ['', L('No visit')]], value: visit?.id || '' }]
    const withdraw = (path, x) => fold(L('Entered by mistake'), () => form([['reason', L('Reason'), { required: true }]], L('Withdraw entry'), post(`/${path}/${x.id}/withdraw`, L('Entry withdrawn'))))
    const age = Math.floor((Date.now() - new Date(p.birth_date)) / 31556952000)

    const tabs = { overview, ...(d.clinical ? { background, vitals, notes, medication, orders, files: () => care.files(id), implants, letters } : can('patient:write') ? { files: () => care.files(id) } : {}), 'follow-ups': () => care.inRecord(id), ...(can('patient:write') ? { journey: () => trips.inRecord(id), 'online access': () => care.online(id) } : {}), ...(d.clinical ? { 'other systems': () => links.inRecord(id, reload) } : {}), ...(can('billing:write') ? { invoices: () => bills.inRecord(id) } : {}), privacy, details }
    if (!tabs[tab]) tab = 'overview'
    const allergy = !d.clinical ? null : p.allergy_status === 'recorded' ? tag(L('Allergies: ') + d.allergies.map((a) => a.substance).join(', '), 'bad') : p.allergy_status === 'none_known' ? tag(L('No known allergies'), 'good') : tag(L('Allergy status not recorded'), 'warn')

    shell('patients',
      d.breakGlass && h('div', { class: 'box bad' }, L('Emergency access is active. Every view is recorded.')),
      h('div', { class: 'card row' }, h('div', {}, h('h1', {}, fullName(p)), h('span', { class: 'mute' }, L`${p.mrn}, born ${p.birth_date} (${age}), ${nice(p.sex)}`, p.previous_no ? h('div', { class: 'mute' }, L`Old file number: ${p.previous_no}`) : '')), allergy, p.vip ? tag('VIP', 'bad') : p.restricted ? tag(L('Restricted'), 'warn') : null,
        d.clinical && h('span', { class: 'push row' }, h('button', { class: 'small', onclick: guard(() => care.printRecord(d, { fullName, nice, when })) }, L('Print the record')), h('a', { href: `/api/ehr/patients/${id}/fhir`, download: true }, L('Export (FHIR)')))),
      h('div', { class: 'tabs', role: 'tablist' }, Object.keys(tabs).map((t) => h('button', { role: 'tab', 'aria-selected': String(t === tab), onclick: guard(() => { tab = t; return reload() }) }, nice(t)))),
      tabs[tab]())

    function letters() {
      const draft = () => {
        const line = (rows, f) => rows.map((x) => '- ' + f(x)).join('\n') || '- '
        const note = d.notes.find((n) => n.status === 'signed' && !n.parent_id && n.body && n.type !== 'psychotherapy')
        return `${L('Dear colleagues,')}\n\n${L`thank you for referring ${p.given_name} ${p.family_name}, born ${day(p.birth_date, { dateStyle: 'medium' })}.`}\n\n${L('Diagnoses:')}\n${line(d.problems.filter((x) => x.status === 'active'), (x) => `${x.icd10} ${x.description}`)}\n\n${L('Allergies:')}\n${d.allergies.length ? line(d.allergies, (x) => x.substance) : p.allergy_status === 'none_known' ? L('No known allergies') : L('Not recorded.')}\n\n${L('Current medication:')}\n${line(d.prescriptions.filter((x) => x.status === 'active'), (x) => `${x.drug_name}, ${x.dose}, ${x.frequency}`)}\n\n${note ? note.body.trim() + '\n\n' : ''}${L('Kind regards')}\n${me.name}`
      }
      const print = (x) => {
        const page = h('div', { class: 'letter' }, h('img', { src: '/static/images/brand/german-select-logo.png', alt: 'German Select' }), h('p', {}, me.facility), h('p', { class: 'to' }, x.recipient), h('p', {}, day(x.signed_at.slice(0, 10), { dateStyle: 'long' })), h('p', {}, h('strong', {}, x.subject)), h('p', { class: 'pre' }, x.body), h('p', { class: 'sign' }, '_______________________', h('br'), x.author))
        document.body.append(page); addEventListener('afterprint', () => page.remove(), { once: true }); window.print()
      }
      return h('div', {}, can('prescribe') && card(null, fold(L('New letter'), () => {
        const f = form([['recipient', L('Recipient and address'), { type: 'area', required: true }], ['subject', L('Subject'), { required: true, wide: true, value: L`${p.given_name} ${p.family_name}, born ${day(p.birth_date, { dateStyle: 'medium' })}` }], ['body', L('Text'), { type: 'area', wide: true, value: draft() }]], L('Finish letter'), async (x) => { if (!confirm(L('Finish this letter? It cannot be changed afterwards.'))) return; await post(`/patients/${id}/letters`, L('Letter saved'))(x) })
        f.inputs.body.classList.add('tall'); expand(f.inputs.body); return f
      }), h('p', { class: 'mute' }, L('The draft is put together from this record. Read it and complete it before you finish it.'))),
      card(L('Letters'), d.letters.length ? d.letters.map((x) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, x.subject), h('span', { class: 'mute' }, `${x.author}, ${when(x.signed_at)}`), h('span', { class: 'push row' }, write && care.shareButton('letters', x, reload), h('button', { class: 'small', onclick: () => print(x) }, L('Print or save as PDF')))), h('details', {}, h('summary', {}, L('Show')), h('p', { class: 'mute pre' }, x.recipient), h('p', { class: 'pre' }, x.body)))) : empty(L('No letters yet.'))))
    }

    function overview() {
      const clinicians = staff.filter((s) => (s.active ?? 1) && ['physician', 'nurse'].includes(s.role))
      return h('div', { class: 'two' },
        h('div', {},
          card(L('Visits'), d.encounters.length ? d.encounters.map((e) => h('div', { class: 'item row' }, h('div', {}, h('strong', {}, nice(e.type)), e.reason ? ', ' + e.reason : '', h('div', { class: 'mute' }, `${e.clinician}, ${when(e.started_at)}`)), h('span', { class: 'push' }, tag(nice(e.status), e.status === 'open' ? 'good' : '')),
            e.status === 'open' && write && h('button', { class: 'small', onclick: guard(() => post(`/encounters/${e.id}/finish`, L('Visit finished'))()) }, L('Finish')))) : empty(L('No visits yet.')),
          can('patient:write') && fold(L('Start a visit'), () => form([
            ['type', L('Type'), { choices: ['outpatient', 'telehealth', 'inpatient', 'procedure', 'follow_up'] }], ['clinicianId', L('Clinician'), { choices: clinicians.map((s) => [s.id, s.name]), value: me.id }],
            ['reason', L('Reason'), { required: true, wide: true }], ['consentConfirmed', L('Telehealth only: identity checked and consent given for this visit'), { type: 'checkbox', wide: true }],
          ], L('Start visit'), post(`/patients/${id}/encounters`, L('Visit started'))))),
        ),
        d.clinical && h('div', {},
          d.questionnaires.length ? card(L('Questionnaires from the patient'), d.questionnaires.map((x) => h('details', { class: 'item' }, h('summary', {}, L`For ${day(x.date)}, answered ${when(x.at)}`), answers(x.answers)))) : null,
          card(L('Allergies'), d.allergies.map((a) => h('div', { class: 'item row' }, h('strong', {}, a.substance), (a.reaction || '') + links.origin(a), h('span', { class: 'push' }, tag(nice(a.severity), a.severity === 'severe' ? 'bad' : 'warn')), write && withdraw('allergies', a))),
            !d.allergies.length && (p.allergy_status === 'none_known' ? empty(L('No known allergies.')) : write ? h('button', { onclick: guard(() => post(`/patients/${id}/allergies`)({ noneKnown: true })) }, L('Confirm: no known allergies')) : empty(L('Not recorded.'))),
            write && fold(L('Add allergy'), () => form([['substance', L('Substance'), { required: true }], ['reaction', L('Reaction')], ['severity', L('Severity'), { choices: ['unknown', 'mild', 'moderate', 'severe'] }]], L('Add'), post(`/patients/${id}/allergies`)))),
          card(L('Diagnoses'), d.problems.length ? d.problems.map((x) => h('div', { class: 'item' }, h('strong', {}, x.icd10), ' ', x.description, h('div', { class: 'mute' }, (x.onset_date ? L`Since ${x.onset_date}` : when(x.recorded_at)) + (x.status === 'resolved' ? L(', resolved') : '') + links.origin(x)), write && h('div', { class: 'row' }, x.status === 'active' && h('button', { class: 'small', onclick: guard(() => post(`/problems/${x.id}/resolve`, L('Marked as resolved'))()) }, L('Mark as resolved')), withdraw('problems', x)))) : empty(L('No diagnoses.')),
            write && fold(L('Add diagnosis'), () => form([['icd10', 'ICD-10 code', { required: true }], ['description', L('Description'), { required: true }], ['onsetDate', L('Since'), { type: 'date' }], visitField], L('Add'), post(`/patients/${id}/problems`))))))
    }

    function background() {
      const list = (rows, path, line, none) => (rows.length ? rows.map((x) => h('div', { class: 'item' }, line(x), write && withdraw(path, x))) : empty(none))
      const today = new Date().toISOString().slice(0, 10)
      return h('div', { class: 'two' },
        h('div', {},
          card(L('Family and social history'), list(d.history, 'history', (x) => [h('strong', {}, `${nice(x.kind)}: ${x.topic}`), ' ', x.detail, x.icd10 ? ` (${x.icd10})` : ''], L('Nothing recorded.')),
            write && fold(L('Add history'), () => form([['kind', L('Type'), { choices: ['family', 'social'] }], ['topic', L('Relative, or topic such as tobacco'), { required: true }], ['detail', L('Details'), { required: true, wide: true }], ['icd10', 'ICD-10 code (optional)']], L('Add'), post(`/patients/${id}/history`)))),
          card(L('Procedures'), list(d.procedures, 'procedures', (x) => [h('strong', {}, x.description), x.code ? ` ${x.code_system.toUpperCase()} ${x.code}` : '', h('div', { class: 'mute' }, [x.performed_on, x.performer].filter(Boolean).join(', ') + links.origin(x))], L('No procedures recorded.')),
            write && fold(L('Add procedure'), () => form([['description', L('Procedure'), { required: true, wide: true }], ['performedOn', L('Date'), { type: 'date', required: true, value: today }], ['performer', L('Performed by')], ['codeSystem', L('Code system'), { choices: [['none', L('No code')], ['cpt', 'CPT'], ['cdt', L('CDT (dental)')], ['ops', L('OPS (Germany)')]] }], ['code', L('Code')], visitField], L('Add'), post(`/patients/${id}/procedures`))))),
        card(L('Vaccinations'), list(d.immunizations, 'immunizations', (x) => [h('div', { class: 'row' }, h('strong', {}, x.vaccine), x.status === 'refused' && tag(L('Refused'), 'warn')), h('div', { class: 'mute' }, [x.occurred_on, x.given_here ? L('given here') : L('reported'), x.lot && L`lot ${x.lot}`, x.manufacturer].filter(Boolean).join(', ') + links.origin(x))], L('No vaccinations recorded.')),
          write && fold(L('Add vaccination'), () => form([['vaccine', L('Vaccine'), { required: true }], ['cvx', L('CVX code')], ['status', L('Status'), { choices: ['given', 'refused'] }], ['occurredOn', L('Date'), { type: 'date', required: true, value: today }], ['lot', L('Lot / batch')], ['manufacturer', L('Manufacturer')], ['bodySite', L('Body site')], visitField, ['givenHere', L('Given here (needs the lot number)'), { type: 'checkbox', wide: true }]], L('Add'), post(`/patients/${id}/immunizations`)))))
    }

    function vitals() {
      const sets = new Map()
      for (const o of d.observations.filter((x) => x.category === 'vital')) (sets.get(o.set_id) || sets.set(o.set_id, []).get(o.set_id)).push(o)
      return h('div', {},
        write && card(L('Record vitals'), form([
          ['systolic', L('Systolic (mmHg)'), { mode: 'numeric' }], ['diastolic', L('Diastolic (mmHg)'), { mode: 'numeric' }], ['heartRate', L('Heart rate (/min)'), { mode: 'numeric' }], ['respiratoryRate', L('Respiratory rate (/min)'), { mode: 'numeric' }],
          ['spo2', L('SpO2 (%)'), { mode: 'numeric' }], ['oxygen', L('Supplemental oxygen'), { choices: [['', L('Not recorded')], ['no', L('No, room air')], ['yes', L('Yes')]] }], ['temperature', L('Temperature (°C)'), { mode: 'decimal' }],
          ['consciousness', L('Consciousness'), { choices: [['', L('Not recorded')], 'alert', ['confused', L('New confusion')], ['voice', L('Responds to voice')], ['pain', L('Responds to pain')], 'unresponsive'] }],
          ['weight', L('Weight (kg)'), { mode: 'decimal' }], ['height', L('Height (cm)'), { mode: 'decimal' }], ['pain', L('Pain (0-10)'), { mode: 'numeric' }], visitField, ['pregnant', L('Patient is pregnant (no NEWS2 score)'), { type: 'checkbox', wide: true }],
        ], L('Save vitals'), async (x) => {
          const { oxygen, ...rest } = x
          const r = await api(`/patients/${id}/vitals`, 'POST', { ...rest, ...(oxygen ? { onOxygen: oxygen === 'yes' } : {}) })
          toast(r.news2 ? L`Saved. NEWS2 ${r.news2.score} (${nice(r.news2.risk)} risk)` : L('Saved. NEWS2 not scored.')); await reload()
        }), h('p', { class: 'mute' }, L('NEWS2 needs respiratory rate, SpO2, oxygen, systolic, heart rate, temperature and consciousness, age 16 or over. It uses the standard oxygen scale: do not rely on it for patients with an 88-92 % target.'))),
        card(L('History'), sets.size ? [...sets.values()].map((s) => h('div', { class: 'item' }, h('div', { class: 'mute' }, when(s[0].recorded_at)), h('div', { class: 'row' }, s.map((o) => tag(`${L(o.label)} ${L(o.value)}${o.unit ? ' ' + o.unit.replace('mm[Hg]', 'mmHg').replace('Cel', '°C').replace('{score}', '') : ''}${o.flag ? ` (${nice(o.flag)})` : ''}`, o.flag === 'critical' ? 'bad' : o.flag ? 'warn' : ''))))) : empty(L('No vitals yet.'))))
    }

    function notes() {
      const templates = {
        consultation: L('Presenting complaint:\n\nHistory:\n\nExamination:\n\nAssessment:\n\nPlan:\n'), progress: L('Subjective:\n\nObjective:\n\nAssessment:\n\nPlan:\n'),
        operative: L('Indication:\n\nProcedure:\n\nTeam:\n\nAnaesthesia:\n\nFindings:\n\nTechnique:\n\nImplants / batches (record under Implants):\n\nBlood loss / complications:\n\nPost-operative orders:\n'),
        nursing: L('Situation:\n\nObservation:\n\nCare given:\n\nHandover:\n'), discharge: L('Diagnosis:\n\nProcedure and course:\n\nMedication at discharge:\n\nWound and activity advice:\n\nWarning signs and who to call:\n\nFlight and travel advice:\n\nFollow-up:\n'), psychotherapy: '',
      }
      const body = (n) => (n.body === null ? h('p', { class: 'mute' }, n.type === 'psychotherapy' ? L('Private to the author.') : L('Unsigned draft of a colleague.')) : h('p', { class: 'pre' }, n.body))
      const newNote = () => {
        const f = form([['type', L('Type'), { choices: Object.keys(templates) }], visitField, ['body', L('Text'), { type: 'area', wide: true, value: templates.consultation }]], L('Save draft'), post(`/patients/${id}/notes`, L('Draft saved')))
        expand(f.inputs.body)
        f.inputs.type.addEventListener('change', () => { const t = f.inputs.body; if (!t.value.trim() || Object.values(templates).includes(t.value)) t.value = templates[f.inputs.type.value] })
        return f
      }
      const last = d.notes.find((n) => n.status === 'signed' && !n.parent_id && n.body && n.type !== 'psychotherapy'), signs = d.observations.filter((x) => x.category === 'vital'), form1 = d.questionnaires[0]
      const lines = (t) => t.replace(/\n\s*\n/g, '\n').trim()
      const free = write && SCRIBE.panel({
        id, name: fullName(p), vip: !!p.vip, visit, visits: [...visits.map((e) => [e.id, `${nice(e.type)}, ${when(e.started_at)}`]), ['', L('No visit')]], reload,
        vitals: signs.length && (() => L`Vital signs (${when(signs[0].recorded_at)}): ` + signs.filter((x) => x.set_id === signs[0].set_id).map((o) => `${L(o.label)} ${L(o.value)}${o.unit ? ' ' + o.unit.replace('mm[Hg]', 'mmHg').replace('Cel', '°C').replace('{score}', '') : ''}`).join(', ')),
        questionnaire: form1 && (() => L`Questionnaire (${when(form1.at)}, answered by the patient):` + '\n' + Object.keys(QUESTION).filter((k) => form1.answers[k]).map((k) => `- ${L(QUESTION[k])}: ${lines(String(form1.answers[k]))}`).join('\n')),
        lastNote: last && (() => L`Last note (${when(last.signed_at)}, ${last.author}):` + '\n' + lines(last.body)),
      })
      return h('div', {}, free, card(L('Notes'), write && fold(L('New note'), newNote), d.notes.filter((n) => !n.parent_id).map((n) => h('div', { class: 'item' },
        h('div', { class: 'row' }, h('h3', {}, nice(n.type)), tag(nice(n.status), n.status === 'signed' ? 'good' : 'warn'), h('span', { class: 'mute push' }, `${n.author}, ${when(n.signed_at || n.updated_at)}`)), n.aid && h('p', { class: 'mute' }, SCRIBE.aidText(n.aid)),
        n.status === 'draft' && n.author_id === me.id
          ? (() => {
              let version = n.version
              const saveIt = async (x) => { version = (await api('/notes/' + n.id, 'PUT', { ...x, version })).version }
              const f = form([['body', L('Text'), { type: 'area', wide: true, value: n.body }]], L('Save draft'), async (x) => { await saveIt(x); toast(L('Draft saved')) })
              expand(f.inputs.body); f.append(h('button', { type: 'button', onclick: guard(async () => { await saveIt({ body: f.inputs.body.value }); if (confirm(L('Sign this note? Signed notes cannot be changed.'))) await post(`/notes/${n.id}/sign`, L('Signed'))({ version }) }) }, L('Save and sign')))
              return f
            })()
          : body(n),
        d.notes.filter((x) => x.parent_id === n.id).reverse().map((x) => h('div', { class: 'box warn' }, h('div', { class: 'mute' }, L`Addendum, ${x.author}, ${when(x.signed_at)}`), body(x))),
        n.status === 'signed' && n.body !== null && write && fold(L('Add addendum'), () => form([['body', L('Addendum (signed when saved)'), { type: 'area', wide: true }]], L('Sign addendum'), post(`/notes/${n.id}/addendum`, L('Addendum signed')))))), !d.notes.length && empty(L('No notes yet.'))))
    }

    function medication() {
      const show = (alerts) => h('div', { class: 'box alerts wide ' + (alerts.some((a) => a.level !== 'info') ? 'bad' : 'warn') }, h('strong', {}, L('Safety check')), h('ul', {}, alerts.map((a) => h('li', {}, alertText(a.message)))))
      return h('div', {},
        can('prescribe') && (visit ? card(L('Prescribe'), h('p', { class: 'mute' }, L('The interaction database covers 21 medicines. Anything else is reported as not checked.')), form([
          visitField, ['drugName', L('Medicine'), { required: true }], ['dose', L('Dose'), { required: true }], ['route', L('Route'), { choices: ['oral', 'subcutaneous', 'intramuscular', 'intravenous', 'topical', 'inhaled', 'rectal', 'ophthalmic', 'other'] }], ['frequency', L('Frequency'), { required: true }],
          ['durationDays', L('Days'), { mode: 'numeric' }], ['drugCode', L('National drug code (optional)')], ['instructions', L('Instructions'), { wide: true }], ['controlled', L('Controlled medicine'), { type: 'checkbox', wide: true }], ['overrideReason', L('Reason for overriding a safety alert'), { wide: true }],
        ], L('Check and prescribe'), async (x, el) => {
          el.querySelector('.alerts')?.remove()
          try { const r = await api(`/patients/${id}/prescriptions`, 'POST', x); toast(r.alerts.length ? L('Prescribed. ') + alertText(r.alerts[r.alerts.length - 1].message) : L('Prescribed. No alerts.')); await reload() }
          catch (e) { if (e.alerts) el.prepend(show(e.alerts)); throw e }
        })) : card(L('Prescribe'), empty(L('Start a visit first. Prescriptions belong to a visit.')))),
        card(L('Medication'), d.prescriptions.length ? d.prescriptions.map((m) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, m.drug_name), `${m.dose}, ${nice(m.route)}, ${m.frequency}${m.duration_days ? L`, ${m.duration_days} days` : ''}`, h('span', { class: 'push' }, m.controlled ? tag(L('Controlled'), 'warn') : '', ' ', tag(nice(m.status), m.status === 'active' ? 'good' : ''))),
          h('div', { class: 'mute' }, `${m.prescriber}, ${when(m.prescribed_at)}`, m.instructions ? `. ${m.instructions}` : '', m.stop_reason ? L`. Stopped: ${m.stop_reason}` : ''),
          m.alerts.length ? h('div', { class: 'mute' }, L('At prescribing: '), m.alerts.map((a) => alertText(a.message)).join(' '), m.override_reason ? L` Reason given: ${m.override_reason}` : '') : null,
          m.status === 'active' && can('prescribe') && fold(L('Stop'), () => form([['reason', L('Reason'), { required: true }]], L('Stop medicine'), post(`/prescriptions/${m.id}/stop`, L('Stopped')))))) : empty(L('No medication.'))),
        links.outside(d, id, { fold, post, withdraw }))
    }

    function orders() {
      const values = (o) => d.observations.filter((x) => x.order_id === o.id)
      const resultForm = (o) => {
        const lines = h('div', { class: 'wide' })
        const line = () => { const r = h('div', { class: 'grid item' }, [['label', L('Test')], ['value', L('Value')], ['unit', L('Unit')], ['refRange', L('Reference')], ['loinc', 'LOINC']].map(([k, l]) => h('label', {}, h('span', {}, l), h('input', { 'data-k': k }))), h('label', {}, h('span', {}, L('Flag')), h('select', { 'data-k': 'flag' }, [['', L('Normal')], 'low', 'high', 'abnormal', 'critical'].map((c) => (Array.isArray(c) ? h('option', { value: c[0] }, c[1]) : h('option', { value: c }, nice(c))))))); lines.append(r) }
        if (o.category === 'lab') line()
        const f = form([['report', o.category === 'lab' ? L('Comment') : L('Report'), { type: 'area', wide: true }], ['critical', L('Critical finding'), { type: 'checkbox', wide: true }]], L('Save result'), async (x) => {
          const v = [...lines.children].map((r) => Object.fromEntries([...r.querySelectorAll('[data-k]')].map((i) => [i.dataset.k, i.value]))).filter((r) => r.label || r.value)
          await post(`/orders/${o.id}/result`, L('Result saved'))({ ...x, values: v })
        })
        f.prepend(lines, h('button', { type: 'button', class: 'small', onclick: line }, L('Add value')))
        return f
      }
      return h('div', {},
        can('order') && card(L('New order'), form([['category', L('Type'), { choices: ['lab', 'imaging', 'procedure', 'referral'] }], ['description', L('Order'), { required: true }], ['code', L('Code (CPT / LOINC)')], ['priority', L('Priority'), { choices: ['routine', 'urgent', ['stat', L('Immediately')]] }], ['indication', L('Clinical question')], visitField], L('Order'), post(`/patients/${id}/orders`, L('Ordered')))),
        card(L('Orders and results'), d.orders.length ? d.orders.map((o) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, o.description), tag(nice(o.category)), o.priority !== 'routine' && tag(nice(o.priority), 'warn'), o.has_critical ? tag(L('Critical'), 'bad') : null, h('span', { class: 'push' }, tag(o.status === 'resulted' ? L('Waiting for review') : nice(o.status), o.status === 'reviewed' ? 'good' : o.status === 'resulted' ? 'warn' : ''))),
          h('div', { class: 'mute' }, `${o.ordered_by_name}, ${when(o.ordered_at)}`, o.indication ? `. ${o.indication}` : ''),
          values(o).length ? table([L('Test'), L('Value'), L('Reference'), ''], values(o).map((v) => cells(v.label, `${v.value} ${v.unit || ''}`, v.ref_range || '', v.flag ? tag(nice(v.flag), v.flag === 'critical' ? 'bad' : 'warn') : ''))) : null,
          o.report ? h('p', { class: 'pre' }, o.report) : null,
          o.status === 'ordered' && write && fold(L('Enter result'), () => resultForm(o)), o.status === 'resulted' && can('order') && h('button', { class: 'main small', onclick: guard(() => post(`/orders/${o.id}/review`, L('Marked as reviewed'))()) }, L('Mark as reviewed')))) : empty(L('No orders yet.'))))
    }

    function implants() {
      return card(L('Implants, injectables and batches'), d.devices.length ? table([L('Product'), L('Manufacturer'), L('Lot'), L('Serial'), L('Site'), L('Used on')], d.devices.map((x) => cells([x.name, ' ', tag(nice(x.kind))], x.manufacturer, x.lot, x.serial || '', x.body_site || '', x.used_on))) : empty(L('Nothing recorded.')),
        write && fold(L('Add product'), () => form([['kind', L('Type'), { choices: ['implant', 'injectable', 'stapler', 'mesh', 'other'] }], ['name', L('Product'), { required: true }], ['manufacturer', L('Manufacturer'), { required: true }], ['lot', L('Lot / batch'), { required: true }], ['serial', L('Serial number')], ['udi', 'UDI'], ['bodySite', L('Body site')], ['usedOn', L('Used on'), { type: 'date', required: true, value: new Date().toISOString().slice(0, 10) }], visitField], L('Add'), post(`/patients/${id}/devices`))))
    }

    function privacy() {
      return h('div', { class: 'two' },
        card(L('Consents'), d.consents.length ? d.consents.map((x) => h('div', { class: 'item' }, h('strong', {}, nice(x.type)), ' ', tag(nice(x.status), x.status === 'granted' ? 'good' : 'bad'), h('div', { class: 'mute' }, `${nice(x.method)}, ${x.recorded_by_name}, ${when(x.recorded_at)}`, x.detail ? `. ${x.detail}` : ''))) : empty(L('No consents recorded.')),
          can('patient:write') && fold(L('Record consent'), () => form([['type', L('For'), { choices: ['treatment', 'procedure', 'telehealth', 'photography', 'recording', 'cross_border_sharing', 'marketing'] }], ['status', L('Decision'), { choices: ['granted', 'withdrawn'] }], ['method', L('How'), { choices: ['written', 'electronic', 'verbal'] }], ['detail', L('Details'), { wide: true }]], L('Record'), post(`/patients/${id}/consents`)))),
        write && card(L('Access'), form([['restricted', L('Restrict this record to the care team'), { type: 'checkbox', wide: true, checked: !!p.restricted }], ['vip', L('VIP: always restricted, and nothing goes to the health information exchange'), { type: 'checkbox', wide: true, checked: !!p.vip }], ['hieOptOut', L('Patient opts out of health information exchange'), { type: 'checkbox', wide: true, checked: !!p.hie_opt_out }]], L('Save'), post(`/patients/${id}/privacy`)),
          fold(L('Add a colleague to the care team'), () => form([['staffId', L('Colleague'), { choices: staff.filter((s) => ['physician', 'nurse'].includes(s.role)).map((s) => [s.id, s.name]) }]], L('Add'), post(`/patients/${id}/care-team`)))), can('clinical:read') && disclosures()) 
    }

    /** Data given to others outside treatment and billing, for example to an authority. Patients may ask for this list. */
    function disclosures() {
      const list = h('div', {})
      const load = guard(async () => {
        const rows = await api(`/patients/${id}/disclosures`)
        list.replaceChildren(rows.length ? table([L('Date'), L('Recipient'), L('What was shared'), L('Purpose')], rows.map((r) => cells(day(r.disclosedOn, { dateStyle: 'medium' }), [r.recipient, h('div', { class: 'mute' }, r.address || '')], r.what, [r.purpose, h('div', { class: 'mute' }, r.by)]))) : empty(L('Nothing recorded in the last six years.')))
      })
      return card(L('Data given to others'), h('p', { class: 'mute' }, L('Record here when data leaves the clinic for another reason than treatment, payment or running the clinic, for example to an authority. Entries cannot be changed.')),
        list, h('button', { class: 'small', onclick: load }, L('Show list')),
        write && fold(L('Add entry'), () => form([['disclosedOn', L('Date'), { type: 'date', required: true, value: new Date().toISOString().slice(0, 10) }], ['recipient', L('Recipient'), { required: true }], ['address', L('Address')], ['what', L('What was shared'), { required: true, wide: true }], ['purpose', L('Purpose'), { required: true, wide: true }]], L('Save'), async (x) => { await api(`/patients/${id}/disclosures`, 'POST', x); toast(L('Saved')); await load() })))
    }

    function details() {
      const insurance = card(L('Insurance'), d.coverages.length ? d.coverages.map((x) => h('div', { class: 'item' }, h('strong', {}, x.payer), ' ', x.plan || '', h('div', { class: 'mute' }, [x.member_no && L`Member ${x.member_no}`, x.valid_from && L`from ${x.valid_from}`, x.valid_to && L`until ${x.valid_to}`].filter(Boolean).join(', ')), can('patient:write') && withdraw('coverages', x))) : empty(L('No insurance recorded.')),
        can('patient:write') && fold(L('Add insurance'), () => form([['payer', L('Insurer'), { required: true }], ['payerCode', L('Insurer code')], ['memberNo', L('Member number')], ['plan', L('Plan')], ['validFrom', L('Valid from'), { type: 'date' }], ['validTo', L('Valid until'), { type: 'date' }]], L('Add'), post(`/patients/${id}/coverages`))))
      return h('div', {}, card(L('Personal details'), can('patient:write')
        ? form(patientFields(p, d.identifiers), L('Save'), async (x) => { await api('/patients/' + id, 'PUT', patientBody(x)); toast(L('Saved')); await reload() })
        : table(['', ''], [cells(L('Phone'), p.phone || ''), cells(L('Email'), p.email || ''), cells(L('Address'), p.address || '')])), insurance)
    }
  }

  // --- Other pages ---
  function recall() {
    const out = h('div', {})
    shell('recall', h('h1', {}, L('Batch recall')), h('p', { class: 'mute' }, L('Find every patient who received a product from one lot.')), card(null, form([['lot', L('Lot / batch number'), { required: true }]], L('Search'), async (d) => {
      const rows = await api('/devices/recall?lot=' + encodeURIComponent(d.lot))
      out.replaceChildren(card(L`${rows.length} found`, rows.length ? table([L('Patient'), 'MRN', L('Product'), L('Used on'), L('Contact'), L('Language')], rows.map((r) => cells(fullName(r), r.mrn, `${r.manufacturer} ${r.name}`, r.used_on, [r.phone, r.email].filter(Boolean).join(', '), r.language))) : empty(L('Nobody received this lot here.'))))
    })), out)
  }
  async function exchange() {
    const rows = await api('/hie/messages')
    const s = { ready: [L('Complete'), 'good'], incomplete: [L('Data missing'), 'warn'], held_opt_out: [L('Patient opted out'), ''] }
    shell('exchange', h('h1', {}, L('Health information exchange')), h('div', { class: 'box warn' }, L('Preparation only: messages are drafted and checked here, but nothing is sent to NABIDH yet.')),
      card(null, rows.length ? table([L('When'), 'MRN', L('Message'), L('State'), L('Missing')], rows.map((r) => cells(when(r.created_at), r.mrn, r.message_type, tag(...s[r.status]), r.issues.join(', ')))) : empty(L('No messages yet.'))))
  }
  async function staffPage() {
    staff = await api('/staff'); cal = await api('/calendar')
    const profile = (s) => (s.role !== 'physician' ? '' : h('select', { 'aria-label': L`Public profile of ${s.name}`, onchange: guard(async (e) => { try { await api(`/staff/${s.id}/doctor`, 'POST', { doctorId: e.target.value || null }); toast(L('Saved')) } finally { await staffPage() } }) }, h('option', { value: '' }, L('No public profile')), cal.doctors.map((d) => h('option', { value: d.id, selected: d.id === s.doctor_id }, d.name))))
    shell('staff', h('h1', {}, L('Staff')), h('br'), card(null, table([L('Name'), L('Role'), L('Email'), L('Licence'), L('Public profile'), L('Two-step login'), ''], staff.map((s) => cells(s.name, nice(s.role), s.email, s.license_no || '', profile(s), s.mfa_on ? tag(L('On'), 'good') : tag(L('Not set up'), 'warn'), s.id === me.id ? L('You') : h('div', { class: 'row' }, s.mfa_on && h('button', { class: 'small', onclick: guard(async () => { if (!confirm(L`Reset two-step login for ${s.name}? Make sure it is really them who asked.`)) return; await api(`/staff/${s.id}/reset-mfa`, 'POST'); toast(L('Reset. They set it up again at the next sign-in.')); await staffPage() }) }, L('Reset two-step login')), s.active && h('button', { class: 'small', onclick: guard(async () => { if (!confirm(L`Give ${s.name} a new password? Make sure it is really them who asked. All their devices are signed out.`)) return; const r = await api(`/staff/${s.id}/reset-password`, 'POST'); await staffPage(); document.querySelector('main').prepend(h('div', { class: 'box good' }, h('p', {}, L`New password for ${s.name}. It is shown only now and works for one sign-in. Tell them in person or by phone.`), h('p', { class: 'key' }, r.password))) }) }, L('New password')), h('button', { class: 'small', onclick: guard(async () => { await api(`/staff/${s.id}/active`, 'POST', { active: !s.active }); await staffPage() }) }, s.active ? L('Deactivate') : L('Activate'))))))),
      card(L('Add staff member'), form([['name', L('Name'), { required: true }], ['email', L('Email'), { type: 'email', required: true }], ['role', L('Role'), { choices: ['physician', 'nurse', 'reception', 'auditor', 'admin'] }], ['licenseNo', L('Licence number')], ['password', L('First password (12+ characters)'), { type: 'password', required: true, auto: 'new-password' }]], L('Add'), async (d) => { await api('/staff', 'POST', d); toast(L('Added. At the first sign-in they choose their own password.')); await staffPage() })))
  }
  async function audit(f = {}) {
    const [rows, urgent] = await Promise.all([api('/audit?' + new URLSearchParams(Object.entries(f).filter(([, v]) => v))), api('/audit/emergencies')])
    me.emergenciesToReview = can('audit:review') ? urgent.filter((r) => !r.reviewed_at).length : 0
    const state = h('span', {}, '')
    shell('audit', h('div', { class: 'row' }, h('h1', {}, L('Access log')), state, h('button', { class: 'push', onclick: guard(async () => { const v = await api('/audit/verify'); state.replaceChildren(v.intact ? tag(L`Intact, ${v.entries} entries`, 'good') : tag(L`Changed at entry ${v.brokenAt}`, 'bad'), h('div', { class: 'mute' }, v.copies === null ? L('No second copy is set up. Write this fingerprint down somewhere else: ') : L`Compared with ${v.copies} copies in the second store. Fingerprint: `, h('code', {}, v.head))) }) }, L('Check integrity'))), h('br'),
      card(L('Emergency access'), urgent.length ? urgent.map((r) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, r.staff), L`opened ${r.mrn}`, h('span', { class: 'push' }, r.reviewed_at ? tag(nice(r.review_outcome), r.review_outcome === 'justified' ? 'good' : 'bad') : tag(L('To review'), 'warn'))),
        h('p', {}, r.reason), h('div', { class: 'mute' }, L`${when(r.created_at)}, ${r.actions} recorded actions` + (r.reviewed_at ? L`. Reviewed by ${r.reviewer}: ${r.review_note}` : '')),
        !r.reviewed_at && can('audit:review') && fold(L('Review'), () => form([['outcome', L('Result'), { choices: ['justified', 'not_justified'] }], ['note', L('Note'), { required: true, wide: true }]], L('Save review'), async (x) => { await api(`/audit/emergencies/${r.id}/review`, 'POST', x); toast(L('Reviewed')); await audit(f) })))) : empty(L('Emergency access has not been used.'))),
      card(L('All activity'), form([['mrn', L('Record (MRN)'), { value: f.mrn }], ['staffId', L('Staff member'), { choices: [['', L('Everyone')], ...staff.map((s) => [s.id, s.name])], value: f.staffId || '' }], ['only', L('Show'), { choices: [['', L('Everything')], ['emergency', L('Emergency access')], ['sensitive', L('Restricted records')], ['outside_care', L('Charts opened outside the care team')], ['denied', L('Refused access and failed logins')]], value: f.only || '' }]], L('Filter'), async (d) => audit({ ...d, mrn: d.mrn.trim() })),
        table([L('When'), L('Who'), L('Action'), L('Patient'), L('Detail')], rows.map((r) => cells(when(r.at), [r.staff || '', h('div', { class: 'mute' }, nice(r.staff_role))], [`${nice(r.action)}: ${nice(r.resource)} `, r.break_glass ? tag(L('Emergency'), 'bad') : ''], r.mrn || '', r.detail || '')))))
  }

  // --- Data protection duties ---
  const DUTY = {
    security_official: ['Security officer named', 'Write down who is responsible.'], risk_analysis: ['Risk analysis', 'What could happen to patient data, and how likely is it?'], risk_management: ['Measures against the risks', 'What was done about each risk?'],
    policies: ['Written rules', 'Access, passwords, devices, leaving staff and sanctions.'], training: ['Staff training', 'Who was trained, and on what?'], contracts: ['Contracts with service providers', 'Hosting, email, video relay: is there a signed contract for each?'],
    log_review: ['Access log checked', 'Look for access without a reason and for failed logins.'], access_review: ['Staff access checked', 'Does everyone still need their account and role?'], backup_test: ['Backup restored as a test', 'Which backup, and was the data complete?'],
    contingency_plan: ['Emergency plan', 'How does the clinic work when the system is down?'], evaluation: ['Yearly evaluation', 'Do the rules still fit the way you work?'], incident: ['Security incident', 'What happened, who was affected, what was done, who was informed?'],
  }
  async function compliance() {
    const d = await api('/compliance'), k = d.checks, STATES = { done: [L('Done'), 'good'], overdue: [L('Overdue'), 'bad'], missing: [L('Nothing recorded yet'), 'warn'] }, short = (x) => day(x, { dateStyle: 'medium' })
    const record = (topic) => form([['doneOn', L('Date'), { type: 'date', required: true, value: new Date().toISOString().slice(0, 10) }], ['note', L(DUTY[topic][1]), { type: 'area', required: true, wide: true }]], L('Save'), async (x) => { await api('/compliance', 'POST', { ...x, topic }); toast(L('Saved')); await compliance() })
    const check = (good, text, more) => h('div', { class: 'item row' }, tag(good ? L('OK') : L('To do'), good ? 'good' : 'bad'), h('span', {}, text, more ? h('div', { class: 'mute' }, more) : ''))
    shell('compliance', h('h1', {}, L('Data protection')), h('p', { class: 'mute' }, L('Proof of the regular duties under the HIPAA Security Rule. Entries cannot be changed or deleted. This page alone does not make the clinic compliant.')),
      h('div', { class: 'two' },
        card(L('Checked by the system'), check(k.logIntact, L('Access log is unchanged')), check(k.secondCopy, L('Access log has a second copy')), check(!k.withoutTwoStep.length, L('Everyone uses two-step login'), k.withoutTwoStep.join(', ')),
          check(!k.emergenciesToReview, L('All emergency access is reviewed')), check(!k.unused.length, L('No account unused for 90 days'), k.unused.join(', '))),
        card(L('Security incidents'), d.entries.filter((e) => e.topic === 'incident').map((e) => h('div', { class: 'item' }, h('strong', {}, short(e.doneOn)), h('div', { class: 'pre' }, e.note), h('div', { class: 'mute' }, e.by))), !d.entries.some((e) => e.topic === 'incident') && empty(L('No incidents recorded.')), can('audit:review') && fold(L('Record incident'), () => record('incident')))),
      card(L('Regular duties'), d.duties.map((x) => { const old = d.entries.filter((e) => e.topic === x.topic); return h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, L(DUTY[x.topic][0])), h('span', { class: 'mute' }, x.last ? L`last on ${short(x.last)}, next by ${short(x.due)}` : L`every ${x.days} days`), h('span', { class: 'push' }, tag(...STATES[x.state]))),
        old.length ? h('details', {}, h('summary', {}, L`Entries (${old.length})`), old.map((e) => h('div', { class: 'item' }, h('div', { class: 'pre' }, e.note), h('div', { class: 'mute' }, `${short(e.doneOn)}, ${e.by}`)))) : '', can('audit:review') && fold(L('Add entry'), () => record(x.topic))) })))
  }

  start().catch((e) => { me = null; login(e.error === 'signed_out' ? '' : E(e.message)) })
})()
