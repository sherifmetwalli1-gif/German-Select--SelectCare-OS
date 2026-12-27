(() => {
  'use strict'
  const { L, h, toast, languages, copy } = UI
  UI.begin(TEXTS)
  const root = document.getElementById('app'), { categories, symptoms } = MEDISENSE_DATA, byId = new Map(symptoms.map((s) => [s.id, s]))
  const name = (x) => x.names[{ en: 0, de: 1, ar: 2 }[UI.lang()]] || x.names[0]
  // Lives only in this page: closing or reloading it forgets everything.
  const fresh = () => ({ step: 'start', age: '', sex: '', pregnant: '', risks: [], noRisk: false, picked: [], detail: {} })
  let S = fresh()

  const card = (title, ...kids) => h('section', { class: 'card' }, title && h('h2', {}, title), kids)
  const STEPS = ['start', 'person', 'symptoms', 'details', 'result']
  function page(...kids) {
    const n = STEPS.indexOf(S.step), title = h('h1', { tabindex: '-1' }, 'MediSense')
    root.replaceChildren(h('header', { class: 'top' }, h('a', { href: '/' }, h('img', { src: '/static/images/brand/german-select-emblem.png', alt: 'German Select' })),
      h('nav', { class: 'row links', 'aria-label': L('Main') }, h('a', { href: '/medisense', 'aria-current': 'page' }, 'MediSense'), h('a', { href: '/booking' }, L('Book an appointment')), h('a', { href: '/video' }, L('Video consultation'))),
      h('span', { class: 'who' }, languages([['de', 'Deutsch'], ['en', 'English'], ['ar', 'العربية']], show))),
    h('main', { class: 'narrow' }, title, n > 0 && n < 4 && h('p', { class: 'mute' }, L`Step ${n} of 3`), kids))
    document.title = 'MediSense | SelectCare OS'
  }
  const go = (step) => { S.step = step; show(); scrollTo(0, 0); root.querySelector('h1').focus({ preventScroll: true }) }
  const nav = (back, label, next) => h('div', { class: 'row' }, back && h('button', { onclick: () => go(back) }, L('Back')), next && h('button', { class: 'main', onclick: next }, label))
  const phone = (number, text) => h('a', { class: 'button call-now', href: 'tel:' + number }, h('strong', {}, number), ' ', text)
  const numbers = () => h('div', { class: 'row' }, phone('112', L('Germany and Europe')), phone('123', L('Egypt')), phone('998', L('UAE')))
  const help = () => h('div', { class: 'box bad' }, h('p', { class: 'big' }, L('You are not alone. Please talk to someone now.')), h('p', {}, L('If you are in danger or might hurt yourself, call the emergency number.')), numbers(),
    h('p', {}, L('In Germany the Telefonseelsorge listens day and night, free of charge:'), ' ', h('a', { href: 'tel:08001110111' }, '0800 111 0 111'), ', ', h('a', { href: 'tel:116123' }, '116 123')))
  const emergency = () => h('div', { class: 'box bad' }, h('p', { class: 'big' }, L('Get emergency help now')), h('p', {}, L('Call the emergency number, or have someone take you to the nearest emergency department. Do not drive yourself. Stay with other people.')), numbers())

  function start() {
    const flags = [L('Pressure, tightness or strong pain in the chest'), L('Bad trouble breathing, or blue lips'), L('One side of the face or body suddenly weak or numb, or trouble speaking'), L('Unconscious, a seizure, or suddenly confused'), L('Swollen tongue, lips or throat'), L('Heavy bleeding that does not stop, or vomiting blood'), L('Sudden headache, the worst ever')]
    page(h('p', {}, L('Tell us what is wrong. MediSense tells you how soon you should see a doctor, and why.')),
      card(L('Does one of these apply right now?'), h('ul', { class: 'flags' }, flags.map((f) => h('li', {}, f))),
        h('div', { class: 'row' }, h('button', { class: 'danger', onclick: () => page(emergency(), nav('start')) }, L('Yes, one of these')), h('button', { class: 'main', onclick: () => go('person') }, L('No, none of these'))),
        h('p', {}, h('button', { class: 'small', onclick: () => page(help(), nav('start')) }, L('I am thinking about ending my life')))),
      card(null, h('p', { class: 'mute' }, L('MediSense does not make a diagnosis and does not replace a doctor. It follows fixed rules that have not been tested in a clinical study. If you are unsure or feel worse, get medical help, whatever the result says.')), h('p', { class: 'mute' }, L('Your answers stay on this device. Nothing is sent or stored.'))))
  }

  const choice = (title, key, options, after) => h('fieldset', {}, h('legend', {}, title), h('div', { class: 'row' }, options.map(([v, text]) => h('button', { type: 'button', 'aria-pressed': String(S[key] === v), onclick: (e) => { S[key] = v; for (const b of e.target.parentNode.children) b.setAttribute('aria-pressed', String(b === e.target)); after?.() } }, text))))
  function person() {
    const err = h('p', { class: 'err', role: 'alert' }), pregnant = h('div', {})
    const ask = () => pregnant.replaceChildren(...(S.sex && S.sex !== 'male' && +S.age >= 12 && +S.age <= 55 && S.age !== '' ? [choice(L('Are you pregnant, or could you be?'), 'pregnant', [['yes', L('Yes or possibly')], ['no', L('No')]])] : []))
    const RISKS = [['heart', L('Heart disease, or a stroke in the past')], ['diabetes', L('Diabetes')], ['immune', L('Weak immune system, for example chemotherapy or cortisone')], ['thinner', L('Blood thinners')], ['surgery', L('Operation in the last six weeks')]]
    const boxes = RISKS.map(([v, text]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: S.risks.includes(v), onchange: (e) => { S.risks = e.target.checked ? [...S.risks, v] : S.risks.filter((x) => x !== v); if (e.target.checked) { S.noRisk = false; none.checked = false } } }), h('span', {}, text)))
    const none = h('input', { type: 'checkbox', checked: S.noRisk, onchange: (e) => { S.noRisk = e.target.checked; if (S.noRisk) { S.risks = []; for (const b of boxes) b.querySelector('input').checked = false } } })
    page(card(L('About the person who is unwell'), h('label', { class: 'short' }, h('span', {}, L('Age in years')), h('input', { type: 'number', name: 'age', min: 0, max: 120, inputmode: 'numeric', value: S.age, oninput: (e) => { S.age = e.target.value; ask() } })),
      choice(L('Sex'), 'sex', [['female', L('Female')], ['male', L('Male')], ['other', L('Other')]], ask), pregnant),
    card(L('Does any of this apply?'), boxes, h('label', { class: 'check' }, none, h('span', {}, L('None of these')))), err,
    nav('start', L('Continue'), () => {
      const age = Number(S.age)
      if (S.age === '' || !Number.isInteger(age) || age < 0 || age > 120) err.textContent = L('Please enter the age in full years.')
      else if (!S.sex) err.textContent = L('Please choose the sex.')
      else if (pregnant.firstChild && !S.pregnant) err.textContent = L('Please answer the question about pregnancy.')
      else if (!S.risks.length && !S.noRisk) err.textContent = L('Please tick what applies, or "None of these".')
      else { if (!pregnant.firstChild) S.pregnant = ''; S.picked = S.picked.filter((id) => fits(byId.get(id))); return go('symptoms') }
    }))
    ask()
  }

  const fits = (s) => !(s.only && S.sex !== 'other' && s.only !== S.sex)
  function pickSymptoms() {
    const err = h('p', { class: 'err', role: 'alert' }), chosen = h('div', { class: 'row', 'aria-live': 'polite' }), hits = h('div', { class: 'row' }), open = symptoms.filter(fits)
    const toggle = (id) => { if (S.picked.includes(id)) S.picked = S.picked.filter((x) => x !== id); else if (S.picked.length >= 10) return toast(L('Please choose the ten most important ones.')); else S.picked.push(id); draw() }
    const chip = (s) => h('button', { type: 'button', class: 'small chip', 'data-id': s.id, 'aria-pressed': String(S.picked.includes(s.id)), onclick: () => toggle(s.id) }, name(s))
    const draw = () => {
      chosen.replaceChildren(...(S.picked.length ? S.picked.map((id) => h('button', { type: 'button', class: 'small chip', 'aria-pressed': 'true', 'aria-label': L`Remove ${name(byId.get(id))}`, onclick: () => toggle(id) }, name(byId.get(id)) + ' ×')) : [h('span', { class: 'mute' }, L('Nothing chosen yet.'))]))
      for (const b of root.querySelectorAll('.chip[data-id]')) b.setAttribute('aria-pressed', String(S.picked.includes(b.dataset.id)))
    }
    const search = h('input', { type: 'search', name: 'search', autocomplete: 'off', 'aria-label': L('Search symptoms'), placeholder: L('For example: back pain, dizzy, fever'), oninput: (e) => {
      const q = e.target.value.trim(), found = q.length > 1 ? MEDISENSE.find(open, q) : []
      hits.replaceChildren(...(q.length < 2 ? [] : found.length ? found.map(chip) : [h('span', { class: 'mute' }, L('Nothing found. Try another word, or look in the lists below.'))]))
    } })
    page(card(L('What is wrong?'), search, h('div', { class: 'hits' }, hits), h('h3', {}, L('Chosen')), chosen),
      card(L('Or choose by area'), categories.map((c) => { const list = open.filter((s) => s.cat === c.id); return list.length ? h('details', {}, h('summary', {}, name(c)), h('div', { class: 'row' }, list.map(chip))) : '' })), err,
      nav('person', L('Continue'), () => (S.picked.length ? go('details') : (err.textContent = L('Please choose at least one symptom.')))))
    draw()
  }

  const STRENGTH = () => [['1', L('Mild')], ['2', L('Moderate')], ['3', L('Strong')]], SINCE = () => [['today', L('Since today')], ['days', L('A few days')], ['weeks', L('Some weeks')], ['months', L('Months or longer')]]
  function details() {
    const err = h('p', { class: 'err', role: 'alert' })
    const row = (id) => {
      const d = (S.detail[id] ||= { strength: '', since: '', sudden: false, worse: false })
      const pick = (key, title, options) => h('fieldset', {}, h('legend', {}, title), h('div', { class: 'row' }, options.map(([v, text]) => h('button', { type: 'button', class: 'small', 'data-k': key, 'aria-pressed': String(d[key] === v), onclick: (e) => { d[key] = v; for (const b of e.target.parentNode.children) b.setAttribute('aria-pressed', String(b === e.target)) } }, text))))
      const box = (key, text) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: d[key], onchange: (e) => { d[key] = e.target.checked } }), h('span', {}, text))
      return card(name(byId.get(id)), pick('strength', L('How strong?'), STRENGTH()), pick('since', L('Since when?'), SINCE()), box('sudden', L('It started suddenly, within minutes')), box('worse', L('It is getting worse')))
    }
    page(S.picked.map(row), err, nav('symptoms', L('Show result'), () => {
      const open = S.picked.find((id) => !S.detail[id].strength || !S.detail[id].since)
      if (open) return (err.textContent = L`Please say how strong it is and since when: ${name(byId.get(open))}`)
      go('result')
    }))
  }

  const WHY = () => ({
    emergency: L('This can be an emergency'), crisis: L('You need someone to talk to now'), today: L('A doctor should look at this today'), soon: L('A doctor should look at this'), strong: L('You feel this strongly'), strongWorse: L('It is strong and getting worse'), long: L('It has lasted for weeks or longer'), worse: L('It is getting worse'),
    heart: L('Chest pain together with other signs can come from the heart'), chestRisk: L('New chest pain needs an examination at once'), breath: L('Strong or sudden trouble breathing'), clot: L('Together these can be signs of a blood clot'), faintHeart: L('Fainting together with an unusual heartbeat'), suddenPain: L('Sudden, very strong pain'),
    stroke: L('Sudden weakness, numbness, confusion or trouble with balance or sight can be a stroke'), thunder: L('Sudden, very strong headache'), mening: L('Fever with these signs can be an inflammation around the brain'), cauda: L('Back pain with bladder problems can mean that nerves are trapped'), nerveBack: L('Back pain with weakness or numbness'),
    spots: L('Fever with small red or purple spots on the skin'), sepsis: L('Together these can be signs of blood poisoning'), immuneFever: L('Fever with a weak immune system'), feverPlus: L('Fever together with these signs'), allergy: L('Together these can be a severe allergic reaction'), bleed: L('Possible bleeding in the stomach or bowel'), bellyFever: L('Belly pain with fever'), testicle: L('New pain or swelling in a testicle has to be checked within hours'),
    eye: L('Eye problems that can harm your sight'), sugar: L('Your blood sugar may be out of balance'), wound: L('Wounds heal badly with diabetes'), pregnancy: L('These signs need a check during pregnancy'), pregnant: L('You are or could be pregnant'), missed: L('Belly pain and a missed period can be a pregnancy outside the womb'),
    surgery: L('This can be a complication of your operation. Call the clinic that operated on you too'), thinner: L('Bleeding or headache while taking blood thinners'), baby: L('Babies and toddlers should be seen quickly'), frail: L('Illnesses can be more serious at your age or with a weak immune system'),
  })
  const WHO = () => ({ general: L('General practice'), child: L('Children\'s doctor'), eyes: L('Eye doctor'), ent: L('Ear, nose and throat doctor'), bones: L('Orthopaedics'), skin: L('Skin doctor'), mind: L('General practice, psychiatry or psychotherapy'), women: L('Gynaecology'), urology: L('Urology') })
  const TITLES = () => [L('You can wait and watch for now'), L('Make an appointment in the next days'), L('See a doctor today'), L('Get emergency help now')]
  const input = () => ({ age: Number(S.age), sex: S.sex, pregnant: S.pregnant === 'yes', risks: S.risks, symptoms: S.picked.map((id) => ({ id, ...S.detail[id], strength: Number(S.detail[id].strength) })) })

  function result() {
    const p = input(), r = MEDISENSE.run(p), why = WHY(), title = TITLES()[r.level], label = (list, v) => list.find((x) => x[0] === v)[1]
    const RISK = { heart: L('Heart disease, or a stroke in the past'), diabetes: L('Diabetes'), immune: L('Weak immune system, for example chemotherapy or cortisone'), thinner: L('Blood thinners'), surgery: L('Operation in the last six weeks') }
    const lines = S.picked.map((id) => { const d = S.detail[id]; return `${name(byId.get(id))}: ${[label(STRENGTH(), d.strength), label(SINCE(), d.since), d.sudden && L('started suddenly'), d.worse && L('getting worse')].filter(Boolean).join(', ')}` })
    const about = [L`${S.age} years`, { female: L('Female'), male: L('Male'), other: L('Other') }[S.sex], p.pregnant && L('pregnant or possibly pregnant'), ...S.risks.map((x) => RISK[x])].filter(Boolean).join(', ')
    const summary = [L('Summary for the doctor'), about, ...lines.map((x) => '- ' + x), L`MediSense result: ${title}`].join('\n')
    const top = r.crisis ? help() : r.level === 3 ? emergency() : h('div', { class: 'box ' + ['good', 'plain', 'warn'][r.level] }, h('p', { class: 'big' }, title),
      r.level === 2 ? [h('p', {}, L('Call your doctor\'s practice today. If it is closed, use the out-of-hours service. If you feel worse, go to a hospital.')), h('p', {}, L('Out-of-hours service in Germany:'), ' ', h('a', { href: 'tel:116117' }, '116117'))]
        : r.level === 1 ? h('p', {}, L`Who to see: ${WHO()[MEDISENSE.whoToSee(p, (id) => byId.get(id).cat)]}`) : h('p', {}, L('Rest, drink enough and ask a pharmacy if you need something. See a doctor if it is not better in three days.')))
    page(top, r.why.length > 0 && card(L('Why'), h('ul', {}, r.why.map((w) => h('li', {}, why[w.code], w.ids.length > 0 && [': ', h('strong', {}, w.ids.map((id) => name(byId.get(id))).join(', '))])))),
      r.level < 3 && card(L('Get help at once if'), h('ul', {}, [L('you have chest pain or trouble breathing'), L('you faint, become confused, or an arm, a leg or the face becomes weak or numb'), L('the pain becomes very strong'), L('you have a fever and feel very ill'), L('you feel clearly worse, or you are worried')].map((x) => h('li', {}, x))), numbers()),
      card(L('Summary for the doctor'), h('p', {}, about), h('ul', {}, lines.map((x) => h('li', {}, x))), h('div', { class: 'row noprint' }, h('button', { class: 'small', onclick: () => copy(summary) }, L('Copy')), h('button', { class: 'small', onclick: () => print() }, L('Print')),
        r.level < 2 && h('button', { class: 'main', onclick: () => { try { sessionStorage.setItem('medisense', summary) } catch { /* private mode: the booking simply starts empty */ } location.assign('/booking') } }, L('Book an appointment with this summary')))),
      h('p', { class: 'mute' }, L('MediSense does not make a diagnosis and does not replace a doctor. It follows fixed rules that have not been tested in a clinical study. If you are unsure or feel worse, get medical help, whatever the result says.')),
      h('div', { class: 'row noprint' }, h('button', { onclick: () => go('details') }, L('Change answers')), h('button', { onclick: () => { S = fresh(); go('start') } }, L('Start again'))))
  }
  const show = () => ({ start, person, symptoms: pickSymptoms, details, result })[S.step]()
  show()
})()
