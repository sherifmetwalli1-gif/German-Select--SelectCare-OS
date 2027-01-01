// Enquiries: who asked, who answers, and when. Loaded before client.js, which passes in its helpers.
function createEnquiries(helpers) {
  'use strict'
  const { me, api, guard, form, card, table, cells, fold, tag, empty, when, shell, patient, staff, nice } = helpers, { L, h, toast, day } = UI
  const short = (d) => day(d, { dateStyle: 'medium' })
  const TOPIC = { surgery: L('Operation'), weight: L('Weight and metabolism'), aesthetic: L('Aesthetic treatment'), dental: L('Teeth'), checkup: L('Check-up'), retreat: L('Recovery stay'), second_opinion: L('Second opinion'), other: L('Other') }
  const STAGE = { new: L('New enquiry'), contacted: L('In contact'), booked: L('Consultation booked'), patient: L('Now a patient'), closed: L('Closed') }
  const SOURCE = { website: L('Website'), phone: L('Phone'), email: L('Email'), message: L('WhatsApp or other message'), person: L('In person'), event: L('Event'), recommendation: L('Recommendation'), other: L('Other') }
  const REASON = { not_suitable: L('Treatment not possible'), too_expensive: L('Too expensive'), chose_another: L('Chose someone else'), no_answer: L('Does not answer'), not_now: L('Not now'), duplicate: L('Entered twice'), other: L('Other') }
  const LANG = { de: 'Deutsch', en: 'English', ar: 'العربية', fr: 'Français' }
  const people = () => [['', L('Whoever has time')], ...staff().filter((s) => (s.active ?? 1) && ['admin', 'physician', 'nurse', 'reception'].includes(s.role)).map((s) => [s.id, s.name])]
  const inDays = (from, n) => new Date(Date.parse(from + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10)

  async function page(show = 'due') {
    const r = await api('/enquiries?show=' + show), TABS = { due: L('To do'), later: L('Later'), closed: L('Closed') }
    shell('enquiries', h('h1', {}, L('Enquiries')), h('p', { class: 'mute' }, L('People who want an answer before they book. New ones come from the form on the website.')),
      h('div', { class: 'tabs', role: 'tablist' }, Object.entries(TABS).map(([k, t]) => h('button', { role: 'tab', 'aria-selected': String(k === show), onclick: guard(() => page(k)) }, t))),
      card(null, r.rows.length ? table([L('Name'), L('What about'), L('Stage'), show === 'closed' ? L('Closed') : L('Next contact'), L('Responsible'), ''], r.rows.map((e) => cells(h('strong', {}, e.name), TOPIC[e.topic], tag(STAGE[e.stage], e.stage === 'new' ? 'warn' : e.stage === 'patient' ? 'good' : ''),
        e.closedAt ? short(e.closedAt.slice(0, 10)) : e.nextOn ? h('span', { class: e.nextOn < r.today ? 'err' : '' }, short(e.nextOn)) : L`since ${when(e.createdAt)}`, e.owner || '', h('button', { class: 'small', onclick: guard(() => one(e.id, r.today)) }, L('Open'))))) : empty(show === 'due' ? L('Nothing is waiting.') : L('No entries.'))),
      card(null, fold(L('Enter an enquiry'), () => form([['name', L('Name'), { required: true, max: 120 }], ['phone', L('Phone'), { max: 40 }], ['email', L('Email'), { max: 200 }], ['topic', L('What about'), { choices: Object.entries(TOPIC) }], ['source', L('Came by'), { choices: Object.entries(SOURCE).filter(([k]) => k !== 'website') }],
        ['language', L('Language'), { choices: Object.entries(LANG) }], ['country', L('Country'), { max: 60 }], ['ownerId', L('Responsible'), { choices: people(), value: me.id }], ['nextOn', L('Next contact'), { type: 'date', value: r.today }], ['message', L('Question'), { type: 'area', wide: true, max: 2000 }]], L('Save'), async (x) => { const n = await api('/enquiries', 'POST', x); toast(L('Saved')); await one(n.id, r.today) })),
        ' ', fold(L('Numbers of the last 90 days'), numbers)))
  }

  function numbers() {
    const box = h('div', {})
    guard(async () => {
      const r = await api('/enquiries/numbers')
      box.replaceChildren(r.rows.length ? table([L('Came by'), L('Campaign'), L('Enquiries'), L('Not answered yet'), L('Now a patient'), L('Closed')], r.rows.map((x) => cells(SOURCE[x.source], x.campaign || '', x.n, x.waiting, x.patients, x.closed))) : empty(L('No entries.')),
        r.reasons.length ? h('p', { class: 'mute' }, L('Why closed: ') + r.reasons.map((x) => `${REASON[x.reason]} ${x.n}`).join(', ')) : '')
    })()
    return box
  }

  async function one(id, today) {
    const e = await api('/enquiries/' + id), again = () => one(id, today), open = !e.closedAt
    const send = (path, text) => async (x = {}) => { await api(`/enquiries/${id}/${path}`, 'POST', { ...x, version: e.version }); toast(text || L('Saved')); await again() }
    const link = async (patientId) => { await api(`/enquiries/${id}/patient`, 'POST', { patientId, version: e.version }); toast(L('The enquiry now belongs to a patient record')); await patient(patientId) }
    const words = e.name.trim().split(/\s+/), family = words.length > 1 ? words.pop() : ''
    const similar = h('div', { class: 'wide' })
    const toPatient = () => form([['givenName', L('Given name'), { required: true, value: words.join(' ') }], ['familyName', L('Family name'), { required: true, value: family }], ['birthDate', L('Date of birth'), { type: 'date', required: true }], ['sex', L('Sex'), { choices: ['female', 'male', 'other', 'unknown'] }], ['phone', L('Phone'), { value: e.phone }], ['email', L('Email'), { value: e.email }], ['confirmNotDuplicate', L('This is a different person'), { type: 'checkbox', wide: true }]],
      L('Create patient record'), async (x, el) => {
        similar.replaceChildren()
        try { await link((await api('/patients', 'POST', x)).id) } catch (err) {
          const hits = err.similar || (err.patientId ? [{ id: err.patientId }] : [])
          if (hits.length) { similar.replaceChildren(h('div', { class: 'box warn' }, hits.map((p) => h('div', { class: 'item row' }, p.family_name ? `${p.family_name}, ${p.given_name}${p.mrn ? ', ' + p.mrn : ''}` : L('Existing record'), h('button', { class: 'small', type: 'button', onclick: guard(() => link(p.id)) }, L('This is the person')))))); el.prepend(similar) }
          throw err
        }
      })
    shell('enquiries', h('div', { class: 'row' }, h('h1', {}, e.name), tag(STAGE[e.stage], e.stage === 'new' ? 'warn' : e.stage === 'patient' ? 'good' : ''), h('button', { class: 'push', onclick: guard(() => page(open ? 'due' : 'closed')) }, L('Back to the list'))), h('br'), h('div', { class: 'two' },
      h('div', {},
        card(L('Enquiry'), h('p', {}, h('strong', {}, TOPIC[e.topic])), e.message && h('p', { class: 'pre' }, e.message),
          h('p', { class: 'row' }, e.phone && h('a', { href: 'tel:' + e.phone.replace(/[^+\d]/g, '') }, e.phone), e.email && h('a', { href: 'mailto:' + e.email }, e.email)),
          h('p', { class: 'mute' }, [L`${SOURCE[e.source]}, ${when(e.createdAt)}`, e.campaign && L`campaign ${e.campaign}`, e.country, LANG[e.language], e.closeReason && REASON[e.closeReason]].filter(Boolean).join(' · ')),
          e.patientId && h('button', { onclick: guard(() => patient(e.patientId)) }, L('Open patient record'))),
        card(L('What was said'), e.notes.length ? e.notes.map((n) => h('div', { class: 'item' }, h('div', { class: 'mute' }, `${n.by}, ${when(n.at)}`), h('p', { class: 'pre' }, n.body))) : empty(L('No notes yet.')))),
      h('div', {},
        open && card(L('Next step'), form([['note', L('What was said'), { type: 'area', wide: true, max: 2000 }], ['stage', L('Stage'), { choices: ['new', 'contacted', 'booked'].map((k) => [k, STAGE[k]]), value: e.stage === 'new' ? 'contacted' : e.stage }], ['nextOn', L('Next contact'), { type: 'date', value: e.nextOn && e.nextOn > today ? e.nextOn : inDays(today, 3) }], ['ownerId', L('Responsible'), { choices: people(), value: e.ownerId || me.id }]], L('Save'), send('step'))),
        open && card(L('Becomes a patient'), h('p', { class: 'mute' }, L('Creates the record and closes the enquiry. The question and the notes stay here and are deleted after twelve months.')), fold(L('Make a patient of it'), toPatient)),
        card(L('Finish'), open ? fold(L('Close enquiry'), () => form([['reason', L('Reason'), { choices: Object.entries(REASON) }]], L('Close enquiry'), send('close'))) : e.stage === 'closed' && h('button', { onclick: guard(() => send('reopen')()) }, L('Open again')), ' ',
          h('button', { onclick: guard(async () => { if (!confirm(L('Delete this enquiry for good? Do this when the person asks for it.'))) return; await api(`/enquiries/${id}/delete`, 'POST', {}); toast(L('Deleted')); await page() }) }, L('Delete'))))))
  }
  return { page }
}
