(() => {
  'use strict'
  const { L, h, languages } = UI
  /** The header of every patient page. `which` marks the current one. */
  UI.siteHeader = (which, onLanguage) => h('header', { class: 'top site' }, h('a', { href: '/' }, h('img', { src: '/static/images/brand/german-select-emblem.png', alt: 'German Select' })),
    h('nav', { class: 'row links', 'aria-label': L('Main') }, [['booking', '/booking', L('Book an appointment')], ['video', '/video', L('Video consultation')], ['medisense', '/medisense', 'MediSense'], ['account', '/account', L('My account')]]
      .map(([id, href, text]) => h('a', { href, 'aria-current': which === id ? 'page' : null }, text))),
    h('span', { class: 'who' }, languages([['de', 'Deutsch'], ['en', 'English'], ['ar', 'العربية']], onLanguage)))
})()
