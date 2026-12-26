(() => {
  'use strict'
  const root = document.getElementById('app')
  let me = null, staff = [], tab = 'overview'

  // Everything goes through h(): strings become text nodes, never HTML.
  function h(tag, props, ...kids) {
    const el = document.createElement(tag)
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
      else if (k === 'value') el.value = v
      else el.setAttribute(k, v === true ? '' : v)
    }
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid)
    return el
  }
  const toast = (m) => { const t = document.getElementById('toast'); t.textContent = m; t.className = 'on'; setTimeout(() => (t.className = ''), 3500) }
  const can = (p) => me.permissions.includes(p)
  const when = (s) => (s ? new Date(s).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '')
  const nice = (s) => String(s ?? '').replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase())
  const tag = (t, cls) => h('span', { class: 'tag ' + (cls || '') }, t)
  const fullName = (p) => `${p.family_name}, ${p.given_name}`
  const empty = (t) => h('p', { class: 'mute' }, t)

  async function api(path, method = 'GET', body, background) {
    const r = await fetch('/api/ehr' + path, { method, headers: { ...(background ? { 'X-Background': '1' } : {}), ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }) }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) })
    const j = await r.json().catch(() => ({ message: 'The server did not answer properly.' }))
    if (r.ok) return j.data
    if (r.status === 401 && me) { leave(); login('Your session has ended. Please sign in again.') }
    throw Object.assign(new Error(j.message || 'Something went wrong.'), j)
  }
  const guard = (fn) => async (...a) => { try { await fn(...a) } catch (e) { if (me) toast(e.message) } }

  /** fields: [name, label, options]. Options: type, required, value, choices, wide, max */
  function form(fields, submitLabel, onSubmit, cls = 'grid') {
    const err = h('p', { class: 'err wide', role: 'alert' })
    const inputs = {}
    const btn = h('button', { class: 'main', type: 'submit' }, submitLabel)
    const el = h('form', { class: cls, novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault(); err.textContent = ''; btn.disabled = true
      const data = {}
      for (const [k, i] of Object.entries(inputs)) data[k] = i.type === 'checkbox' ? i.checked : i.value
      try { await onSubmit(data, el) } catch (e) { err.textContent = e.message; if (e.after) e.after(el) } finally { btn.disabled = false }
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
      root.replaceChildren(h('div', { class: 'login' }, h('div', {}, h('img', { src: '/static/images/brand/german-select-logo.png', alt: 'German Select' }), body)))
      body.prepend(h('h1', {}, title), text || '')
      body.querySelector('input').focus()
    }
    const askCode = (d) => screen('Two-step login', h('p', {}, 'Enter the 6-digit code from your authenticator app, or one of your recovery codes.'),
      form([['code', 'Code', { auto: 'one-time-code' }]], 'Continue', async (x) => { await api('/auth/login', 'POST', { ...d, code: x.code }); await start() }, ''))
    screen('Clinical record', message ? h('p', { class: 'err' }, message) : null,
      form([['email', 'Email', { type: 'email', auto: 'username' }], ['password', 'Password', { type: 'password', auto: 'current-password' }]], 'Sign in', enter, ''))
  }
  async function setUpMfa() {
    const { secret, qr } = await api('/auth/mfa/start', 'POST')
    const n = qr.length + 8, NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path')
    svg.setAttribute('viewBox', `0 0 ${n} ${n}`); svg.setAttribute('class', 'qr'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR code for the authenticator app')
    path.setAttribute('d', qr.flatMap((row, y) => [...row].map((v, x) => (v === '1' ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')); svg.append(path)
    root.replaceChildren(h('main', {}, h('h1', {}, 'Set up two-step login'), h('br'), card(null,
      h('p', {}, 'Patient records need a second step when you sign in: a code from an authenticator app on your phone, for example Google Authenticator or Microsoft Authenticator.'),
      h('div', { class: 'two' }, h('div', {}, h('p', {}, h('strong', {}, '1. Scan this in the app')), svg, h('p', { class: 'mute' }, 'Cannot scan? Enter this key by hand:'), h('p', { class: 'pre key' }, secret.match(/.{4}/g).join(' '))),
        h('div', {}, h('p', {}, h('strong', {}, '2. Enter the code the app shows')), form([['code', '6-digit code', { required: true, auto: 'one-time-code', mode: 'numeric', max: 6 }]], 'Turn on', async (d) => {
          const { recoveryCodes } = await api('/auth/mfa/confirm', 'POST', { code: d.code.trim() })
          root.replaceChildren(h('main', {}, h('h1', {}, 'Your recovery codes'), h('br'), card(null, h('p', {}, 'If you lose your phone, each of these codes signs you in once. Print them or write them down now. They are not shown again.'),
            h('ul', { class: 'codes' }, recoveryCodes.map((x) => h('li', {}, x))), h('button', { class: 'main', onclick: guard(start) }, 'I have saved them'))))
        }))))))
  }

  // --- Automatic sign-out ---
  // The server ends the session after me.idleSeconds without activity. This keeps it alive while someone is
  // typing a long note, warns shortly before, and clears the screen in time.
  let lastInput = 0, lastPing = 0, clock = null, warning = null, connectTimer = null
  for (const e of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(e, () => { lastInput = Date.now() }, { passive: true, capture: true })
  function leave() { me = null; clearInterval(clock); clearInterval(connectTimer); warning?.remove(); warning = null }
  function watchIdle() {
    clearInterval(clock); lastInput = lastPing = Date.now()
    clock = setInterval(async () => {
      if (!me) return
      const idle = (Date.now() - lastInput) / 1000
      if (idle >= me.idleSeconds) { api('/auth/logout', 'POST', {}, true).catch(() => {}); leave(); return login('You were signed out because nothing happened for a while.') }
      if (idle > me.idleSeconds - 60) { if (!warning) { warning = h('div', { class: 'box warn idle', role: 'alert' }, 'You will be signed out in a minute. Move on to stay signed in.'); document.body.append(warning) } }
      else { warning?.remove(); warning = null }
      if (lastInput > lastPing && Date.now() - lastPing > 120_000) { lastPing = Date.now(); api('/auth/me').catch(() => {}) }
    }, 5000)
  }

  function shell(active, ...content) {
    if (active !== 'connect') clearInterval(connectTimer)
    const nav = (id, label, fn, show = true) => show && h('button', { 'aria-current': active === id ? 'page' : null, onclick: guard(fn) }, label)
    root.replaceChildren(
      h('header', { class: 'top' },
        h('img', { src: '/static/images/brand/german-select-emblem.png', alt: 'German Select' }),
        h('nav', { class: 'row', 'aria-label': 'Main' },
          nav('work', 'My work', worklist, can('clinical:read')), nav('patients', 'Patients', () => patients(), can('patient:read')),
          nav('bookings', 'Bookings', bookings, can('patient:read')), nav('connect', 'Video requests', connect, can('prescribe')),
          nav('recall', 'Batch recall', recall, can('clinical:read')), nav('exchange', 'Exchange', exchange, can('hie:read') && !!me.hie),
          nav('staff', 'Staff', staffPage, can('staff:manage')), nav('audit', me.emergenciesToReview ? `Access log (${me.emergenciesToReview} to review)` : 'Access log', () => audit(), can('audit:read'))),
        h('div', { class: 'who' }, me.name, h('br'), `${nice(me.role)}, ${me.facility}`),
        h('button', { onclick: guard(async () => { await api('/auth/logout', 'POST'); leave(); login() }) }, 'Sign out')),
      h('main', {}, content))
    window.scrollTo(0, 0)
  }
  async function start() {
    me = await api('/auth/me')
    if (!me.mfaOn) return setUpMfa()
    watchIdle()
    staff = await api('/staff')
    await (can('clinical:read') ? worklist() : can('patient:read') ? patients() : audit())
  }

  // --- Work list ---
  async function worklist() {
    const w = await api('/worklist')
    const open = (r, t) => h('button', { class: 'small', onclick: guard(() => { tab = t; return patient(r.patient_id) }) }, 'Open')
    shell('work', h('h1', {}, 'My work'), h('p', { class: 'mute' }, 'Everything here is waiting for you.'),
      card(`Results to review (${w.results.length})`, w.results.length ? table(['Patient', 'Order', 'Received', '', ''], w.results.map((r) => cells(fullName(r), r.description, when(r.resulted_at), r.has_critical ? tag('Critical', 'bad') : '', open(r, 'orders')))) : empty('No results waiting.')),
      card(`Open visits (${w.visits.length})`, w.visits.length ? table(['Patient', 'Visit', 'Reason', 'Started', ''], w.visits.map((r) => cells(fullName(r), nice(r.type), r.reason, when(r.started_at), open(r, 'overview')))) : empty('No open visits.')),
      card(`Unsigned notes (${w.notes.length})`, w.notes.length ? table(['Patient', 'Note', 'Last saved', ''], w.notes.map((r) => cells(fullName(r), nice(r.type), when(r.updated_at), open(r, 'notes')))) : empty('All notes are signed.')))
  }

  // --- Requests from patients ---
  async function bookings() {
    const rows = await api('/bookings'), set = (b, status) => guard(async () => { await api(`/bookings/${b.id}/status`, 'POST', { status }); toast(nice(status)); await bookings() })
    const line = (b) => cells([b.date, h('br'), b.time], b.doctor, [h('strong', {}, b.name), h('div', { class: 'mute' }, [b.phone, b.email].filter(Boolean).join(', ')),
      b.symptoms?.length ? h('div', {}, 'Symptoms: ' + b.symptoms.join(', ')) : '', b.notes ? h('div', { class: 'pre' }, b.notes) : '', b.hasHealthDetails ? h('div', { class: 'mute' }, 'Health details: visible to clinical staff') : ''],
    b.type === 'onsite' ? 'In person' : 'Video', tag(b.status === 'requested' ? 'New' : nice(b.status), { requested: 'warn', confirmed: 'good' }[b.status]),
    h('div', { class: 'row' }, b.status === 'requested' && h('button', { class: 'small main', onclick: set(b, 'confirmed') }, 'Confirm'), b.status !== 'cancelled' && h('button', { class: 'small', onclick: (e) => confirm('Cancel this booking? Tell the patient yourself, no message is sent.') && set(b, 'cancelled')(e) }, 'Cancel')))
    shell('bookings', h('h1', {}, 'Bookings'), h('p', { class: 'mute' }, 'Requests from the website. No email or text message is sent yet: call or write to the patient, then confirm here.'),
      card(null, rows.length ? table(['When', 'Doctor', 'Patient', 'Type', 'Status', ''], rows.map(line)) : empty('No upcoming bookings.')))
  }

  async function connect() {
    const known = new Map(), list = h('div', {}), state = h('span', {}), button = h('button', { class: 'main' })
    const room = (r) => window.open(r.room, '_blank', 'noopener,noreferrer')
    const refresh = async (background) => {
      const d = await api('/connect?known=' + [...known.keys()].join(','), 'GET', undefined, background)
      const before = known.size
      const open = d.requests.map((r) => { const x = Object.assign(known.get(r.id) || {}, r); known.set(r.id, x); return x })
      for (const id of [...known.keys()]) if (!open.some((r) => r.id === id)) known.delete(id)
      state.replaceChildren(d.onCall ? tag('Patients can reach you', 'good') : tag('Not taking requests', 'warn'))
      button.textContent = d.onCall ? 'Stop taking requests' : 'Take requests'
      button.onclick = guard(async () => { await api('/connect/on-call', 'POST', { on: !d.onCall }); await refresh() })
      if (background && known.size > before) toast('New video request')
      list.replaceChildren(card(`Requests (${open.length})`, open.length ? open.map((r) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, r.name), h('span', { class: 'mute' }, `${r.phone || 'no phone'}, language: ${r.language.toUpperCase()}, since ${when(r.requestedAt)}`),
        h('span', { class: 'push row' }, r.status === 'accepted'
          ? [h('button', { class: 'small main', onclick: () => room(r) }, 'Open call'), h('button', { class: 'small', onclick: guard(async () => { await api(`/connect/${r.id}/end`, 'POST'); await refresh() }) }, 'Finish')]
          : h('button', { class: 'small main', onclick: guard(async () => { Object.assign(r, await api(`/connect/${r.id}/accept`, 'POST')); room(r); await refresh() }) }, 'Accept'))),
      h('p', { class: 'pre' }, r.reason))) : empty('Nobody is waiting.')))
    }
    await refresh()
    shell('connect', h('div', { class: 'row' }, h('h1', {}, 'Video requests'), state, h('span', { class: 'push' }, button)), h('p', { class: 'mute' }, 'Keep this page open while you take requests. Check who the patient is before you give advice, and record the call as a telehealth visit in the patient\'s chart.'), list)
    clearInterval(connectTimer)
    connectTimer = setInterval(() => refresh(true).catch(() => {}), 10_000)
  }

  // --- Patients ---
  async function patients(q = '') {
    const rows = await api('/patients?q=' + encodeURIComponent(q))
    const search = h('input', { type: 'search', value: q, 'aria-label': 'Search patients', placeholder: 'Name, MRN, birth date (YYYY-MM-DD) or ID number' })
    shell('patients', h('div', { class: 'row' }, h('h1', {}, 'Patients'), can('patient:write') && h('button', { class: 'main push', onclick: () => register() }, 'Register patient')), h('br'),
      card(null, h('form', { class: 'row', onsubmit: guard(async (e) => { e.preventDefault(); await patients(search.value) }) }, h('div', { style: null, class: 'push wide' }), search, h('button', { type: 'submit' }, 'Search')),
        rows.length ? table(['Name', 'MRN', 'Born', 'Sex', 'Phone', ''], rows.map((p) => cells([fullName(p), ' ', p.vip ? tag('VIP', 'bad') : p.restricted ? tag('Restricted', 'warn') : ''], p.mrn, p.birth_date, nice(p.sex), p.phone || '', h('button', { class: 'small', onclick: guard(() => { tab = 'overview'; return patient(p.id) }) }, 'Open')))) : empty(q ? 'No patient matches this search.' : 'No patients yet.')))
    if (q) root.querySelector('input[type=search]').focus()
  }
  const ID_LABEL = { emirates_id: 'Emirates ID', passport: 'Passport', egypt_national_id: 'Egyptian national ID', de_insurance_no: 'German insurance number' }
  const patientFields = (p = {}, ids = []) => [
    ['givenName', 'Given name', { required: true, value: p.given_name }], ['middleName', 'Middle or father\'s name', { value: p.middle_name }], ['familyName', 'Family name', { required: true, value: p.family_name }],
    ['birthDate', 'Birth date', { type: 'date', required: true, value: p.birth_date }], ['sex', 'Sex', { choices: ['female', 'male', 'other', 'unknown'], value: p.sex || 'unknown' }],
    ['nationality', 'Nationality (2 letters, e.g. DE)', { max: 2, value: p.nationality }], ['language', 'Preferred language', { choices: [['en', 'English'], ['de', 'Deutsch'], ['ar', 'العربية'], ['fr', 'Français']], value: p.language || 'en' }],
    ['phone', 'Mobile number', { type: 'tel', value: p.phone }], ['email', 'Email', { type: 'email', value: p.email }], ['address', 'Address', { wide: true, value: p.address }],
    ...Object.entries(ID_LABEL).map(([k, l]) => ['id_' + k, l, { value: ids.find((i) => i.type === k)?.value }]),
    ['emergencyName', 'Emergency contact', { value: p.emergency_name }], ['emergencyPhone', 'Emergency phone', { value: p.emergency_phone }],
  ]
  const patientBody = (d) => ({ ...d, identifiers: Object.keys(ID_LABEL).filter((k) => d['id_' + k]).map((type) => ({ type, value: d['id_' + type] })) })
  function register() {
    let confirmed = false
    shell('patients', h('h1', {}, 'Register patient'), h('br'), card(null, form(patientFields(), 'Register', async (d, el) => {
      try {
        const r = await api('/patients', 'POST', { ...patientBody(d), confirmNotDuplicate: confirmed })
        toast(`Registered with MRN ${r.mrn}`); tab = 'overview'; await patient(r.id)
      } catch (e) {
        el.querySelector('.dup')?.remove()
        const hits = e.similar || (e.patientId ? [{ id: e.patientId }] : [])
        if (hits.length) el.append(h('div', { class: 'box warn wide dup' }, h('strong', {}, 'Please check first: '), hits.map((p) => h('div', { class: 'row' }, p.mrn ? `${fullName(p)}, ${p.mrn}, born ${p.birth_date}` : 'Existing patient', h('button', { type: 'button', class: 'small', onclick: guard(() => patient(p.id)) }, 'Open'))),
          e.similar && h('button', { type: 'button', class: 'small', onclick: () => { confirmed = true; el.requestSubmit() } }, 'This is a different person, register anyway')))
        throw e
      }
    })))
  }

  // --- Chart ---
  async function patient(id) {
    let d
    try { d = await api('/patients/' + id) } catch (e) {
      if (e.error !== 'restricted') throw e
      return shell('patients', h('h1', {}, 'Restricted record'), h('br'), card(null, h('p', {}, e.message), e.canBreakGlass
        ? [h('div', { class: 'box warn' }, 'Emergency access lasts 4 hours. Your name and reason are recorded permanently.'), form([['reason', 'Reason for emergency access', { required: true, wide: true }]], 'Open with emergency access', async (x) => { await api(`/patients/${id}/break-glass`, 'POST', x); await patient(id) })]
        : h('p', { class: 'mute' }, 'Ask a member of the care team.')))
    }
    const p = d.patient, reload = () => patient(id)
    const post = (path, okText) => async (x) => { const r = await api(path, 'POST', x); toast(okText || 'Saved'); await reload(); return r }
    const visits = d.encounters.filter((e) => e.status === 'open'), visit = visits[0]
    const write = can('clinical:write') && d.clinical
    const visitField = ['encounterId', 'Visit', { choices: [...visits.map((e) => [e.id, `${nice(e.type)}, ${when(e.started_at)}`]), ['', 'No visit']], value: visit?.id || '' }]
    const withdraw = (path, x) => fold('Entered by mistake', () => form([['reason', 'Reason', { required: true }]], 'Withdraw entry', post(`/${path}/${x.id}/withdraw`, 'Entry withdrawn')))
    const age = Math.floor((Date.now() - new Date(p.birth_date)) / 31556952000)

    const tabs = { overview, ...(d.clinical ? { background, vitals, notes, medication, orders, implants } : {}), privacy, details }
    if (!tabs[tab]) tab = 'overview'
    const allergy = !d.clinical ? null : p.allergy_status === 'recorded' ? tag('Allergies: ' + d.allergies.map((a) => a.substance).join(', '), 'bad') : p.allergy_status === 'none_known' ? tag('No known allergies', 'good') : tag('Allergy status not recorded', 'warn')

    shell('patients',
      d.breakGlass && h('div', { class: 'box bad' }, 'Emergency access is active. Every view is recorded.'),
      h('div', { class: 'card row' }, h('div', {}, h('h1', {}, fullName(p)), h('span', { class: 'mute' }, `${p.mrn}, born ${p.birth_date} (${age}), ${nice(p.sex)}`)), allergy, p.vip ? tag('VIP', 'bad') : p.restricted ? tag('Restricted', 'warn') : null,
        d.clinical && h('a', { class: 'push', href: `/api/ehr/patients/${id}/fhir`, download: true }, 'Export (FHIR)')),
      h('div', { class: 'tabs', role: 'tablist' }, Object.keys(tabs).map((t) => h('button', { role: 'tab', 'aria-selected': String(t === tab), onclick: guard(() => { tab = t; return reload() }) }, nice(t)))),
      tabs[tab]())

    function overview() {
      const clinicians = staff.filter((s) => (s.active ?? 1) && ['physician', 'nurse'].includes(s.role))
      return h('div', { class: 'two' },
        h('div', {},
          card('Visits', d.encounters.length ? d.encounters.map((e) => h('div', { class: 'item row' }, h('div', {}, h('strong', {}, nice(e.type)), e.reason ? ', ' + e.reason : '', h('div', { class: 'mute' }, `${e.clinician}, ${when(e.started_at)}`)), h('span', { class: 'push' }, tag(nice(e.status), e.status === 'open' ? 'good' : '')),
            e.status === 'open' && write && h('button', { class: 'small', onclick: guard(() => post(`/encounters/${e.id}/finish`, 'Visit finished')()) }, 'Finish'))) : empty('No visits yet.'),
          can('patient:write') && fold('Start a visit', () => form([
            ['type', 'Type', { choices: ['outpatient', 'telehealth', 'inpatient', 'procedure', 'follow_up'] }], ['clinicianId', 'Clinician', { choices: clinicians.map((s) => [s.id, s.name]), value: me.id }],
            ['reason', 'Reason', { required: true, wide: true }], ['consentConfirmed', 'Telehealth only: identity checked and consent given for this visit', { type: 'checkbox', wide: true }],
          ], 'Start visit', post(`/patients/${id}/encounters`, 'Visit started')))),
        ),
        d.clinical && h('div', {},
          card('Allergies', d.allergies.map((a) => h('div', { class: 'item row' }, h('strong', {}, a.substance), a.reaction || '', h('span', { class: 'push' }, tag(nice(a.severity), a.severity === 'severe' ? 'bad' : 'warn')), write && withdraw('allergies', a))),
            !d.allergies.length && (p.allergy_status === 'none_known' ? empty('No known allergies.') : write ? h('button', { onclick: guard(() => post(`/patients/${id}/allergies`)({ noneKnown: true })) }, 'Confirm: no known allergies') : empty('Not recorded.')),
            write && fold('Add allergy', () => form([['substance', 'Substance', { required: true }], ['reaction', 'Reaction'], ['severity', 'Severity', { choices: ['unknown', 'mild', 'moderate', 'severe'] }]], 'Add', post(`/patients/${id}/allergies`)))),
          card('Diagnoses', d.problems.length ? d.problems.map((x) => h('div', { class: 'item' }, h('strong', {}, x.icd10), ' ', x.description, h('div', { class: 'mute' }, `${x.onset_date ? 'Since ' + x.onset_date : when(x.recorded_at)}${x.status === 'resolved' ? ', resolved' : ''}`), write && h('div', { class: 'row' }, x.status === 'active' && h('button', { class: 'small', onclick: guard(() => post(`/problems/${x.id}/resolve`, 'Marked as resolved')()) }, 'Mark as resolved'), withdraw('problems', x)))) : empty('No diagnoses.'),
            write && fold('Add diagnosis', () => form([['icd10', 'ICD-10 code', { required: true }], ['description', 'Description', { required: true }], ['onsetDate', 'Since', { type: 'date' }], visitField], 'Add', post(`/patients/${id}/problems`))))))
    }

    function background() {
      const list = (rows, path, line, none) => (rows.length ? rows.map((x) => h('div', { class: 'item' }, line(x), write && withdraw(path, x))) : empty(none))
      const today = new Date().toISOString().slice(0, 10)
      return h('div', { class: 'two' },
        h('div', {},
          card('Family and social history', list(d.history, 'history', (x) => [h('strong', {}, `${nice(x.kind)}: ${x.topic}`), ' ', x.detail, x.icd10 ? ` (${x.icd10})` : ''], 'Nothing recorded.'),
            write && fold('Add history', () => form([['kind', 'Type', { choices: ['family', 'social'] }], ['topic', 'Relative, or topic such as tobacco', { required: true }], ['detail', 'Details', { required: true, wide: true }], ['icd10', 'ICD-10 code (optional)']], 'Add', post(`/patients/${id}/history`)))),
          card('Procedures', list(d.procedures, 'procedures', (x) => [h('strong', {}, x.description), x.code ? ` ${x.code_system.toUpperCase()} ${x.code}` : '', h('div', { class: 'mute' }, [x.performed_on, x.performer].filter(Boolean).join(', '))], 'No procedures recorded.'),
            write && fold('Add procedure', () => form([['description', 'Procedure', { required: true, wide: true }], ['performedOn', 'Date', { type: 'date', required: true, value: today }], ['performer', 'Performed by'], ['codeSystem', 'Code system', { choices: [['none', 'No code'], ['cpt', 'CPT'], ['cdt', 'CDT (dental)'], ['ops', 'OPS (Germany)']] }], ['code', 'Code'], visitField], 'Add', post(`/patients/${id}/procedures`))))),
        card('Vaccinations', list(d.immunizations, 'immunizations', (x) => [h('div', { class: 'row' }, h('strong', {}, x.vaccine), x.status === 'refused' && tag('Refused', 'warn')), h('div', { class: 'mute' }, [x.occurred_on, x.given_here ? 'given here' : 'reported', x.lot && `lot ${x.lot}`, x.manufacturer].filter(Boolean).join(', '))], 'No vaccinations recorded.'),
          write && fold('Add vaccination', () => form([['vaccine', 'Vaccine', { required: true }], ['cvx', 'CVX code'], ['status', 'Status', { choices: ['given', 'refused'] }], ['occurredOn', 'Date', { type: 'date', required: true, value: today }], ['lot', 'Lot / batch'], ['manufacturer', 'Manufacturer'], ['bodySite', 'Body site'], visitField, ['givenHere', 'Given here (needs the lot number)', { type: 'checkbox', wide: true }]], 'Add', post(`/patients/${id}/immunizations`)))))
    }

    function vitals() {
      const sets = new Map()
      for (const o of d.observations.filter((x) => x.category === 'vital')) (sets.get(o.set_id) || sets.set(o.set_id, []).get(o.set_id)).push(o)
      return h('div', {},
        write && card('Record vitals', form([
          ['systolic', 'Systolic (mmHg)', { mode: 'numeric' }], ['diastolic', 'Diastolic (mmHg)', { mode: 'numeric' }], ['heartRate', 'Heart rate (/min)', { mode: 'numeric' }], ['respiratoryRate', 'Respiratory rate (/min)', { mode: 'numeric' }],
          ['spo2', 'SpO2 (%)', { mode: 'numeric' }], ['oxygen', 'Supplemental oxygen', { choices: [['', 'Not recorded'], ['no', 'No, room air'], ['yes', 'Yes']] }], ['temperature', 'Temperature (°C)', { mode: 'decimal' }],
          ['consciousness', 'Consciousness', { choices: [['', 'Not recorded'], 'alert', ['confused', 'New confusion'], ['voice', 'Responds to voice'], ['pain', 'Responds to pain'], 'unresponsive'] }],
          ['weight', 'Weight (kg)', { mode: 'decimal' }], ['height', 'Height (cm)', { mode: 'decimal' }], ['pain', 'Pain (0-10)', { mode: 'numeric' }], visitField, ['pregnant', 'Patient is pregnant (no NEWS2 score)', { type: 'checkbox', wide: true }],
        ], 'Save vitals', async (x) => {
          const { oxygen, ...rest } = x
          const r = await api(`/patients/${id}/vitals`, 'POST', { ...rest, ...(oxygen ? { onOxygen: oxygen === 'yes' } : {}) })
          toast(r.news2 ? `Saved. NEWS2 ${r.news2.score} (${r.news2.risk} risk)` : 'Saved. NEWS2 not scored.'); await reload()
        }), h('p', { class: 'mute' }, 'NEWS2 needs respiratory rate, SpO2, oxygen, systolic, heart rate, temperature and consciousness, age 16 or over. It uses the standard oxygen scale: do not rely on it for patients with an 88-92 % target.')),
        card('History', sets.size ? [...sets.values()].map((s) => h('div', { class: 'item' }, h('div', { class: 'mute' }, when(s[0].recorded_at)), h('div', { class: 'row' }, s.map((o) => tag(`${o.label} ${o.value}${o.unit ? ' ' + o.unit.replace('mm[Hg]', 'mmHg').replace('Cel', '°C').replace('{score}', '') : ''}${o.flag ? ` (${o.flag})` : ''}`, o.flag === 'critical' ? 'bad' : o.flag ? 'warn' : ''))))) : empty('No vitals yet.')))
    }

    function notes() {
      const templates = {
        consultation: 'Presenting complaint:\n\nHistory:\n\nExamination:\n\nAssessment:\n\nPlan:\n', progress: 'Subjective:\n\nObjective:\n\nAssessment:\n\nPlan:\n',
        operative: 'Indication:\n\nProcedure:\n\nTeam:\n\nAnaesthesia:\n\nFindings:\n\nTechnique:\n\nImplants / batches (record under Implants):\n\nBlood loss / complications:\n\nPost-operative orders:\n',
        nursing: 'Situation:\n\nObservation:\n\nCare given:\n\nHandover:\n', discharge: 'Diagnosis:\n\nProcedure and course:\n\nMedication at discharge:\n\nWound and activity advice:\n\nWarning signs and who to call:\n\nFlight and travel advice:\n\nFollow-up:\n', psychotherapy: '',
      }
      const body = (n) => (n.body === null ? h('p', { class: 'mute' }, n.type === 'psychotherapy' ? 'Private to the author.' : 'Unsigned draft of a colleague.') : h('p', { class: 'pre' }, n.body))
      const newNote = () => {
        const f = form([['type', 'Type', { choices: Object.keys(templates) }], visitField, ['body', 'Text', { type: 'area', wide: true, value: templates.consultation }]], 'Save draft', post(`/patients/${id}/notes`, 'Draft saved'))
        f.inputs.type.addEventListener('change', () => { const t = f.inputs.body; if (!t.value.trim() || Object.values(templates).includes(t.value)) t.value = templates[f.inputs.type.value] })
        return f
      }
      return card('Notes', write && fold('New note', newNote), d.notes.filter((n) => !n.parent_id).map((n) => h('div', { class: 'item' },
        h('div', { class: 'row' }, h('h3', {}, nice(n.type)), tag(nice(n.status), n.status === 'signed' ? 'good' : 'warn'), h('span', { class: 'mute push' }, `${n.author}, ${when(n.signed_at || n.updated_at)}`)),
        n.status === 'draft' && n.author_id === me.id
          ? (() => {
              let version = n.version
              const saveIt = async (x) => { version = (await api('/notes/' + n.id, 'PUT', { ...x, version })).version }
              const f = form([['body', 'Text', { type: 'area', wide: true, value: n.body }]], 'Save draft', async (x) => { await saveIt(x); toast('Draft saved') })
              f.append(h('button', { type: 'button', onclick: guard(async () => { await saveIt({ body: f.inputs.body.value }); if (confirm('Sign this note? Signed notes cannot be changed.')) await post(`/notes/${n.id}/sign`, 'Signed')({ version }) }) }, 'Save and sign'))
              return f
            })()
          : body(n),
        d.notes.filter((x) => x.parent_id === n.id).reverse().map((x) => h('div', { class: 'box warn' }, h('div', { class: 'mute' }, `Addendum, ${x.author}, ${when(x.signed_at)}`), body(x))),
        n.status === 'signed' && n.body !== null && write && fold('Add addendum', () => form([['body', 'Addendum (signed when saved)', { type: 'area', wide: true }]], 'Sign addendum', post(`/notes/${n.id}/addendum`, 'Addendum signed'))))), !d.notes.length && empty('No notes yet.'))
    }

    function medication() {
      const show = (alerts) => h('div', { class: 'box alerts wide ' + (alerts.some((a) => a.level !== 'info') ? 'bad' : 'warn') }, h('strong', {}, 'Safety check'), h('ul', {}, alerts.map((a) => h('li', {}, a.message))))
      return h('div', {},
        can('prescribe') && (visit ? card('Prescribe', h('p', { class: 'mute' }, 'The interaction database covers 21 medicines. Anything else is reported as not checked.'), form([
          visitField, ['drugName', 'Medicine', { required: true }], ['dose', 'Dose', { required: true }], ['route', 'Route', { choices: ['oral', 'subcutaneous', 'intramuscular', 'intravenous', 'topical', 'inhaled', 'rectal', 'ophthalmic', 'other'] }], ['frequency', 'Frequency', { required: true }],
          ['durationDays', 'Days', { mode: 'numeric' }], ['drugCode', 'National drug code (optional)'], ['instructions', 'Instructions', { wide: true }], ['controlled', 'Controlled medicine', { type: 'checkbox', wide: true }], ['overrideReason', 'Reason for overriding a safety alert', { wide: true }],
        ], 'Check and prescribe', async (x, el) => {
          el.querySelector('.alerts')?.remove()
          try { const r = await api(`/patients/${id}/prescriptions`, 'POST', x); toast(r.alerts.length ? 'Prescribed. ' + r.alerts[r.alerts.length - 1].message : 'Prescribed. No alerts.'); await reload() }
          catch (e) { if (e.alerts) el.prepend(show(e.alerts)); throw e }
        })) : card('Prescribe', empty('Start a visit first. Prescriptions belong to a visit.'))),
        card('Medication', d.prescriptions.length ? d.prescriptions.map((m) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, m.drug_name), `${m.dose}, ${m.route}, ${m.frequency}${m.duration_days ? `, ${m.duration_days} days` : ''}`, h('span', { class: 'push' }, m.controlled ? tag('Controlled', 'warn') : '', ' ', tag(nice(m.status), m.status === 'active' ? 'good' : ''))),
          h('div', { class: 'mute' }, `${m.prescriber}, ${when(m.prescribed_at)}`, m.instructions ? `. ${m.instructions}` : '', m.stop_reason ? `. Stopped: ${m.stop_reason}` : ''),
          m.alerts.length ? h('div', { class: 'mute' }, 'At prescribing: ', m.alerts.map((a) => a.message).join(' '), m.override_reason ? ` Reason given: ${m.override_reason}` : '') : null,
          m.status === 'active' && can('prescribe') && fold('Stop', () => form([['reason', 'Reason', { required: true }]], 'Stop medicine', post(`/prescriptions/${m.id}/stop`, 'Stopped'))))) : empty('No medication.')))
    }

    function orders() {
      const values = (o) => d.observations.filter((x) => x.order_id === o.id)
      const resultForm = (o) => {
        const lines = h('div', { class: 'wide' })
        const line = () => { const r = h('div', { class: 'grid item' }, [['label', 'Test'], ['value', 'Value'], ['unit', 'Unit'], ['refRange', 'Reference'], ['loinc', 'LOINC']].map(([k, l]) => h('label', {}, h('span', {}, l), h('input', { 'data-k': k }))), h('label', {}, h('span', {}, 'Flag'), h('select', { 'data-k': 'flag' }, [['', 'Normal'], 'low', 'high', 'abnormal', 'critical'].map((c) => (Array.isArray(c) ? h('option', { value: c[0] }, c[1]) : h('option', { value: c }, nice(c))))))); lines.append(r) }
        if (o.category === 'lab') line()
        const f = form([['report', o.category === 'lab' ? 'Comment' : 'Report', { type: 'area', wide: true }], ['critical', 'Critical finding', { type: 'checkbox', wide: true }]], 'Save result', async (x) => {
          const v = [...lines.children].map((r) => Object.fromEntries([...r.querySelectorAll('[data-k]')].map((i) => [i.dataset.k, i.value]))).filter((r) => r.label || r.value)
          await post(`/orders/${o.id}/result`, 'Result saved')({ ...x, values: v })
        })
        f.prepend(lines, h('button', { type: 'button', class: 'small', onclick: line }, 'Add value'))
        return f
      }
      return h('div', {},
        can('order') && card('New order', form([['category', 'Type', { choices: ['lab', 'imaging', 'procedure', 'referral'] }], ['description', 'Order', { required: true }], ['code', 'Code (CPT / LOINC)'], ['priority', 'Priority', { choices: ['routine', 'urgent', ['stat', 'Immediately']] }], ['indication', 'Clinical question'], visitField], 'Order', post(`/patients/${id}/orders`, 'Ordered'))),
        card('Orders and results', d.orders.length ? d.orders.map((o) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, o.description), tag(nice(o.category)), o.priority !== 'routine' && tag(nice(o.priority), 'warn'), o.has_critical ? tag('Critical', 'bad') : null, h('span', { class: 'push' }, tag(o.status === 'resulted' ? 'Waiting for review' : nice(o.status), o.status === 'reviewed' ? 'good' : o.status === 'resulted' ? 'warn' : ''))),
          h('div', { class: 'mute' }, `${o.ordered_by_name}, ${when(o.ordered_at)}`, o.indication ? `. ${o.indication}` : ''),
          values(o).length ? table(['Test', 'Value', 'Reference', ''], values(o).map((v) => cells(v.label, `${v.value} ${v.unit || ''}`, v.ref_range || '', v.flag ? tag(nice(v.flag), v.flag === 'critical' ? 'bad' : 'warn') : ''))) : null,
          o.report ? h('p', { class: 'pre' }, o.report) : null,
          o.status === 'ordered' && write && fold('Enter result', () => resultForm(o)), o.status === 'resulted' && can('order') && h('button', { class: 'main small', onclick: guard(() => post(`/orders/${o.id}/review`, 'Marked as reviewed')()) }, 'Mark as reviewed'))) : empty('No orders yet.')))
    }

    function implants() {
      return card('Implants, injectables and batches', d.devices.length ? table(['Product', 'Manufacturer', 'Lot', 'Serial', 'Site', 'Used on'], d.devices.map((x) => cells([x.name, ' ', tag(nice(x.kind))], x.manufacturer, x.lot, x.serial || '', x.body_site || '', x.used_on))) : empty('Nothing recorded.'),
        write && fold('Add product', () => form([['kind', 'Type', { choices: ['implant', 'injectable', 'stapler', 'mesh', 'other'] }], ['name', 'Product', { required: true }], ['manufacturer', 'Manufacturer', { required: true }], ['lot', 'Lot / batch', { required: true }], ['serial', 'Serial number'], ['udi', 'UDI'], ['bodySite', 'Body site'], ['usedOn', 'Used on', { type: 'date', required: true, value: new Date().toISOString().slice(0, 10) }], visitField], 'Add', post(`/patients/${id}/devices`))))
    }

    function privacy() {
      return h('div', { class: 'two' },
        card('Consents', d.consents.length ? d.consents.map((x) => h('div', { class: 'item' }, h('strong', {}, nice(x.type)), ' ', tag(nice(x.status), x.status === 'granted' ? 'good' : 'bad'), h('div', { class: 'mute' }, `${nice(x.method)}, ${x.recorded_by_name}, ${when(x.recorded_at)}`, x.detail ? `. ${x.detail}` : ''))) : empty('No consents recorded.'),
          can('patient:write') && fold('Record consent', () => form([['type', 'For', { choices: ['treatment', 'procedure', 'telehealth', 'photography', 'recording', 'cross_border_sharing', 'marketing'] }], ['status', 'Decision', { choices: ['granted', 'withdrawn'] }], ['method', 'How', { choices: ['written', 'electronic', 'verbal'] }], ['detail', 'Details', { wide: true }]], 'Record', post(`/patients/${id}/consents`)))),
        write && card('Access', form([['restricted', 'Restrict this record to the care team', { type: 'checkbox', wide: true, checked: !!p.restricted }], ['vip', 'VIP: always restricted, and nothing goes to the health information exchange', { type: 'checkbox', wide: true, checked: !!p.vip }], ['hieOptOut', 'Patient opts out of health information exchange', { type: 'checkbox', wide: true, checked: !!p.hie_opt_out }]], 'Save', post(`/patients/${id}/privacy`)),
          fold('Add a colleague to the care team', () => form([['staffId', 'Colleague', { choices: staff.filter((s) => ['physician', 'nurse'].includes(s.role)).map((s) => [s.id, s.name]) }]], 'Add', post(`/patients/${id}/care-team`))))) 
    }

    function details() {
      const insurance = card('Insurance', d.coverages.length ? d.coverages.map((x) => h('div', { class: 'item' }, h('strong', {}, x.payer), ' ', x.plan || '', h('div', { class: 'mute' }, [x.member_no && `Member ${x.member_no}`, x.valid_from && `from ${x.valid_from}`, x.valid_to && `until ${x.valid_to}`].filter(Boolean).join(', ')), can('patient:write') && withdraw('coverages', x))) : empty('No insurance recorded.'),
        can('patient:write') && fold('Add insurance', () => form([['payer', 'Insurer', { required: true }], ['payerCode', 'Insurer code'], ['memberNo', 'Member number'], ['plan', 'Plan'], ['validFrom', 'Valid from', { type: 'date' }], ['validTo', 'Valid until', { type: 'date' }]], 'Add', post(`/patients/${id}/coverages`))))
      return h('div', {}, card('Personal details', can('patient:write')
        ? form(patientFields(p, d.identifiers), 'Save', async (x) => { await api('/patients/' + id, 'PUT', patientBody(x)); toast('Saved'); await reload() })
        : table(['', ''], [cells('Phone', p.phone || ''), cells('Email', p.email || ''), cells('Address', p.address || '')])), insurance)
    }
  }

  // --- Other pages ---
  function recall() {
    const out = h('div', {})
    shell('recall', h('h1', {}, 'Batch recall'), h('p', { class: 'mute' }, 'Find every patient who received a product from one lot.'), card(null, form([['lot', 'Lot / batch number', { required: true }]], 'Search', async (d) => {
      const rows = await api('/devices/recall?lot=' + encodeURIComponent(d.lot))
      out.replaceChildren(card(`${rows.length} found`, rows.length ? table(['Patient', 'MRN', 'Product', 'Used on', 'Contact', 'Language'], rows.map((r) => cells(fullName(r), r.mrn, `${r.manufacturer} ${r.name}`, r.used_on, [r.phone, r.email].filter(Boolean).join(', '), r.language))) : empty('Nobody received this lot here.')))
    })), out)
  }
  async function exchange() {
    const rows = await api('/hie/messages')
    const s = { ready: ['Complete', 'good'], incomplete: ['Data missing', 'warn'], held_opt_out: ['Patient opted out', ''] }
    shell('exchange', h('h1', {}, 'Health information exchange'), h('div', { class: 'box warn' }, 'Preparation only: messages are drafted and checked here, but nothing is sent to NABIDH yet.'),
      card(null, rows.length ? table(['When', 'MRN', 'Message', 'State', 'Missing'], rows.map((r) => cells(when(r.created_at), r.mrn, r.message_type, tag(...s[r.status]), r.issues.join(', ')))) : empty('No messages yet.')))
  }
  async function staffPage() {
    staff = await api('/staff')
    shell('staff', h('h1', {}, 'Staff'), h('br'), card(null, table(['Name', 'Role', 'Email', 'Licence', 'Two-step login', ''], staff.map((s) => cells(s.name, nice(s.role), s.email, s.license_no || '', s.mfa_on ? tag('On', 'good') : tag('Not set up', 'warn'), s.id === me.id ? 'You' : h('div', { class: 'row' }, s.mfa_on && h('button', { class: 'small', onclick: guard(async () => { if (!confirm(`Reset two-step login for ${s.name}? Make sure it is really them who asked.`)) return; await api(`/staff/${s.id}/reset-mfa`, 'POST'); toast('Reset. They set it up again at the next sign-in.'); await staffPage() }) }, 'Reset two-step login'), h('button', { class: 'small', onclick: guard(async () => { await api(`/staff/${s.id}/active`, 'POST', { active: !s.active }); await staffPage() }) }, s.active ? 'Deactivate' : 'Activate')))))),
      card('Add staff member', form([['name', 'Name', { required: true }], ['email', 'Email', { type: 'email', required: true }], ['role', 'Role', { choices: ['physician', 'nurse', 'reception', 'auditor', 'admin'] }], ['licenseNo', 'Licence number'], ['password', 'First password (12+ characters)', { type: 'password', required: true, auto: 'new-password' }]], 'Add', async (d) => { await api('/staff', 'POST', d); toast('Added'); await staffPage() })))
  }
  async function audit(f = {}) {
    const [rows, urgent] = await Promise.all([api('/audit?' + new URLSearchParams(Object.entries(f).filter(([, v]) => v))), api('/audit/emergencies')])
    me.emergenciesToReview = can('audit:review') ? urgent.filter((r) => !r.reviewed_at).length : 0
    const state = h('span', {}, '')
    shell('audit', h('div', { class: 'row' }, h('h1', {}, 'Access log'), state, h('button', { class: 'push', onclick: guard(async () => { const v = await api('/audit/verify'); state.replaceChildren(v.intact ? tag(`Intact, ${v.entries} entries`, 'good') : tag(`Changed at entry ${v.brokenAt}`, 'bad'), h('div', { class: 'mute' }, v.copies === null ? 'No second copy is set up. Write this fingerprint down somewhere else: ' : `Compared with ${v.copies} copies in the second store. Fingerprint: `, h('code', {}, v.head))) }) }, 'Check integrity')), h('br'),
      card('Emergency access', urgent.length ? urgent.map((r) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, r.staff), `opened ${r.mrn}`, h('span', { class: 'push' }, r.reviewed_at ? tag(nice(r.review_outcome), r.review_outcome === 'justified' ? 'good' : 'bad') : tag('To review', 'warn'))),
        h('p', {}, r.reason), h('div', { class: 'mute' }, `${when(r.created_at)}, ${r.actions} recorded actions${r.reviewed_at ? `. Reviewed by ${r.reviewer}: ${r.review_note}` : ''}`),
        !r.reviewed_at && can('audit:review') && fold('Review', () => form([['outcome', 'Result', { choices: ['justified', 'not_justified'] }], ['note', 'Note', { required: true, wide: true }]], 'Save review', async (x) => { await api(`/audit/emergencies/${r.id}/review`, 'POST', x); toast('Reviewed'); await audit(f) })))) : empty('Emergency access has not been used.')),
      card('All activity', form([['mrn', 'Record (MRN)', { value: f.mrn }], ['staffId', 'Staff member', { choices: [['', 'Everyone'], ...staff.map((s) => [s.id, s.name])], value: f.staffId || '' }], ['only', 'Show', { choices: [['', 'Everything'], ['emergency', 'Emergency access'], ['sensitive', 'Restricted records'], ['outside_care', 'Charts opened outside the care team'], ['denied', 'Refused access and failed logins']], value: f.only || '' }]], 'Filter', async (d) => audit({ ...d, mrn: d.mrn.trim() })),
        table(['When', 'Who', 'Action', 'Patient', 'Detail'], rows.map((r) => cells(when(r.at), [r.staff || '', h('div', { class: 'mute' }, nice(r.staff_role))], [`${nice(r.action)}: ${nice(r.resource)} `, r.break_glass ? tag('Emergency', 'bad') : ''], r.mrn || '', r.detail || '')))))
  }

  start().catch((e) => { me = null; login(e.error === 'signed_out' ? '' : e.message) })
})()
