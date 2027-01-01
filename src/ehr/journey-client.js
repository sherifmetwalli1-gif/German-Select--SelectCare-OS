// Organisation of a treatment stay: stage, travel, open documents and payments. Loaded before client.js, which passes in its helpers.
function createJourneys(helpers) {
  'use strict'
  const { api, guard, form, card, table, cells, fold, tag, empty, can, shell, patient, staff, newTab } = helpers, { L, h, toast, day } = UI
  const short = (d) => day(d, { dateStyle: 'medium' }), write = can('patient:write')
  const STAGE = { planning: L('Planning'), offer: L('Offer sent'), confirmed: L('Confirmed'), travel: L('Travel is booked'), arrived: L('Arrived'), aftercare: L('Back home, aftercare'), finished: L('Finished'), cancelled: L('Cancelled') }
  const KIND = { document: L('Document'), payment: L('Payment'), booking: L('To book or arrange') }
  const WHY = { payment_late: L('Payment overdue'), document_late: L('Document overdue'), booking_late: L('Booking overdue'), arrival_passed: L('Arrival date has passed'), arrives_soon: L('Arrives soon, points still open'), stalled: L('No change for a week') }
  const people = () => [['', L('Nobody')], ...staff().filter((s) => (s.active ?? 1) && ['admin', 'physician', 'nurse', 'reception'].includes(s.role)).map((s) => [s.id, s.name])]
  const money = (i) => new Intl.NumberFormat(UI.locale(), { style: 'currency', currency: i.currency }).format(i.amount / 100)
  const flags = (list) => list.map((x) => [tag(WHY[x], ['arrives_soon', 'stalled'].includes(x) ? 'warn' : 'bad'), ' '])

  async function page(show = 'open') {
    const r = await api('/journeys?show=' + show), TABS = { open: L('Current'), closed: L('Closed') }
    shell('journeys', h('h1', {}, L('Treatment journeys')), h('p', { class: 'mute' }, L('Travel, open documents and payments. A new journey is started in the patient record.')),
      h('div', { class: 'tabs', role: 'tablist' }, Object.entries(TABS).map(([k, t]) => h('button', { role: 'tab', 'aria-selected': String(k === show), onclick: guard(() => page(k)) }, t))),
      card(null, r.rows.length ? table([L('Patient'), L('Stage'), L('Arrival'), L('Departure'), L('Open points'), L('Responsible'), ''], r.rows.map((j) => cells(h('div', {}, h('strong', {}, `${j.family_name}, ${j.given_name}`), h('div', { class: 'mute' }, j.mrn)), tag(STAGE[j.stage]), j.arrivesOn ? short(j.arrivesOn) : '', j.leavesOn ? short(j.leavesOn) : '',
        show === 'closed' ? '' : h('div', {}, j.open, ' ', flags(j.attention)), j.owner || '', h('button', { class: 'small', onclick: guard(() => { newTab('journey'); return patient(j.patientId) }) }, L('Open'))))) : empty(L('No entries.'))))
  }

  function inRecord(id) {
    const box = h('div', {})
    const load = async () => {
      const r = await api(`/patients/${id}/journey`), j = r.journey
      const send = (path, more) => async (x) => { await api(`/journeys/${j.id}${path}`, 'POST', { ...x, ...more, version: j.version }); toast(L('Saved')); await load() }
      const point = (i) => h('div', { class: 'item' }, h('div', { class: 'row' }, tag(KIND[i.kind]), h('strong', {}, i.title), i.amount ? money(i) : '', i.status === 'done' ? tag(i.kind === 'payment' ? L('Paid') : L('Done'), 'good') : i.dueOn && tag(L`until ${short(i.dueOn)}`, i.dueOn < r.today ? 'bad' : ''), i.forPatient && tag(L('Patient sees it')),
        write && h('span', { class: 'push row' }, i.status === 'open' ? h('button', { class: 'small', onclick: guard(() => send('/items/' + i.id, { status: 'done' })()) }, i.kind === 'payment' ? L('Paid') : L('Done')) : h('button', { class: 'small', onclick: guard(() => send('/items/' + i.id, { status: 'open' })()) }, L('Open again')),
          i.status === 'open' && h('button', { class: 'small', onclick: guard(() => send('/items/' + i.id, { status: 'dropped' })()) }, L('Remove')))))
      const add = () => {
        const f = form([['kind', L('Type'), { choices: Object.entries(KIND) }], ['title', L('What is missing'), { required: true, max: 200 }], ['dueOn', L('Due on'), { type: 'date' }], ['amount', L('Amount'), { mode: 'decimal', max: 15 }], ['currency', L('Currency'), { choices: ['EUR', 'USD', 'GBP', 'AED', 'EGP', 'CHF'].map((x) => [x, x]) }], ['forPatient', L('The patient sees this point'), { type: 'checkbox', wide: true }]], L('Add'), send('/items'))
        const pay = () => { for (const k of ['amount', 'currency']) f.inputs[k].closest('label').hidden = f.inputs.kind.value !== 'payment' }
        f.inputs.kind.addEventListener('change', pay); pay()
        return f
      }
      box.replaceChildren(...[
        !j && card(L('Treatment journey'), h('p', { class: 'mute' }, L('For patients who travel to the treatment: travel plan, open documents and payments in one place.')), write ? h('button', { class: 'main', onclick: guard(async () => { await api(`/patients/${id}/journey`, 'POST', {}); await load() }) }, L('Start a journey')) : empty(L('No entries.'))),
        j && card(L('Treatment journey'), h('p', { class: 'row' }, tag(STAGE[j.stage], 'good'), flags(j.attention), tag(j.visible ? L('Patient sees the plan') : L('Only for the team'), j.visible ? 'good' : '')),
          j.visible && !r.connected && h('p', { class: 'box warn' }, L('This patient has no connected account yet, so nobody sees the plan. Create a code under "Online access".')),
          write && form([['stage', L('Stage'), { choices: Object.entries(STAGE).slice(0, 6), value: j.stage }], ['ownerId', L('Responsible'), { choices: people(), value: j.ownerId || '' }], ['arrivesOn', L('Arrival'), { type: 'date', value: j.arrivesOn }], ['leavesOn', L('Departure'), { type: 'date', value: j.leavesOn }],
            ['arrival', L('Arrival: flight and time'), { value: j.arrival, max: 200 }], ['departure', L('Departure: flight and time'), { value: j.departure, max: 200 }], ['hotel', L('Hotel'), { value: j.hotel, max: 200 }], ['transfer', L('Transfer'), { value: j.transfer, max: 200 }], ['companion', L('Travels with'), { value: j.companion, max: 200 }], ['contact', L('Contact during the journey'), { value: j.contact, max: 200 }],
            ['message', L('Message to the patient. Nothing medical.'), { type: 'area', wide: true, value: j.message, max: 1000 }], ['note', L('Internal note, never shown to the patient'), { type: 'area', wide: true, value: j.note, max: 2000 }], ['visible', L('The patient sees stage, travel plan and message in their account'), { type: 'checkbox', wide: true, checked: j.visible }]], L('Save'), send(''))),
        j && card(L('Open points'), j.items.length ? j.items.map(point) : empty(L('Nothing is open.')), h('p', { class: 'mute' }, L('Payments here are reminders. Invoices are written under "Invoices".')), write && fold(L('Add a point'), add)),
        j && write && card(null, fold(L('Finish the journey'), () => form([['stage', L('How did it end?'), { choices: [['finished', L('Finished as planned')], ['cancelled', L('Cancelled')]] }], ['reason', L('Reason, if cancelled'), { wide: true, max: 500 }]], L('Finish the journey'), send('/close')))),
        r.earlier.length > 0 && card(L('Earlier journeys'), r.earlier.map((x) => h('div', { class: 'item row' }, tag(STAGE[x.stage]), [x.arrivesOn && short(x.arrivesOn), x.leavesOn && short(x.leavesOn)].filter(Boolean).join(' – ') || short(x.closedAt.slice(0, 10)), x.reason || ''))),
      ].filter(Boolean))
    }
    guard(load)()
    return box
  }
  return { page, inRecord }
}
