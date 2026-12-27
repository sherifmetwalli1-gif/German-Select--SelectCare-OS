// MediSense urgency rules. Runs in the patient's browser, nothing is sent anywhere.
// It answers one question only: how soon should someone look at this? It never names an illness.
// A doctor has to check these rules before patients use them, see docs/MEDISENSE.md.
const MEDISENSE = (() => {
  'use strict'
  const list = (s) => s.trim().split(/\s+/)
  // Levels: 3 emergency, 2 today, 1 in the next days, 0 watch it. Symptoms in none of these lists count as 1.
  const EMERGENCY = list(`shortness-breath-rest gasping stridor blue-lips-fingers chest-pain-cardiac chest-pain-pressure vomiting-blood seizure speech-difficulty speech-slurred
    numbness-face vision-loss-sudden anaphylaxis swelling-lips-tongue throat-tightness suicidal-thoughts self-harm inability-urinate`)
  const TODAY = list(`high-fever confusion fainting chest-pain chest-pain-sharp chest-pain-breathing shortness-breath difficulty-breathing rapid-breathing wheezing cough-blood vomiting-persistent
    diarrhea-bloody blood-stool black-stool abdominal-pain-severe abdominal-pain-right-lower jaundice yellow-eyes dehydration headache-severe eye-pain-severe double-vision hearing-loss-sudden
    nosebleed-severe leg-swelling-one petechiae coordination-loss testicular-pain testicular-swelling pelvic-pain-severe blood-urine drug-reaction swelling-face allergic-reaction flank-pain
    depression-severe hopelessness flashes-light`)
  const WATCH = list(`fever low-grade-fever fatigue malaise chills feeling-hot feeling-cold headache headache-tension dizziness runny-nose stuffy-nose sneezing post-nasal-drip sinus-pressure sore-throat
    hoarse-voice loss-smell loss-taste ear-fullness cough cough-dry cough-productive nausea vomiting diarrhea constipation bloating gas heartburn indigestion appetite-change loss-appetite
    back-pain back-pain-lower neck-pain muscle-pain muscle-cramps muscle-twitching joint-stiffness dry-skin itching dry-eyes watery-eyes itchy-eyes seasonal-allergies insomnia irritability
    excessive-sweating cold-extremities painful-periods nosebleed`)
  // Long-standing problems of these kinds are no longer a case for the ambulance, but still for a doctor today.
  const LESS_WHEN_OLD = list('speech-difficulty speech-slurred numbness-face vision-loss-sudden')
  const CHEST = list('chest-pain chest-pain-sharp chest-pain-pressure chest-pain-breathing chest-pain-cardiac'), FEVER = list('fever high-fever low-grade-fever chills')
  const BREATH = list('shortness-breath shortness-breath-rest shortness-breath-exertion difficulty-breathing rapid-breathing gasping wheezing')
  const FAINT = list('fainting near-fainting'), BELLY = list('abdominal-pain abdominal-pain-severe abdominal-pain-right-lower pelvic-pain pelvic-pain-severe')
  const HEAD = list('headache headache-severe headache-tension migraine migraine-with-aura cluster-headache'), LIMBS = list('numbness-limbs tingling muscle-weakness weakness')

  const base = (id) => (EMERGENCY.includes(id) ? 3 : TODAY.includes(id) ? 2 : WATCH.includes(id) ? 0 : 1)

  /**
   * p: { age, sex: 'female'|'male'|'other', pregnant, risks: ['heart','diabetes','immune','thinner','surgery'],
   *      symptoms: [{ id, strength: 1|2|3, since: 'today'|'days'|'weeks'|'months', sudden, worse }] }
   * Returns the level and every reason that led to it, the most urgent first.
   */
  function run(p) {
    const got = new Map(p.symptoms.map((s) => [s.id, s])), risk = (r) => p.risks.includes(r), reasons = []
    const of = (...groups) => groups.flat().filter((id) => got.has(id)), has = (...groups) => of(...groups).length > 0
    const some = (ids, test) => of(ids).some((id) => test(got.get(id)))
    const recent = (s) => s.since === 'today' || s.since === 'days', strong = (s) => s.strength === 3
    const add = (level, code, ...groups) => reasons.push({ level, code, ids: [...new Set(of(...groups))] })

    for (const s of p.symptoms) {
      const b = base(s.id)
      if (b === 3) add(LESS_WHEN_OLD.includes(s.id) && !recent(s) ? 2 : 3, ['suicidal-thoughts', 'self-harm'].includes(s.id) ? 'crisis' : LESS_WHEN_OLD.includes(s.id) && !recent(s) ? 'today' : 'emergency', [s.id])
      else if (b === 2) add(2, 'today', [s.id])
      else if (b === 1) add(strong(s) && recent(s) && s.worse ? 2 : 1, strong(s) && recent(s) && s.worse ? 'strongWorse' : 'soon', [s.id])
      else if (strong(s)) add(recent(s) && s.worse ? 2 : 1, recent(s) && s.worse ? 'strongWorse' : 'strong', [s.id])
      else if (!recent(s)) add(1, 'long', [s.id])
      else if (s.worse) add(1, 'worse', [s.id])
    }

    // Heart and lungs
    if (has(CHEST) && has(BREATH, FAINT, list('excessive-sweating nausea vomiting palpitations irregular-heartbeat rapid-heartbeat lightheadedness shoulder-pain neck-pain back-pain-upper'))) add(3, 'heart', CHEST, BREATH, FAINT, list('excessive-sweating nausea vomiting palpitations irregular-heartbeat rapid-heartbeat lightheadedness shoulder-pain neck-pain back-pain-upper'))
    if (some(CHEST, (s) => recent(s) && (strong(s) || p.age >= 40 || risk('heart') || risk('diabetes')))) add(3, 'chestRisk', CHEST)
    if (some(list('shortness-breath difficulty-breathing rapid-breathing wheezing'), (s) => strong(s) || (s.sudden && recent(s)))) add(3, 'breath', BREATH)
    if (has(list('leg-swelling-one cough-blood')) && has(BREATH, CHEST)) add(3, 'clot', list('leg-swelling-one cough-blood'), BREATH, CHEST)
    if (has(FAINT) && has(list('palpitations rapid-heartbeat slow-heartbeat irregular-heartbeat heart-racing-rest'))) add(3, 'faintHeart', FAINT, list('palpitations rapid-heartbeat slow-heartbeat irregular-heartbeat heart-racing-rest'))
    if (some(['back-pain-upper'], (s) => s.sudden && strong(s) && recent(s))) add(3, 'suddenPain', ['back-pain-upper'])
    // Brain and nerves
    const nerve = list('numbness-limbs muscle-weakness balance-problems coordination-loss double-vision confusion')
    if (some(nerve, (s) => s.sudden && recent(s)) || some(['confusion'], recent)) add(3, 'stroke', nerve)
    if (some(HEAD, (s) => s.sudden && strong(s) && recent(s))) add(3, 'thunder', HEAD)
    if (has(['neck-stiffness'], HEAD) && has(FEVER) && has(['neck-stiffness'], list('confusion light-sensitivity petechiae seizure')) ) add(3, 'mening', FEVER, HEAD, list('neck-stiffness confusion light-sensitivity petechiae'))
    if (has(['back-pain', 'back-pain-lower', 'back-pain-radiating']) && has(list('incontinence difficulty-urinating inability-urinate'))) add(3, 'cauda', list('back-pain back-pain-lower back-pain-radiating incontinence difficulty-urinating inability-urinate'))
    if (has(['back-pain', 'back-pain-lower', 'back-pain-radiating']) && has(LIMBS)) add(2, 'nerveBack', list('back-pain back-pain-lower back-pain-radiating'), LIMBS)
    // Infection
    if (has(FEVER) && has(['petechiae'])) add(3, 'spots', FEVER, ['petechiae'])
    if (has(FEVER) && has(list('confusion rapid-breathing shortness-breath difficulty-breathing blue-lips-fingers fainting'))) add(3, 'sepsis', FEVER, list('confusion rapid-breathing shortness-breath difficulty-breathing blue-lips-fingers fainting'))
    if (has(FEVER) && risk('immune')) add(3, 'immuneFever', FEVER)
    if (has(FEVER) && has(list('joint-swelling joint-redness rash rash-spreading skin-swelling skin-warmth wound-not-healing back-pain painful-urination difficulty-swallowing sore-throat-severe'))) add(2, 'feverPlus', FEVER, list('joint-swelling joint-redness rash rash-spreading skin-swelling skin-warmth wound-not-healing back-pain painful-urination difficulty-swallowing sore-throat-severe'))
    // Allergy
    const allergy = list('hives swelling-face allergic-reaction food-allergy-symptoms drug-reaction itching-severe')
    if (has(allergy) && has(BREATH, FAINT, list('throat-tightness swelling-lips-tongue vomiting lightheadedness difficulty-swallowing'))) add(3, 'allergy', allergy, BREATH, FAINT, list('throat-tightness swelling-lips-tongue vomiting lightheadedness difficulty-swallowing'))
    if (some(['swelling-face'], (s) => s.sudden && s.since === 'today')) add(3, 'allergy', ['swelling-face'])
    // Belly, urine, men
    if (some(BELLY, (s) => s.sudden && strong(s) && recent(s))) add(3, 'suddenPain', BELLY)
    if (has(['black-stool', 'blood-stool', 'diarrhea-bloody']) && (has(FAINT, list('dizziness lightheadedness weakness rapid-heartbeat')) || risk('thinner'))) add(3, 'bleed', list('black-stool blood-stool diarrhea-bloody dizziness lightheadedness weakness rapid-heartbeat'), FAINT)
    if (has(BELLY) && has(FEVER)) add(2, 'bellyFever', BELLY, FEVER)
    if (some(['testicular-pain', 'testicular-swelling'], (s) => recent(s) && (s.sudden || strong(s)))) add(3, 'testicle', ['testicular-pain', 'testicular-swelling'])
    // Eyes
    if (has(['eye-pain', 'eye-pain-severe', 'red-eyes']) && has(list('blurred-vision vision-loss-sudden light-sensitivity'))) add(2, 'eye', list('eye-pain eye-pain-severe red-eyes blurred-vision vision-loss-sudden light-sensitivity'))
    if (some(['floaters'], (s) => s.sudden && recent(s))) add(2, 'eye', ['floaters'])
    // Diabetes
    if ((risk('diabetes') || has(['weight-loss-unexplained'])) && has(['thirst-excessive', 'frequent-urination', 'increased-urination'])) {
      const bad = has(list('vomiting vomiting-persistent confusion rapid-breathing severe-fatigue abdominal-pain abdominal-pain-severe'))
      add(bad ? 3 : 2, 'sugar', list('thirst-excessive frequent-urination increased-urination weight-loss-unexplained vomiting vomiting-persistent confusion rapid-breathing severe-fatigue abdominal-pain abdominal-pain-severe'))
    }
    if (risk('diabetes') && has(['skin-ulcer', 'wound-not-healing'])) add(2, 'wound', ['skin-ulcer', 'wound-not-healing'])
    // Pregnancy
    if (p.pregnant) {
      const alarm = list('headache-severe blurred-vision flashes-light double-vision swelling-face')
      if (has(['vaginal-bleeding-abnormal', 'heavy-periods']) && has(BELLY)) add(3, 'pregnancy', ['vaginal-bleeding-abnormal', 'heavy-periods'], BELLY)
      if (some(BELLY, strong)) add(3, 'pregnancy', BELLY)
      if (has(alarm)) add(3, 'pregnancy', alarm)
      if (has(BELLY, list('vaginal-bleeding-abnormal heavy-periods leg-swelling painful-urination vomiting-persistent'), FEVER)) add(2, 'pregnancy', BELLY, list('vaginal-bleeding-abnormal heavy-periods leg-swelling painful-urination vomiting-persistent'), FEVER)
      if (p.symptoms.length) add(1, 'pregnant')
    }
    if (p.sex !== 'male' && has(['missed-period']) && has(BELLY)) add(some(BELLY, strong) || has(FAINT, ['pelvic-pain-severe', 'abdominal-pain-severe']) ? 3 : 2, 'missed', ['missed-period'], BELLY, FAINT)
    // After an operation in the last six weeks, blood thinners, age
    if (risk('surgery')) {
      if (has(BREATH, CHEST)) add(3, 'surgery', BREATH, CHEST)
      if (has(FEVER, list('leg-swelling leg-swelling-one skin-warmth skin-swelling wound-not-healing rash-painful pelvic-pain abdominal-pain vomiting'))) add(2, 'surgery', FEVER, list('leg-swelling leg-swelling-one skin-warmth skin-swelling wound-not-healing rash-painful pelvic-pain abdominal-pain vomiting'))
    }
    if (risk('thinner') && has(HEAD, list('nosebleed nosebleed-severe blood-urine bruising'))) add(some(HEAD, (s) => recent(s) && s.sudden) || has(['nosebleed-severe']) ? 3 : 2, 'thinner', HEAD, list('nosebleed nosebleed-severe blood-urine bruising'))
    if (p.age < 1 && has(FEVER)) add(3, 'baby', FEVER)
    if (p.age < 2) add(2, 'baby')
    if ((p.age >= 75 || risk('immune')) && p.symptoms.length) add(1, 'frail')

    reasons.sort((a, b) => b.level - a.level)
    const level = reasons[0]?.level ?? 0
    // Only what led to this level, each reason once.
    const why = [], seen = new Map()
    for (const r of reasons.filter((x) => x.level === level)) {
      if (seen.has(r.code)) { const w = seen.get(r.code); w.ids = [...new Set([...w.ids, ...r.ids])] } else { const w = { code: r.code, ids: r.ids }; seen.set(r.code, w); why.push(w) }
    }
    return { level, crisis: reasons.some((r) => r.code === 'crisis'), why }
  }

  /** Who to see when it is not urgent, taken from the kind of symptom that comes up most. */
  function whoToSee(p, categoryOf) {
    const count = {}
    for (const s of p.symptoms) { const c = categoryOf(s.id); count[c] = (count[c] || 0) + s.strength }
    const [top] = Object.entries(count).sort((a, b) => b[1] - a[1])[0] || ['general']
    if (p.age < 16) return 'child'
    return { eyes: 'eyes', ent: 'ent', musculoskeletal: 'bones', skin: 'skin', mental: 'mind', reproductive: p.sex === 'male' ? 'urology' : p.sex === 'female' ? 'women' : 'general' }[top] || 'general'
  }

  // --- Finding symptoms in the patient's own words ---
  const plain = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u0652]/g, '').replace(/ß/g, 'ss').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  /** Everyday words the symptom list does not contain. */
  const WORDS = {
    'luftnot atemnot kurzatmig ضيق': 'shortness-breath difficulty-breathing shortness-breath-exertion', 'herzrasen herzklopfen herzstolpern خفقان': 'palpitations rapid-heartbeat irregular-heartbeat', 'brustschmerz brustenge engegefuhl herzschmerz صدر': 'chest-pain chest-pain-pressure chest-pain-breathing',
    'bauchweh bauchschmerz magenschmerz unterbauch بطن معده': 'abdominal-pain abdominal-pain-severe abdominal-pain-right-lower indigestion', 'halsweh halsschmerz حلق': 'sore-throat sore-throat-severe difficulty-swallowing', 'ohrenschmerz ohrenweh اذن': 'ear-pain', 'schnupfen erkaltung grippe cold flu زكام': 'runny-nose stuffy-nose sore-throat cough fever', 'kopfweh migrane': 'headache headache-severe migraine',
    'brechen ubergeben erbrechen': 'vomiting vomiting-persistent vomiting-blood', 'dunnpfiff durchfall': 'diarrhea diarrhea-bloody', 'verstopft verstopfung': 'constipation', 'blasenentzundung brennen wasserlassen pinkeln': 'painful-urination frequent-urination', 'hexenschuss kreuzschmerz ruckenschmerz ischias ظهر': 'back-pain-lower back-pain back-pain-radiating', 'schlaflos schlafprobleme': 'insomnia',
    'ausschlag pickel': 'rash rash-spreading hives', 'juckreiz juckt': 'itching itching-severe', 'ohnmacht ohnmachtig umgekippt اغماء': 'fainting near-fainting', 'schlapp mude abgeschlagen تعبان': 'fatigue severe-fatigue weakness', 'traurig niedergeschlagen hoffnungslos حزين': 'depression depression-severe hopelessness', 'suizid umbringen selbstmord انتحار suicide': 'suicidal-thoughts self-harm',
    'gelahmt lahmung taub kribbeln تنميل': 'numbness-limbs numbness-face tingling muscle-weakness', 'lallen sprachstorung': 'speech-slurred speech-difficulty', 'angst panik قلق': 'anxiety panic-attacks', 'knieschmerz knie ركبه': 'knee-pain', 'huftschmerz hufte': 'hip-pain', 'schulter كتف': 'shoulder-pain', 'nasenbluten نزيف': 'nosebleed nosebleed-severe', 'zunge lippe geschwollen': 'swelling-lips-tongue swelling-face',
    'hoden خصيه': 'testicular-pain testicular-swelling', 'husten كحه': 'cough cough-dry cough-productive cough-blood', 'fieber temperatur حراره سخونه': 'fever high-fever', 'schwindel schwindlig دوخه': 'dizziness vertigo',
  }
  const EXTRA = {}
  for (const [words, ids] of Object.entries(WORDS)) for (const id of list(ids)) (EXTRA[id] ||= []).push(...list(words))
  const FILLER = new Set(list('ich habe hab mein meine mir im in am an und oder seit sehr weh tut schmerz schmerzen the my i have a an and or in of is with hurts hurt pain ache since very feel feeling عندي في من الم'))
  function find(symptoms, query) {
    const all = plain(query).split(' ').filter((w) => w.length > 1), words = all.filter((w) => !FILLER.has(w))
    const use = words.length ? words : all.filter((w) => w.length > 3)
    if (!use.length) return []
    return symptoms.map((s) => {
      const names = plain(s.names.join(' ')).split(' '), more = [...s.keys.flatMap((k) => plain(k).split(' ')), ...(EXTRA[s.id] || [])]
      const score = use.reduce((sum, w) => sum + (names.some((n) => n === w) ? 5 : names.some((n) => n.startsWith(w) || (w.length > 4 && n.includes(w))) ? 4 : more.some((n) => n === w || (w.length > 2 && n.startsWith(w)) || (n.length > 4 && w.startsWith(n))) ? 3 : 0), 0)
      return { s, score }
    }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.s.names[0].length - b.s.names[0].length).slice(0, 12).map((x) => x.s)
  }
  return { run, find, whoToSee, base, lists: { EMERGENCY, TODAY, WATCH }, words: Object.values(WORDS).flatMap(list) }
})()
