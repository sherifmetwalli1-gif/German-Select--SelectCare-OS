// Public enquiry form: for people who want an answer before they book.
(() => {
  'use strict'
  const { L, E, h, siteHeader } = UI
  UI.begin(TEXTS)
  const root = document.getElementById('app'), campaign = new URLSearchParams(location.search).get('utm_campaign')
  function show() {
    const TOPIC = [['', L('Please choose')], ['surgery', L('Operation')], ['weight', L('Weight and metabolism')], ['aesthetic', L('Aesthetic treatment')], ['dental', L('Teeth')], ['checkup', L('Check-up')], ['retreat', L('Recovery stay')], ['second_opinion', L('Second opinion')], ['other', L('Something else')]]
    const input = (name, label, o = {}) => h('label', { class: o.wide ? 'wide' : '' }, h('span', {}, label + (o.required ? ' *' : '')),
      o.choices ? h('select', { name }, o.choices.map(([v, t]) => h('option', { value: v }, t))) : h(o.area ? 'textarea' : 'input', { name, type: o.area ? null : o.type || 'text', autocomplete: o.auto || 'off', maxlength: o.max || 120, 'aria-required': o.required && 'true' }))
    const err = h('p', { class: 'err wide', role: 'alert' }), send = h('button', { class: 'main', type: 'submit' }, L('Send enquiry'))
    const form = h('form', { class: 'grid', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ''; send.disabled = true
      try {
        const d = Object.fromEntries(new FormData(form))
        if (!d.name.trim() || !d.topic) throw new Error('Please fill in all required fields.')
        const r = await fetch('/api/enquiries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...d, language: UI.lang(), campaign }) })
        const j = await r.json().catch(() => ({ message: 'Something went wrong. Nothing was saved.' }))
        if (!r.ok) throw new Error(j.message)
        main.replaceChildren(h('section', { class: 'card', tabindex: '-1' }, h('h1', {}, L('Thank you. We have your enquiry.')), h('p', {}, L('Someone from German Select will get in touch with you.')), h('p', { class: 'row' }, h('a', { class: 'button', href: '/' }, L('Home page')), h('a', { class: 'button', href: '/booking' }, L('Book an appointment')))))
        main.firstChild.focus()
      } catch (x) { err.textContent = E(x.message) } finally { send.disabled = false }
    } }, input('name', L('Name'), { required: true, auto: 'name', wide: true }), input('email', L('Email'), { type: 'email', auto: 'email', max: 200 }), input('phone', L('Phone'), { type: 'tel', auto: 'tel', max: 40 }),
    input('topic', L('What is it about?'), { required: true, choices: TOPIC }), input('country', L('Country you live in'), { auto: 'country-name', max: 60 }), input('message', L('Your question'), { area: true, wide: true, max: 2000 }),
    h('p', { class: 'mute wide' }, L('Please give a phone number or an email address. We use your details only to answer you.'), ' ', h('a', { href: '/datenschutz' }, L('Privacy notice'))), err, h('div', { class: 'wide' }, send))
    const main = h('main', { class: 'narrow' }, h('section', { class: 'card' }, h('h1', {}, L('Ask us a question')), h('p', {}, L('Tell us what you are thinking about. You do not need an account.')), form),
      h('p', { class: 'box bad' }, L('In an emergency do not wait here. Call 112 (Germany and Europe), 123 (Egypt) or 998 (UAE).')))
    root.replaceChildren(siteHeader('enquiry', show), main)
  }
  show()
})()
