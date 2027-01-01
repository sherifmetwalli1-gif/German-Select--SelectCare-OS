(() => {
  'use strict'
  const { L, E, h, toast, languages, day, copy } = UI
  UI.begin(TEXTS)
  const root = document.getElementById('app'), which = document.body.dataset.page, query = new URLSearchParams(location.search)
  async function api(path, method = 'GET', body, headers = {}) {
    const r = await fetch('/api' + path, { method, headers: { ...headers, ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }) }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) })
    const j = await r.json().catch(() => ({ message: 'The server did not answer properly.' }))
    if (r.ok) return j.data
    throw Object.assign(new Error(j.message || 'Something went wrong.'), j)
  }
  /** fields: [name, label, type, autocomplete, options]. Options: value, required, hint, choices, max */
  function form(fields, label, onSubmit) {
    const err = h('p', { class: 'err wide', role: 'alert' }), btn = h('button', { class: 'main', type: 'submit' }, label)
    return h('form', { class: 'grid', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ''; btn.disabled = true
      const d = Object.fromEntries(new FormData(e.target))
      for (const [n, , type] of fields) if (type === 'checkbox') d[n] = n in d
      try { await onSubmit(d) } catch (x) { err.textContent = E(x.message) } finally { btn.disabled = false }
    } }, fields.map(([name, text, type, auto, o = {}]) => {
      const a = { name, autocomplete: auto || 'off', value: o.value, maxlength: o.max, 'aria-required': o.required && 'true' }
      const input = o.choices ? h('select', { name }, o.choices.map(([v, t]) => h('option', { value: v, selected: v === o.value }, t))) : type === 'area' ? h('textarea', a) : h('input', { ...a, value: type === 'checkbox' ? 'yes' : o.value, type })
      return h('label', { class: 'wide' + (type === 'checkbox' ? ' check' : '') }, h('span', {}, text + (o.required ? ' *' : '')), input, o.hint && h('small', { class: 'mute' }, o.hint))
    }), err, h('div', { class: 'wide' }, btn))
  }
  const card = (title, ...kids) => h('section', { class: 'card' }, title && h('h2', {}, title), kids)
  const page = (...kids) => {
    root.replaceChildren(UI.siteHeader(which, () => run()), h('main', {}, kids))
    document.title = { booking: L('Book an appointment'), video: L('Video consultation'), account: L('My account') }[which] + ' | German Select'
  }
  const note = (title, message, ...more) => page(card(title, h('p', {}, message), more))
  const inEmergency = () => h('p', { class: 'box bad' }, L('In an emergency do not wait here. Call 112 (Germany and Europe), 123 (Egypt) or 998 (UAE).'))
  const typeName = (t) => (UI.lang() === 'de' ? t.name_de : t.name_en)
  const visitName = (b) => (UI.lang() === 'de' ? b.visitName : b.consultationType === 'onsite' ? L('Visit at the clinic') : L('Video consultation'))

  // Only paths on this site, so a link cannot send people elsewhere after signing in.
  const next = query.get('next')
  const goOn = () => (/^\/[a-z][a-z-]*$/.test(next || '') ? location.assign(next) : account())

  // --- One booking ---
  const STATUS = { requested: ['Waiting for confirmation', 'warn'], confirmed: ['Confirmed', 'good'], arrived: ['You are checked in', 'good'], done: ['Finished', ''], no_show: ['Missed', 'bad'], cancelled: ['Cancelled', ''] }
  /** A calendar file with a reminder one day before. Floating time: the clinic's local time. */
  function calendarFile(b) {
    const t = (x) => b.date.replace(/-/g, '') + 'T' + x.replace(':', '') + '00', esc = (s) => String(s).replace(/([\\;,])/g, '\\$1')
    const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SelectCare OS//DE', 'BEGIN:VEVENT', `UID:${b.id}@selectcare`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${t(b.time)}`, `DTEND:${t(b.end)}`,
      // The calendar may be shared with others, so it does not say why.
      `SUMMARY:${esc(L('Appointment') + ', ' + b.doctorName)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:German Select', 'TRIGGER:-P1D', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/calendar' })), download: 'termin.ics' }); document.body.append(a); a.click(); a.remove()
  }
  function booking(b, headers, code, reload) {
    const [label, cls] = STATUS[b.status], open = ['requested', 'confirmed'].includes(b.status), more = h('div', {})
    const act = (path, body, done) => async () => { try { await api(`/bookings/${b.id}/${path}`, 'POST', body, headers); toast(done); await reload() } catch (e) { toast(E(e.message)) } }
    const move = async () => {
      if (more.firstChild) return more.replaceChildren()
      more.replaceChildren(h('p', { class: 'mute' }, L('The clinic confirms the new time again.')), await timePicker(b.doctorId, b.visitTypeId, (t) => { if (confirm(L`Move to ${day(t.date)}, ${t.time}?`)) act('reschedule', { newDate: t.date, newTime: t.time }, L('Moved'))() }))
    }
    return h('div', { class: 'item' }, h('div', { class: 'row' }, h('div', {}, h('strong', {}, b.doctorName), h('div', {}, `${day(b.date)}, ${b.time}–${b.end}`),
      h('div', { class: 'mute' }, [visitName(b), b.consultationType === 'onsite' && b.location, b.price !== null && b.price + ' €'].filter(Boolean).join(', '))), h('span', { class: 'push' }, h('span', { class: 'tag ' + cls }, L(label)))),
    h('div', { class: 'row actions' },
      b.consultationType === 'telemedicine' && ['confirmed', 'arrived'].includes(b.status) && h('a', { class: 'button main', href: `/video${code ? `#booking=${b.id}.${code}` : `?booking=${b.id}`}` }, L('To the video waiting room')),
      ['requested', 'confirmed', 'arrived'].includes(b.status) && h('button', { class: 'small', onclick: () => more.replaceChildren(...(more.firstChild ? [] : [questionnaire(b, headers, reload)])) }, b.questionnaireAt ? L('Questionnaire: answered, change') : L('Fill in the questionnaire')),
      open && h('button', { class: 'small', onclick: () => calendarFile(b) }, L('Add to calendar')),
      open && (b.mail || b.reminder) && h('button', { class: 'small', 'aria-pressed': String(b.reminder), onclick: act('reminder', { on: !b.reminder }, b.reminder ? L('Reminders are off') : L('Reminders are on')) }, b.reminder ? L('Email reminder: on') : L('Email reminder: off')),
      open && !b.tooLate && b.visitTypeId && h('button', { class: 'small', onclick: () => move().catch((e) => toast(E(e.message))) }, L('Move')),
      open && !b.tooLate && h('button', { class: 'small', onclick: () => confirm(L('Cancel this booking?')) && act('cancel', {}, L('Booking cancelled'))() }, L('Cancel booking')), open && b.tooLate && h('span', { class: 'mute' }, L('Less than 24 hours are left. Please call us.'))), more)
  }
  function questionnaire(b, headers, reload) {
    const area = (n, t) => [n, t, 'area', 'off', { max: 2000 }], pick = (n, t, c) => [n, t, 'text', 'off', { choices: [['', L('No answer')], ...c] }], yes = [['Ja', L('Yes')], ['Nein', L('No')], ['Weiß nicht', L('I do not know')]]
    return h('div', { class: 'box plain' }, h('p', {}, L('Your answers help the doctor prepare. Only clinical staff can read them. All questions are optional.')), form([
      area('reason', L('What brings you to us, and since when?')), area('conditions', L('Known illnesses')), area('medication', L('Medicines you take, with dose')), area('allergies', L('Allergies and intolerances')), area('operations', L('Earlier operations')),
      pick('anticoagulants', L('Do you take blood thinners?'), yes), pick('smoking', L('Do you smoke?'), yes), pick('pregnancy', L('Could you be pregnant?'), yes), area('other', L('Anything else we should know?')),
      ['consent', L('I agree that the clinic stores these answers and uses them for my treatment. I can withdraw this at any time.'), 'checkbox'],
    ], L('Send answers'), async (d) => { await api(`/bookings/${b.id}/questionnaire`, 'POST', d, headers); toast(L('Thank you, saved.')); await reload() }))
  }

  /** Free times, two weeks at a time. */
  async function timePicker(doctor, type, onPick) {
    const box = h('div', { class: 'times' })
    const load = async (from) => {
      const d = await api(`/bookings/times?doctor=${encodeURIComponent(doctor)}&type=${encodeURIComponent(type)}${from ? '&from=' + from : ''}`)
      const start = from || d.first, shift = (n) => new Date(Date.parse(start + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10), days = [...new Set(d.times.map((t) => t.date))]
      const go = (label, to, ok) => h('button', { type: 'button', class: 'small', disabled: !ok, onclick: () => load(to).catch((e) => toast(E(e.message))) }, label)
      box.replaceChildren(h('div', { class: 'row' }, go('← ' + L('Earlier'), shift(-14), start > d.first), go(L('Later') + ' →', shift(14), shift(14) <= d.last), h('span', { class: 'mute' }, L('Times are local to the clinic.'))),
        ...(days.length ? days.map((x) => h('div', { class: 'day' }, h('h3', {}, day(x)), h('div', { class: 'row' }, d.times.filter((t) => t.date === x).map((t) => h('button', { type: 'button', class: 'small slot', onclick: () => onPick(t) }, t.time))))) : [h('p', { class: 'mute' }, L('No free times in these two weeks.'))]))
    }
    await load()
    return box
  }

  // --- Booking page ---
  const chosen = { doctor: query.get('doctor'), type: null, mode: query.get('type') === 'video' ? 'telemedicine' : null }
  /** What the patient chose to bring along from MediSense. It stays visible in the form and can be changed there. */
  let summary
  try { summary = sessionStorage.getItem('medisense')?.slice(0, 2000); sessionStorage.removeItem('medisense') } catch { /* private mode */ }
  async function book() {
    let o
    try { o = await api('/bookings/options') } catch (e) { return note(L('Book an appointment'), E(e.message)) }
    if (!o.doctors.length || !o.types.length) return note(L('Book an appointment'), L('Online booking is not open yet. Please call the clinic.'))
    if (!o.doctors.some((d) => d.id === chosen.doctor)) chosen.doctor = null
    const me = await api('/account/me').catch(() => null)
    const radio = (name, value, checked, onPick, ...text) => h('label', { class: 'pick' }, h('input', { type: 'radio', name, value, checked, onchange: onPick }), h('span', {}, text))
    const later = h('div', {})
    const step3 = async () => {
      if (!chosen.type || !chosen.doctor) return later.replaceChildren()
      const { doctor, type } = chosen, picker = await timePicker(doctor, type, (t) => confirmStep(t))
      if (doctor !== chosen.doctor || type !== chosen.type) return
      later.replaceChildren(card('3. ' + L('Choose a time'), picker, h('details', {}, h('summary', {}, L('Nothing suitable? Join the waiting list')), h('p', { class: 'mute' }, L('The clinic calls you when an earlier time becomes free.')),
        form(person(me, true), L('Join the waiting list'), async (d) => { await api('/bookings/waitlist', 'POST', { ...d, language: UI.lang(), doctorId: chosen.doctor, visitTypeId: chosen.type }); note(L('You are on the waiting list'), L('The clinic calls you when a suitable time becomes free.')) }))))
    }
    const pick = (k, v) => () => { chosen[k] = v; step3().catch((e) => toast(E(e.message))) }
    const person = (me, phone) => [['patientName', L('Full name'), 'text', 'name', { value: me?.name, required: true, max: 120 }], ['patientEmail', L('Email'), 'email', 'email', { value: me?.email, required: true }], ['patientPhone', phone ? L('Phone') : L('Phone (optional)'), 'tel', 'tel', { value: me?.phone, required: phone }],
      ['notes', L('Message to the clinic (optional)'), 'area', 'off', { max: phone ? 500 : 2000, value: phone ? undefined : summary }], ...(o.mail ? [['reminder', L('Send me reminders by email: 24 hours before the appointment, and with the link one hour before a video consultation. I can turn this off at any time.'), 'checkbox']] : [])]
    function confirmStep(t) {
      const d = o.doctors.find((x) => x.id === chosen.doctor), v = o.types.find((x) => x.id === chosen.type)
      page(h('h1', {}, L('Confirm your booking')), h('br'), card(null, h('p', {}, h('strong', {}, d.name)), h('p', {}, `${day(t.date)}, ${t.time}–${t.end}`), h('p', { class: 'mute' }, [typeName(v), v.mode === 'onsite' && d.location, v.price !== null && v.price + ' €'].filter(Boolean).join(', ')), h('button', { class: 'small', onclick: () => book() }, L('Choose another time'))),
        card(L('Your details'), form(person(me, false), L('Request this appointment'), async (x) => {
          const r = await api('/bookings', 'POST', { ...x, language: UI.lang(), doctorId: d.id, visitTypeId: v.id, date: t.date, time: t.time, affiliateCode: query.get('ref') || undefined })
          booked(r.booking, r.code, r.mailed)
        }), h('p', { class: 'mute' }, L('Your details are stored encrypted and used only for this appointment.'))))
      scrollTo(0, 0)
    }
    page(h('h1', {}, L('Book an appointment')), h('p', { class: 'mute' }, o.clinic), inEmergency(),
      card('1. ' + L('Choose the type of visit'), h('div', { role: 'radiogroup' }, o.types.map((t) => radio('type', t.id, t.id === chosen.type || (!chosen.type && chosen.mode === t.mode && !!(chosen.type = t.id)), pick('type', t.id), h('strong', {}, typeName(t)), h('span', { class: 'mute' }, [L`${t.minutes} minutes`, t.mode === 'onsite' ? L('at the clinic') : L('by video'), t.price !== null && t.price + ' €'].filter(Boolean).join(', ')))))),
      card('2. ' + L('Choose a doctor'), h('div', { role: 'radiogroup' }, o.doctors.map((d) => radio('doctor', d.id, d.id === chosen.doctor, pick('doctor', d.id), h('strong', {}, d.name), h('span', { class: 'mute' }, d.specialization))))), later)
    await step3()
  }
  function booked(b, code, mailed) {
    const link = `${location.origin}/account#booking=${b.id}.${code}`, reload = async () => booked(await api('/bookings/' + b.id, 'GET', null, { 'X-Booking-Code': code }), code, mailed)
    page(h('h1', {}, L('Thank you. Your request is with the clinic.')), h('br'), card(null, booking(b, { 'X-Booking-Code': code }, code, reload)),
      card(L('Keep this link'), h('p', {}, mailed ? L('It opens this appointment again, also for the video consultation. We also send you a link by email.') : L('It opens this appointment again, also for the video consultation. No email is sent.')), h('p', {}, h('a', { href: link, id: 'manage-link' }, link)), h('div', { class: 'row' }, h('button', { class: 'main', onclick: () => copy(link) }, L('Copy link')), h('span', { class: 'mute' }, L('Anyone who has this link can see and cancel this booking.')))))
    scrollTo(0, 0)
  }

  // --- Account page ---
  function signIn(message) {
    page(message && h('p', { class: 'box warn' }, message), h('div', { class: 'two' },
      card(L('Sign in'), form([['email', L('Email'), 'email', 'username'], ['password', L('Password'), 'password', 'current-password']], L('Sign in'), async (d) => { await api('/account/login', 'POST', d); await goOn() }), h('button', { class: 'small', onclick: () => forgot() }, L('Forgot your password?'))),
      card(L('Create an account'), form([['name', L('Full name'), 'text', 'name'], ['email', L('Email'), 'email', 'username'], ['phone', L('Phone (optional)'), 'tel', 'tel'], ['password', L('Password (at least 12 characters)'), 'password', 'new-password']], L('Create account'), async (d) => { await api('/account/register', 'POST', { ...d, language: UI.lang() }); await goOn() }))))
  }
  // --- Forgotten password ---
  const newPassword = () => ['password', L('New password (at least 12 characters)'), 'password', 'new-password', { required: true }]
  const back = () => h('p', {}, h('button', { class: 'small', onclick: () => signIn() }, L('Back to sign-in')))
  async function setPassword(d) { await api('/account/reset', 'POST', { ...d, language: UI.lang() }); signIn(L('Your new password is set. Please sign in. All other devices were signed out.')) }
  async function forgot() {
    const { mail } = await api('/bookings/options').catch(() => ({}))
    page(h('h1', {}, L('Forgot your password?')), h('br'), h('div', { class: 'two' },
      mail && card(L('Get a link by email'), form([['email', L('Email'), 'email', 'username', { required: true }]], L('Send link'), async (d) => {
        await api('/account/forgot', 'POST', { ...d, language: UI.lang() })
        note(L('Please check your email'), L('If there is an account with this address, we have sent a link. It works once and for 30 minutes. Look in the spam folder too.'), back())
      })),
      card(L('Use a code from the clinic'), h('p', {}, L('Call the clinic or go there. They check who you are and give you a code. It is valid for 30 minutes.')),
        form([['email', L('Email'), 'email', 'username', { required: true }], ['code', L('Code'), 'text', 'one-time-code', { required: true, max: 40 }], newPassword()], L('Save new password'), setPassword))), back())
    scrollTo(0, 0)
  }
  /** From the emails. The secret is behind the #, so it reaches no server log, and it is taken out of the address at once. */
  const mailedLink = () => { const m = /^#(reset|confirm)=(\w+)$/.exec(location.hash); if (m) history.replaceState(null, '', location.pathname); return m }
  async function openLink([, kind, token]) {
    if (kind === 'reset') return page(card(L('Set a new password'), form([newPassword()], L('Save new password'), (d) => setPassword({ ...d, token }))), back())
    try { await api('/account/confirm', 'POST', { token }); note(L('Thank you'), L('Your email address is confirmed.'), h('p', {}, h('a', { href: '/account' }, L('My account')))) } catch (e) { note(L('Confirm email address'), E(e.message)) }
  }
  /** A guest opens one booking with the private link. The part after # never reaches a server log. */
  async function guest(id, code) {
    const headers = { 'X-Booking-Code': code }, reload = () => guest(id, code)
    try { const b = await api('/bookings/' + id, 'GET', null, headers); page(card(L('Your booking'), booking(b, headers, code, reload)), h('p', { class: 'mute' }, L('Anyone who has this link can see and cancel this booking.'))) } catch (e) { note(L('Your booking'), E(e.message)) }
  }
  const secretLink = () => /^#booking=([\w-]+)\.(\w+)$/.exec(location.hash)
  async function account() {
    const mailed = mailedLink()
    if (mailed) return openLink(mailed)
    const link = secretLink()
    if (link) return guest(link[1], link[2])
    let me
    try { me = await api('/account/me') } catch (e) { return e.error === 'signed_out' ? signIn() : note(L('Not available'), E(e.message)) }
    const records = await api('/account/records')
    page(card(L`Hello ${me.name}`, h('p', { class: 'mute' }, [me.email, me.phone].filter(Boolean).join(', ')),
      me.mail && !me.emailConfirmed && h('div', { class: 'box plain row' }, L('Your email address is not confirmed yet. You can ask for a link.'), h('button', { class: 'small', onclick: async () => { try { await api('/account/confirm/send', 'POST', { language: UI.lang() }); toast(L('Link sent')) } catch (e) { toast(E(e.message)) } } }, L('Send me a link'))),
      h('button', { onclick: async () => { await api('/account/logout', 'POST').catch(() => {}); signIn(L('You are signed out.')) } }, L('Sign out'))),
    card(L('My bookings'), me.bookings.length ? me.bookings.map((b) => booking(b, {}, null, account)) : h('p', { class: 'mute' }, L('No bookings yet. Bookings you make while signed in appear here.'))), records.records.filter((r) => r.journey).map((r) => journey(r, records.records.length > 1)), documents(records),
    h('div', { class: 'two' }, card(L('Change password'), form([['current', L('Current password'), 'password', 'current-password'], ['next', L('New password (at least 12 characters)'), 'password', 'new-password']], L('Change password'), async (d) => { await api('/account/password', 'POST', { ...d, language: UI.lang() }); toast(L('Password changed')); await account() })),
      card(L('My data'), h('p', {}, h('a', { href: '/api/account/export', download: true }, L('Download everything stored in this account'))), h('details', {}, h('summary', {}, L('Delete account')), h('p', {}, L('Your login is deleted and future bookings are cancelled. The clinic keeps past appointments and your medical record as the law requires.')),
        form([['password', L('Password'), 'password', 'current-password']], L('Delete account for good'), async (d) => { await api('/account/delete', 'POST', d); signIn(L('Your account is deleted.')) })))))
    if (location.hash === '#documents') document.getElementById('documents').scrollIntoView()
  }

  // --- Documents ---
  const FILES = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', dcm: 'application/dicom' }
  const typeOf = (f) => FILES[f.name.split('.').pop().toLowerCase()]
  const shortDay = (d) => day(d, { dateStyle: 'medium' })
  async function letter(record, id) {
    const l = await api(`/account/records/${record}/letters/${id}`)
    const paper = h('div', { class: 'letter' }, h('img', { src: '/static/images/brand/german-select-logo.png', alt: 'German Select' }), h('p', {}, l.facility), h('p', { class: 'to' }, l.recipient), h('p', {}, day(l.date, { dateStyle: 'long' })), h('p', {}, h('strong', {}, l.subject)), h('p', { class: 'pre' }, l.body), h('p', {}, l.author))
    page(card(l.subject, h('p', { class: 'mute' }, `${l.author}, ${l.facility}, ${shortDay(l.date)}`), h('p', { class: 'pre' }, l.body),
      h('div', { class: 'row' }, h('button', { class: 'main', onclick: () => { document.body.append(paper); addEventListener('afterprint', () => paper.remove(), { once: true }); window.print() } }, L('Print')), h('button', { onclick: () => account() }, L('Back to my account')))))
    scrollTo(0, 0)
  }
  /** The organisation of a stay, as far as the clinic released it. */
  function journey(r, several) {
    const j = r.journey, STAGE = { planning: L('We are planning your stay.'), offer: L('You have our offer.'), confirmed: L('Your treatment is confirmed.'), travel: L('Your travel is booked.'), arrived: L('You have arrived. Welcome.'), aftercare: L('You are back home. We stay in touch.') }
    const KIND = { document: L('Document'), payment: L('Payment'), booking: L('To arrange') }, rows = [[L('Arrival'), [j.arrivesOn && shortDay(j.arrivesOn), j.arrival]], [L('Departure'), [j.leavesOn && shortDay(j.leavesOn), j.departure]], [L('Hotel'), [j.hotel]], [L('Transfer'), [j.transfer]], [L('Travels with you'), [j.companion]], [L('Your contact'), [j.contact]]].map(([t, x]) => [t, x.filter(Boolean).join(', ')]).filter(([, x]) => x)
    return card(several ? L`Your stay: ${r.name}` : L('Your stay'), h('p', {}, h('strong', {}, STAGE[j.stage])), j.message && h('p', { class: 'pre box plain' }, j.message),
      rows.map(([t, x]) => h('div', { class: 'item row' }, h('strong', {}, t), h('span', {}, x))),
      j.items.length > 0 && [h('h3', {}, L('What is still needed')), j.items.map((i) => h('div', { class: 'item row' }, h('span', { class: 'tag ' + (i.done ? 'good' : '') }, i.done ? L('Done') : KIND[i.kind]), h('span', {}, i.title, i.amount ? ', ' + new Intl.NumberFormat(UI.locale(), { style: 'currency', currency: i.currency }).format(i.amount / 100) : ''), !i.done && i.dueOn && h('span', { class: 'mute' }, L`until ${shortDay(i.dueOn)}`)))])
  }
  function documents({ ready, records }) {
    const line = (r) => (d) => h('div', { class: 'item row' }, h('div', {}, h('strong', {}, d.title), d.isNew && [' ', h('span', { class: 'tag good' }, L('New'))], h('div', { class: 'mute' }, [d.documentDate && shortDay(d.documentDate), d.sent ? L`sent by you on ${shortDay(d.at.slice(0, 10))}` : L`from the clinic, ${shortDay(d.at.slice(0, 10))}`].filter(Boolean).join(' · '))),
      h('span', { class: 'push row' }, d.kind === 'letter' ? h('button', { class: 'small', onclick: () => letter(r.id, d.id).catch((e) => toast(E(e.message))) }, L('Read'))
        : [d.mime !== 'application/dicom' && h('a', { class: 'button', href: `/api/account/records/${r.id}/files/${d.id}/content`, target: '_blank', rel: 'noopener' }, L('Open')), h('a', { href: `/api/account/records/${r.id}/files/${d.id}/content?download=1`, download: true }, L('Download'))]))
    const send = (r) => {
      const input = h('input', { type: 'file', multiple: true, accept: '.pdf,.jpg,.jpeg,.png,.webp,.dcm,application/pdf,image/jpeg,image/png,image/webp' })
      const f = form([['title', L('What is it? For example: blood test of May'), 'text', 'off', { required: true, max: 180 }], ['documentDate', L('Date of the document (optional)'), 'date']], L('Send to the clinic'), async (x) => {
        const chosen = [...input.files]
        if (!chosen.length) throw new Error('Choose a file first.')
        for (const one of chosen) { if (!typeOf(one)) throw new Error('Only PDF, JPEG, PNG, WebP and DICOM files can be stored.'); if (one.size > 25 * 1024 * 1024) throw new Error('The file is too large (maximum 25 MB).') }
        for (let i = 0; i < chosen.length; i++) {
          const about = { category: 'other', title: chosen.length > 1 ? `${x.title} (${i + 1}/${chosen.length})` : x.title, documentDate: x.documentDate, fileName: chosen[i].name }
          const a = await fetch(`/api/account/records/${r.id}/files`, { method: 'POST', headers: { 'Content-Type': typeOf(chosen[i]), 'X-File': encodeURIComponent(JSON.stringify(about)) }, body: chosen[i] }), j = await a.json().catch(() => ({}))
          if (!a.ok) {
            // Those already sent leave the selection, so nothing arrives twice.
            const rest = new DataTransfer(); chosen.slice(i).forEach((o) => rest.items.add(o)); input.files = rest.files
            throw new Error(j.message || 'Something went wrong.')
          }
        }
        toast(L('Sent to the clinic')); await account()
      })
      f.prepend(h('label', { class: 'wide' }, h('span', {}, L('Files (PDF, JPEG, PNG, WebP, DICOM, up to 25 MB each) *')), input))
      return h('details', {}, h('summary', {}, L('Send a document to the clinic')), h('p', { class: 'mute' }, L('On a phone you can take a photo of it. The clinic does not look at documents at once: in an emergency call 112.')), f)
    }
    const connect = () => form([['code', L('Code from the clinic'), 'text', 'one-time-code', { required: true, max: 40 }], ['birthDate', L('Birth date of the patient'), 'date', 'bday', { required: true }]], L('Connect'), async (x) => { await api('/account/connect', 'POST', x); toast(L('Connected')); await account() })
    return h('div', { id: 'documents' }, card(L('My documents'),
      records.map((r) => h('div', {}, records.length > 1 && h('h3', {}, r.name), r.documents.length ? r.documents.map(line(r)) : h('p', { class: 'mute' }, L('No documents yet. You see here what the clinic shares with you.')), ready && send(r),
        h('details', {}, h('summary', {}, L('End the connection')), h('p', {}, L('You can no longer see these documents here. They stay in your record at the clinic.')), h('button', { class: 'small', onclick: async () => { try { await api(`/account/records/${r.id}/disconnect`, 'POST'); await account() } catch (e) { toast(E(e.message)) } } }, L('End the connection'))))),
      records.length ? h('details', {}, h('summary', {}, L('Connect another record, for example of your child')), connect()) : [h('p', {}, L('Read letters and results from the clinic and send documents. Ask the clinic for a code. They check who you are first.')), connect()]))
  }

  // --- Video page ---
  let visit = null, wait = null, live = null
  const token = () => ({ 'X-Video-Token': visit.token })
  const keep = (v) => { visit = v; try { v ? sessionStorage.setItem('video', JSON.stringify(v)) : sessionStorage.removeItem('video') } catch { /* private mode */ } }
  async function video() {
    clearTimeout(wait)
    if (live) return
    try { visit = JSON.parse(sessionStorage.getItem('video')) } catch { visit = null }
    if (visit) { try { const s = await api('/video/' + visit.id, 'GET', null, token()); if (['waiting', 'accepted'].includes(s.status)) return room() } catch { /* expired */ } keep(null) }
    const link = secretLink(), bookingId = link?.[1] || query.get('booking'), headers = link ? { 'X-Booking-Code': link[2] } : {}, doctorId = query.get('doctor')
    let b = null, s = null
    try { if (bookingId) b = await api('/bookings/' + bookingId, 'GET', null, headers); else s = await api('/video/status' + (doctorId ? '?doctor=' + encodeURIComponent(doctorId) : '')) } catch (e) { return note(L('Video consultation'), E(e.message), h('p', {}, h('a', { href: '/account' }, L('My account')))) }
    if (!b && !s.doctorsOnline) return page(h('h1', {}, L('Video consultation')), h('br'), inEmergency(), card(null, h('p', {}, s.doctor ? L`${s.doctor} is not online right now.` : L('No doctor is online right now.')), h('a', { class: 'button main', href: '/booking?type=video' }, L('Book a video appointment'))))
    page(h('h1', {}, L('Video consultation')), h('br'), inEmergency(),
      card(b ? `${b.doctorName}, ${day(b.date)}, ${b.time}` : s.doctor || L('Talk to the next free doctor'),
        !b && h('p', { class: 'mute' }, L`Waiting now: ${s.waiting}`),
        form([
          ...(b ? [] : [['name', L('Your real full name'), 'text', 'name', { required: true, max: 120, hint: L('The doctor needs to know who you are.') }], ['phone', L('Phone, in case the connection breaks'), 'tel', 'tel', { required: true }], ['reason', L('What is it about?'), 'area', 'off', { required: true, max: 1000 }]]),
          ['consent', L('I take part voluntarily and agree that the data needed for this video consultation is processed. I can withdraw this at any time by ending the call.'), 'checkbox'],
        ], L('Go to the waiting room'), async (d) => {
          keep(await api('/video/join', 'POST', { ...d, ...(b ? { bookingId } : { doctorId: doctorId || undefined }), language: UI.lang() }, headers)); await room()
        })),
      card(L('Good to know'), h('ul', {}, [L('Picture and sound go directly between you and the doctor and are encrypted end to end. The call is not recorded or stored.'), L('To connect you directly, your devices exchange their internet addresses.'), L('Choose a quiet, closed room. Tell the doctor if someone else is with you.'), L('Recording is not allowed for either side.'), L('Consultations by video cannot replace every examination. The doctor may ask you to come in.')].map((x) => h('li', {}, x)))))
  }
  async function room() {
    const media = await getMedia()
    if (!media) return page(card(L('Camera and microphone are blocked'), h('p', {}, L('Allow access to camera and microphone in your browser, then try again.')), h('div', { class: 'row' }, h('button', { class: 'main', onclick: () => room() }, L('Try again')), h('button', { onclick: leave }, L('Leave the waiting room')))))
    async function leave() { clearTimeout(wait); for (const t of media?.getTracks() || []) t.stop(); await api(`/video/${visit.id}/leave`, 'POST', {}, token()).catch(() => {}); keep(null); await video() }
    const preview = h('video', { autoplay: true, playsinline: true, class: 'preview' }), level = h('meter', { min: 0, max: 1, 'aria-label': L('Microphone level') }), place = h('p', { role: 'status', class: 'big' })
    preview.muted = true; preview.srcObject = media
    let audio = null
    if (media.getAudioTracks().length) {
      audio = new AudioContext(); const a = audio.createAnalyser(), data = new Uint8Array(a.fftSize); audio.createMediaStreamSource(media).connect(a)
      const draw = () => { if (audio.state === 'closed') return; a.getByteTimeDomainData(data); level.value = Math.min(1, Math.max(...data.map((x) => Math.abs(x - 128))) / 40); requestAnimationFrame(draw) }; draw()
    }
    page(h('h1', {}, L('Waiting room')), h('br'), card(null, place, h('p', {}, L('Keep this page open. The call starts by itself.')), h('button', { onclick: () => { audio?.close(); leave() } }, L('Leave the waiting room'))),
      card(L('Check your camera and microphone'), media.getVideoTracks().length ? preview : h('p', { class: 'box warn' }, L('No camera found. The doctor can hear you but not see you.')), media.getAudioTracks().length ? h('label', {}, h('span', {}, L('Speak: the bar should move')), level) : h('p', { class: 'box warn' }, L('No microphone found.'))))
    const poll = async () => {
      let s
      try { s = await api('/video/' + visit.id, 'GET', null, token()) } catch (e) { if (e.error) { audio?.close(); keep(null); return note(L('Video consultation'), E(e.message)) } s = null }
      if (s?.status === 'accepted') { audio?.close(); return begin(media, s.doctor) }
      if (s && s.status !== 'waiting') { audio?.close(); for (const t of media.getTracks()) t.stop(); return finished() }
      if (s) { const text = s.ahead ? L`Patients before you: ${s.ahead}` : L('You are next.'); if (place.textContent !== text) place.textContent = text }
      wait = setTimeout(poll, 4000)
    }
    await poll()
  }
  const finished = () => { keep(null); note(L('The consultation has ended'), L('Thank you. You can close this page.'), h('p', {}, h('a', { href: '/account' }, L('My account')))) }
  function begin(media, doctor) {
    const at = `/video/${visit.id}`, headers = token()
    live = startCall({
      side: 'patient', media, send: (message) => api(at + '/signal', 'POST', { message }, headers),
      receive: async (after, ice) => { const s = await api(`${at}?after=${after}${ice ? '&ice=1' : ''}`, 'GET', null, headers); return { ...s, ended: s.status !== 'accepted' } },
      onClose: async (remote) => { live = null; if (!remote) await api(at + '/leave', 'POST', {}, headers).catch(() => {}); finished() },
    })
    page(h('h1', {}, L`Consultation with ${doctor}`), h('p', { class: 'mute' }, L('Everyone in the room introduces themselves at the start. Recording is not allowed.')), live.view)
  }

  // Changing the language must not interrupt a call or reset a waiting place.
  const run = () => { if (live) return toast(L('The language changes after the call.')); (({ account, booking: book, video })[which])().catch((e) => note(L('Not available'), E(e.message))) }
  if (which !== 'booking') addEventListener('hashchange', run)
  run()
})()
