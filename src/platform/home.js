(() => {
  'use strict'
  const { L, h, siteHeader } = UI
  UI.begin(TEXTS)
  const root = document.getElementById('app')
  const link = (href, title, text) => h('a', { href }, h('strong', {}, title), h('span', { class: 'mute' }, text))
  function show() {
    root.replaceChildren(siteHeader('home', show), h('section', { class: 'hero' }, h('div', {},
      h('img', { src: '/static/images/brand/german-select-logo.png', alt: 'German Select', width: 1000, height: 410 }),
      h('div', {}, h('h1', {}, L('German doctors. Recovery at the Red Sea.')), h('p', {}, L('Book a consultation, talk to a doctor by video and keep your documents in one place.')),
        h('div', { class: 'row' }, h('a', { class: 'button gold', href: '/booking' }, L('Book an appointment')), h('a', { class: 'button', href: '/video' }, L('Video consultation')))))),
    h('main', {}, h('div', { class: 'ways' },
      h('section', {}, h('h2', {}, L('For your health')),
        link('/account', L('My account'), L('Your appointments and documents, after you sign in.')),
        link('/medisense', 'MediSense', L('Answer a few questions and see how soon you should get help.')),
        link('/calculators', L('Health calculators'), L('BMI, calories and more.')),
        link('/wellness/exercises', L('Exercise and nutrition'), L('Programmes you can read at home.'))),
      h('section', {}, h('h2', {}, L('Plan a treatment')),
        link('/enquiry', L('Ask us a question'), L('Before you decide. No account needed.')),
        link('/doctors', L('Our doctors'), L('Training, languages and fees.')),
        link('/services', L('Treatments and prices'), L('Operations, treatments and check-ups.')),
        link('/packages', L('Care packages'), L('Surgery, stay and follow-up together.')),
        link('/retreats', L('Retreats and hotels'), L('Recovery stays at the Red Sea.')))),
    h('p', { class: 'box bad' }, L('In an emergency do not wait here. Call 112 (Germany and Europe), 123 (Egypt) or 998 (UAE).'), ' ', h('a', { href: 'tel:112' }, L('Call 112')))))
    document.title = 'German Select'
  }
  show()
})()
