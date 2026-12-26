(() => {
  'use strict'
  const root = document.getElementById('app')
  // Everything goes through h(): strings become text nodes, never HTML.
  function h(tag, props, ...kids) {
    const el = document.createElement(tag)
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
      else el.setAttribute(k, v === true ? '' : v)
    }
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid)
    return el
  }
  const toast = (m) => { const t = document.getElementById('toast'); t.textContent = m; t.className = 'on'; setTimeout(() => (t.className = ''), 4000) }
  async function api(path, method = 'GET', body, headers = {}) {
    const r = await fetch('/api' + path, { method, headers: { ...headers, ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }) }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) })
    const j = await r.json().catch(() => ({ message: 'The server did not answer properly.' }))
    if (r.ok) return j.data
    throw Object.assign(new Error(j.message || 'Something went wrong.'), j)
  }
  function form(fields, label, onSubmit) {
    const err = h('p', { class: 'err wide', role: 'alert' }), btn = h('button', { class: 'main', type: 'submit' }, label)
    return h('form', { class: 'grid', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ''; btn.disabled = true
      try { await onSubmit(Object.fromEntries(new FormData(e.target))) } catch (x) { err.textContent = x.message } finally { btn.disabled = false }
    } }, fields.map(([name, text, type, auto]) => h('label', { class: 'wide' }, h('span', {}, text), h('input', { name, type, autocomplete: auto }))), err, h('div', { class: 'wide' }, btn))
  }
  const card = (title, ...kids) => h('section', { class: 'card' }, h('h2', {}, title), kids)
  const page = (...kids) => { root.replaceChildren(h('header', { class: 'top' }, h('a', { href: '/' }, h('img', { src: '/static/images/brand/german-select-emblem.png', alt: 'German Select, home' })), h('strong', {}, 'My account')), h('main', {}, kids)) }

  // Only paths on this site, so a link cannot send people elsewhere after signing in.
  const next = new URLSearchParams(location.search).get('next')
  const goOn = () => (/^\/[a-z][a-z-]*$/.test(next || '') ? location.assign(next) : start())

  const STATUS = { requested: ['Waiting for confirmation', 'warn'], confirmed: ['Confirmed', 'good'], cancelled: ['Cancelled', ''] }
  function booking(b, headers, reload) {
    const [label, cls] = STATUS[b.status]
    const date = new Date(b.date + 'T00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    return h('div', { class: 'item row' }, h('div', {}, h('strong', {}, b.doctorName), h('div', {}, `${date}, ${b.time}`), h('div', { class: 'mute' }, `${b.consultationType === 'onsite' ? 'In person, ' + b.location : 'Video consultation'}, €${b.price}`)),
      h('span', { class: 'push' }, h('span', { class: 'tag ' + cls }, label)),
      b.status !== 'cancelled' && h('button', { class: 'small', onclick: async () => {
        if (!confirm('Cancel this booking?')) return
        try { await api(`/bookings/${b.id}/cancel`, 'POST', {}, headers); toast('Booking cancelled'); await reload() } catch (e) { toast(e.message) }
      } }, 'Cancel booking'))
  }

  function signIn(message) {
    page(message && h('p', { class: 'box warn' }, message), h('div', { class: 'two' },
      card('Sign in', form([['email', 'Email', 'email', 'username'], ['password', 'Password', 'password', 'current-password']], 'Sign in', async (d) => { await api('/account/login', 'POST', d); await goOn() })),
      card('Create an account', form([['name', 'Full name', 'text', 'name'], ['email', 'Email', 'email', 'username'], ['phone', 'Phone (optional)', 'tel', 'tel'], ['password', 'Password (at least 12 characters)', 'password', 'new-password']], 'Create account', async (d) => { await api('/account/register', 'POST', d); await goOn() }))))
  }

  /** A guest opens one booking with the private link from the confirmation page. The part after # never reaches a server log. */
  async function guest(id, code) {
    const headers = { 'X-Booking-Code': code }, reload = () => guest(id, code)
    try { page(card('Your booking', booking(await api('/bookings/' + id, 'GET', null, headers), headers, reload)), h('p', { class: 'mute' }, 'Anyone who has this link can see and cancel this booking.')) } catch (e) { page(card('Your booking', h('p', {}, e.message))) }
  }

  async function start() {
    const link = /^#booking=([\w-]+)\.(\w+)$/.exec(location.hash)
    if (link) return guest(link[1], link[2])
    let me
    try { me = await api('/account/me') } catch (e) {
      return e.error === 'signed_out' ? signIn(next === '/instant-doctor' ? 'Please sign in or create an account, so that the doctor knows who you are.' : '') : page(card('Not available', h('p', {}, e.message)))
    }
    page(card('Hello ' + me.name, h('p', { class: 'mute' }, [me.email, me.phone].filter(Boolean).join(', ')),
      h('div', { class: 'row' }, h('a', { href: '/booking' }, 'Book an appointment'), h('a', { href: '/instant-doctor' }, 'Talk to a doctor by video'),
        h('button', { class: 'push', onclick: async () => { await api('/account/logout', 'POST').catch(() => {}); signIn('You are signed out.') } }, 'Sign out'))),
    card('My bookings', me.bookings.length ? me.bookings.map((b) => booking(b, {}, start)) : h('p', { class: 'mute' }, 'No bookings yet. Bookings you make while signed in appear here.')),
    card('Change password', form([['current', 'Current password', 'password', 'current-password'], ['next', 'New password (at least 12 characters)', 'password', 'new-password']], 'Change password', async (d) => { await api('/account/password', 'POST', d); toast('Password changed'); await start() })))
  }
  window.addEventListener('hashchange', start)
  start()
})()
