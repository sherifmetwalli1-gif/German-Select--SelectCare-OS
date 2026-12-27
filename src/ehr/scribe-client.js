/**
 * Writing aid for notes. Sorting works by the rules below, in this page, without any service.
 * Recording and sorting by a service appear only if the server has them set up and the clinic switched them on.
 * The browser's own speech recognition is not used: it would send the sound to the maker of the browser.
 */
const SCRIBE = (() => {
  'use strict'
  const { L, E, h, toast } = UI

  // --- Rules -------------------------------------------------------------------------------
  // Same keys as NOTE_SECTIONS in scribe-check.ts. Functions, because the language is chosen later.
  const SECTIONS = {
    consultation: { complaint: () => L('Presenting complaint'), history: () => L('Medical history'), medication: () => L('Current medication'), findings: () => L('Findings'), assessment: () => L('Assessment'), plan: () => L('Plan and follow-up') },
    progress: { history: () => L('Subjective'), findings: () => L('Objective'), assessment: () => L('Assessment'), plan: () => L('Plan and follow-up') },
    operative: { indication: () => L('Indication'), procedure: () => L('Procedure performed'), team: () => L('Team'), anaesthesia: () => L('Anaesthesia'), findings: () => L('Findings'), technique: () => L('Technique'), implants: () => L('Implants and batches'), complications: () => L('Blood loss and complications'), plan: () => L('Post-operative orders') },
    nursing: { situation: () => L('Situation'), findings: () => L('Observation'), care: () => L('Care given'), handover: () => L('Handover') },
    discharge: { assessment: () => L('Discharge diagnosis'), course: () => L('Procedure and course'), medication: () => L('Medication at discharge'), advice: () => L('Wound and activity advice'), warning: () => L('Warning signs and who to call'), travel: () => L('Flight and travel advice'), plan: () => L('Aftercare') },
  }
  const OTHER = 'other', labelOf = (type, key) => (key === OTHER ? L('Not assigned') : SECTIONS[type][key]())

  /** Headings that only repeat the name of the section, and headings that say more and therefore stay in the text. */
  const HEADINGS = {
    complaint: ['Aktuelle Beschwerden|Beschwerden|Presenting complaint|Chief complaint', 'Vorstellungsgrund|Konsultationsgrund|Hauptbeschwerde|Leitsymptom|Reason for visit'],
    history: ['Anamnese|Subjektiv|Medical history|History|Subjective', 'Aktuelle Anamnese|Eigenanamnese|Familienanamnese|Sozialanamnese|Medikamentenanamnese|Reiseanamnese|Vegetative Anamnese|Vorerkrankungen|Vorgeschichte|Voroperationen|Allergien|Allergie|Noxen|Past medical history|Family history|Social history|Allergies|Past surgical history'],
    medication: ['Aktuelle Medikation|Medikation|Current medication|Medication|Entlassmedikation|Medication at discharge', 'Dauermedikation|Medikamente|Bedarfsmedikation|Vormedikation|Medications'],
    findings: ['Befund|Befunde|Objektiv|Untersuchung|Findings|Examination|Objective|Beobachtung|Observation', 'Untersuchungsbefund|Körperliche Untersuchung|Körperlicher Untersuchungsbefund|Status|Lokalbefund|Vitalzeichen|Vitalwerte|Vitalparameter|Labor|Laborwerte|EKG|Echo|Sonographie|Sonografie|Ultraschall|Röntgen|CT|MRT|Physical examination|Vital signs|Vitals|Laboratory|Labs|Imaging|ECG|Ultrasound|X-ray'],
    assessment: ['Beurteilung|Assessment|Einschätzung', 'Diagnose|Diagnosen|Verdachtsdiagnose|Verdachtsdiagnosen|Arbeitsdiagnose|Differentialdiagnose|Differenzialdiagnose|Differentialdiagnosen|Differenzialdiagnosen|Bewertung|Zusammenfassung|Diagnosis|Diagnoses|Impression|Differential diagnosis|Entlassdiagnose'],
    plan: ['Procedere|Prozedere|Plan|Postoperative Anordnungen|Post-operative orders|Nachsorge|Aftercare|Plan and follow-up', 'Weiteres Vorgehen|Vorgehen|Therapie|Therapieplan|Therapieempfehlung|Empfehlung|Empfehlungen|Maßnahmen|Kontrolle|Wiedervorstellung|Treatment|Recommendation|Recommendations|Follow-up|Next steps'],
    indication: ['Indikation|Indication', ''], procedure: ['Eingriff|Durchgeführter Eingriff|Procedure performed|Procedure', 'Operation'], team: ['Team', 'Operateur|OP-Team|Surgeon'], anaesthesia: ['Anästhesie|Anaesthesia|Anesthesia', 'Narkose'],
    technique: ['Operationstechnik|OP-Technik|Technique', 'Operationsverlauf|OP-Verlauf'], implants: ['Implantate und Chargen|Implantate|Implants and batches|Implants', ''], complications: ['Blutverlust und Komplikationen|Blood loss and complications', 'Blutverlust|Komplikationen|Blood loss|Complications'],
    situation: ['Situation', ''], care: ['Pflegemaßnahmen|Care given', 'Pflege|Wundversorgung'], handover: ['Übergabe|Handover', ''], course: ['Eingriff und Verlauf|Procedure and course', 'Verlauf|Course'],
    advice: ['Wundpflege und Belastung|Wound and activity advice', 'Wundpflege|Belastung'], warning: ['Warnzeichen und Ansprechpartner|Warning signs and who to call', 'Warnzeichen|Warning signs'], travel: ['Flug- und Reiseempfehlung|Flight and travel advice', 'Reiseempfehlung'],
  }
  /** Where a heading goes if this kind of note has no such section. Its wording then stays in the text. */
  const INSTEAD = { complaint: 'history', medication: 'history', course: 'history' }
  const NAMES = new Map()
  for (const [key, [pure, more]] of Object.entries(HEADINGS)) { for (const n of pure.split('|')) NAMES.set(n.toLowerCase(), { key, keep: false }); for (const n of more.split('|')) if (n) NAMES.set(n.toLowerCase(), { key, keep: true }) }
  const ANY = [...NAMES.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/ /g, '\\s+')).join('|')
  // At the start of a line or sentence, followed by a colon (typed or spoken), or standing alone.
  const HEAD = new RegExp(`(^[\\s>*#•–-]*(?:\\d{1,2}[.)]\\s+)?[*_]*|(?<=[.!?;,)]\\s+)|(?<=\\s)(?=(?:${ANY})\\s+(?:doppelpunkt|colon)(?![\\p{L}])))(${ANY})(\\s*\\([^()\\n]{1,60}\\))?(?:[*_]*\\s*:[*_]*|\\s+(?:doppelpunkt|colon)(?![\\p{L}])[:.,]?|[*_]*\\s*$|\\.(?=\\s|$))\\s*`, 'giu')
  /** "Befund Rachen gerötet": a heading written without a colon. The word stays in the text, in case it was meant as a sentence. */
  const BARE = /^\s*(Anamnese|Befund|Beurteilung|Diagnose|Procedere|Prozedere|Therapie)\s+(?!(?:ist|sind|war|waren|wird|wurde|mit|bei|ohne|nach|vom|von|zur|zum|der|des|die|und|oder|ergibt|ergab|siehe|erhoben|besprochen)(?![\p{L}]))(?=\S)/iu
  const SOAP = { S: 'history', O: 'findings', A: 'assessment', P: 'plan' }
  /** Blocks put in by a button. They stay together whatever they contain. */
  const BLOCK = { findings: ['Vitalwerte', 'Vital signs'], history: ['Fragebogen', 'Questionnaire', 'Letzte Notiz', 'Last note'] }
  const blockOf = (line) => Object.keys(BLOCK).find((k) => BLOCK[k].some((n) => line.startsWith(n + ' (') && line.includes('):')))

  // Only for sentences without any heading above them, and only if exactly one section fits best.
  const CUES = {
    complaint: [/klagt? über/i, /stellt sich (?:\S+ ){0,6}vor/i, /kommt (?:heute |wegen |mit |zur )/i, /beschwerden/i, /zur kontrolle nach/i, /zufrieden/i, /hat (?:noch |keine )/i, /schmerz(?:en)? (?:in|im|am|seit)/i, /seit (?:\S+ ){1,3}(?:tag|woche|monat|jahr|stunde|gestern)/i, /complain/i, /presents? with/i, /\bsince\b/i],
    history: [/vorerkrankung/i, /bekannte[rsn]? /i, /voroperation/i, /\bz\.\s?n\./i, /zustand nach/i, /kein(?:e|en)? (?:trauma|sturz|fieber|husten|übelkeit|erbrechen|lähmung|vorerkrankung|auslandsaufenthalt)/i, /allergi/i, /rauch/i, /nikotin/i, /alkohol/i, /\b(?:vater|mutter|bruder|schwester)\b/i, /(?:beruf|arbeitet als)/i, /history of/i, /smok/i, /\b(?:father|mother|brother|sister)\b/i],
    medication: [/\b(?:nimmt|einnahme|dauermedikation|eingenommen)\b/i, /\b\d+[\d,.]*\s?(?:mg|µg|mcg|ie|i\.e\.)(?![\p{L}])/iu, /\b\d-\d-\d(?:-\d)?\b/, /\b(?:tablette|tabletten)\b/i, /\btakes\b/i],
    findings: [/auskult/i, /palp/i, /druckschmerz|druckdolent/i, /\brr\b/i, /\bblutdruck\b/i, /\bpuls\b/i, /herzfrequenz/i, /\btemperatur\b/i, /\babdomen\b/i, /\bpulmo\b|\blunge frei\b|vesikulär/i, /\bcor\b|herztöne/i, /reizlos/i, /unauffällig/i, /\bckr?p\b|\bcrp\b|leukozyten|hämoglobin/i, /\bekg\b|sonogra|röntgen/i, /rötung|gerötet|schwellung|geschwollen/i, /lasègue|reflexe|seitengleich|hämatom/i, /on examination/i, /tender/i, /blood pressure/i, /heart rate/i, /\bclear lungs?\b|\blungs? clear\b/i, /mmhg/i],
    assessment: [/\bv\.\s?a\./i, /verdacht auf/i, /am ehesten/i, /\bDD\b/, /heilungsverlauf/i, /vereinbar mit/i, /ausschluss|ausgeschlossen/i, /differ?en[tz]ialdiagnos/i, /diagnose/i, /kein anhalt für/i, /most likely/i, /consistent with/i, /suspect/i, /diagnos/i],
    plan: [/wiedervorstellung/i, /kontrolle (?:in|am|bei)/i, /für \d+ (?:tag|woche|monat)/i, /notaufnahme/i, /überweis/i, /empfehl|empfohlen/i, /verordn|verschr|rezept/i, /\b(?:beginn|beginnen|ansetzen|absetzen|erhöhen|reduzieren)\b/i, /krankschreib|arbeitsunfähig/i, /\bggf\./i, /\b(?:termin|laborkontrolle|blutabnahme)\b/i, /bei (?:verschlechterung|fieber|bedarf)/i, /follow[- ]up/i, /\brefer/i, /recommend/i, /prescrib/i, /return if/i],
  }
  const SHORT = /(?:^|[\s(])(?:\p{L}|\p{L}\.\s?\p{L}|pat|ca|bzw|ggf|dr|prof|re|li|bds|tgl|evtl|inkl|max|min|mind|nr|str|tbl|vgl|sog|usw|etc|approx|vs|no)\.$/iu
  function sentences(line) {
    const out = []
    let from = 0
    for (const m of line.matchAll(/[.!?]+(?=\s)\s+/g)) { const end = m.index + m[0].length; if (SHORT.test(line.slice(from, end).trim())) continue; out.push(line.slice(from, end)); from = end }
    if (from < line.length) out.push(line.slice(from))
    return out
  }
  const letters = (s) => (s.match(/[\p{L}\p{N}]+/gu) || [])
  /** Sorts free text into the sections of a note. Whatever fits nowhere comes back under "other". */
  function sort(text, type) {
    const has = SECTIONS[type], out = {}, dropped = [], lines = String(text).replace(/\r\n?/g, '\n').split('\n')
    const soap = lines.filter((l) => /^\s*[SOAP]\s*:/.test(l)).map((l) => l.trim()[0]), isSoap = new Set(soap).size >= 3
    const place = (key) => (key in has ? key : INSTEAD[key] in has ? INSTEAD[key] : OTHER)
    let main = null, now = null, block = null, lastLine = {}
    const put = (key, part, line) => { const t = part.trim(); if (!t) return; const k = key || OTHER; out[k] = out[k] ? out[k] + (lastLine[k] === line ? ' ' : '\n') + t : t; lastLine[k] = line }
    const guess = (part, line) => {
      for (const s of sentences(part)) {
        const score = {}
        for (const [k, list] of Object.entries(CUES)) { const n = list.filter((re) => re.test(s)).length; if (n && place(k) !== OTHER) score[place(k)] = (score[place(k)] || 0) + n }
        const [a, b] = Object.entries(score).sort((x, y) => y[1] - x[1])
        put(a && (!b || a[1] > b[1]) ? a[0] : OTHER, s, line)
      }
    }
    const body = (part, line) => (now ? put(now, part, line) : guess(part, line))
    lines.forEach((line, i) => {
      if (!line.trim()) { block = null; now = main; return } // a heading such as "Labor:" ends with its paragraph
      if (!block) { const b = blockOf(line.trim()); if (b) block = place(b) }
      if (block) return put(block, line, i)
      const s = isSoap && /^(\s*([SOAP])\s*:\s*)(.*)$/.exec(line)
      if (s) { now = main = place(SOAP[s[2]]); dropped.push(s[2]); return put(now, s[3], i) }
      const bare = BARE.exec(line)
      if (bare) now = main = place(NAMES.get(bare[1].toLowerCase()).key)
      let at = 0
      for (const m of line.matchAll(HEAD)) {
        // Without a colon, "no illnesses, allergies" is a list and not a heading.
        if (!/:|doppelpunkt|colon/i.test(m[0]) && /[,;)]\s*$/.test(line.slice(0, m.index))) continue
        const x = NAMES.get(m[2].toLowerCase().replace(/\s+/g, ' ')), key = place(x.key), start = m.index + m[1].length
        if (m.index > at) body(line.slice(at, m.index), i)
        at = m.index + m[0].length
        now = key
        const keep = x.keep || key !== x.key || m[3]
        if (keep) put(key, m[0].trim(), i)
        else { main = key; dropped.push(line.slice(start, at)); if (m[1].trim()) dropped.push(m[1]) }
      }
      if (at < line.length) body(line.slice(at), i)
    })
    // Last line of defence: if a single word were missing, the whole text would stay together, unsorted.
    const count = (list) => { const m = new Map(); for (const w of list) m.set(w, (m.get(w) || 0) + 1); return m }
    const want = count(letters(String(text))), got = count([...Object.values(out), ...dropped].flatMap(letters))
    for (const [w, n] of want) if ((got.get(w) || 0) < n) return { [OTHER]: String(text).trim() }
    return out
  }
  /** Splits off the blocks put in by a button: they are in the record already and need not be sent anywhere. */
  function split(text) {
    const own = [], free = []
    let block = false
    for (const line of String(text).split('\n')) { if (!line.trim()) block = false; else if (blockOf(line.trim())) block = true; (block ? own : free).push(line); if (!line.trim() && own.length) own.push('') }
    return { own: own.join('\n').replace(/\n{3,}/g, '\n\n').trim(), free: free.join('\n').replace(/\n{3,}/g, '\n\n').trim() }
  }
  const compose = (sections, type) => [...Object.keys(SECTIONS[type]), OTHER].filter((k) => sections[k]?.trim()).map((k) => `${labelOf(type, k)}:\n${sections[k].trim()}`).join('\n\n')
  /** Words of the source that are nowhere in the note. */
  const missing = (source, sections) => { const there = new Set(letters(Object.values(sections).join(' ').toLowerCase())); return [...new Set(letters(source).filter((w) => !there.has(w.toLowerCase()) && !NAMES.has(w.toLowerCase())))] }

  // --- Shared state -------------------------------------------------------------------------
  let app = null, me = null, info = null, own = [], kept = null, rec = null
  const benches = new Map()
  const VISITS = ['outpatient', 'telehealth', 'inpatient', 'procedure', 'follow_up'], TYPE_FOR = { outpatient: 'consultation', telehealth: 'consultation', inpatient: 'progress', procedure: 'operative', follow_up: 'progress' }
  const templateFor = (visit) => info?.templates.find((t) => t.shortcut === visit)?.body ?? Object.keys(SECTIONS[TYPE_FOR[visit]]).map((k) => `${labelOf(TYPE_FOR[visit], k)}${visit === 'telehealth' && k === 'findings' ? ` (${L('by video only')})` : ''}: `).join('\n\n')
  const load = async () => { info = await app.api('/scribe'); own = info.phrases; return info }
  /** After sign-in. Unsaved text is handed back only to the person who wrote it. */
  function begin(tools, staffId) { app = tools; if (kept?.staff !== staffId) kept = null; me = staffId; info = null; own = []; return app.can('clinical:write') ? load().catch(() => {}) : null }
  function leave() {
    const open = [...benches.values()].filter((b) => b.dirty())
    if (open.length) kept = { staff: me, drafts: new Map(open.map((b) => [b.id, b.content()])) }
    rec?.drop(); benches.clear(); info = null; own = []
  }
  async function flush() {
    if (rec && !confirm(L('A recording is not finished. Sign out and discard it?'))) return false
    try { for (const b of benches.values()) await b.save(); return true } catch { return confirm(L('Not everything could be saved. Sign out anyway?')) }
  }
  addEventListener('beforeunload', (e) => { if (rec || [...benches.values()].some((b) => b.dirty())) e.preventDefault() })

  // --- Recording -------------------------------------------------------------------------------
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  const MIC = { NotAllowedError: 'The microphone is blocked. Allow it in your browser, then try again.', NotFoundError: 'No microphone was found.', NotReadableError: 'The microphone is used by another program.' }
  /** The bar stays visible on every page until the sound is turned into text or discarded. */
  async function record(bench, visitId, lang) {
    if (rec) throw new Error('Finish the running recording first.')
    if (app.inCall()) throw new Error('No recording during a video consultation.')
    const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((m) => window.MediaRecorder?.isTypeSupported(m))
    if (!mime || !navigator.mediaDevices) throw new Error('This browser cannot record sound.')
    const hold = rec = { drop() {} } // no second recording while the browser asks for permission
    let stream = null, consent
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }).catch((e) => { throw new Error(MIC[e.name] || 'The microphone could not be started.') })
      await bench.save(true)
      consent = await app.api(`/patients/${bench.id}/scribe/consent`, 'POST', { agreed: true, encounterId: visitId })
      if (rec !== hold) throw new Error('The recording was stopped.')
    } catch (e) { for (const t of stream?.getTracks() || []) t.stop(); if (rec === hold) rec = null; throw e }

    const chunks = [], mr = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 32000 }), started = Date.now()
    let size = 0, seconds = 0, last = Date.now(), blob = null, gone = false
    const text = h('span', {}), time = h('strong', { class: 'time' }), dot = h('span', { class: 'dot', 'aria-hidden': 'true' }), buttons = h('span', { class: 'row push' }), state = h('span', { role: 'status' }), bar = h('div', { class: 'recbar', role: 'region', 'aria-label': L('Recording') }, h('div', { class: 'row' }, dot, state, time, text, buttons))
    const button = (label, fn, cls = '') => h('button', { type: 'button', class: 'small ' + cls, onclick: app.guard(fn) }, label)
    const silence = () => { for (const t of stream.getTracks()) { t.onended = null; t.stop() } }
    const close = () => { gone = true; clearInterval(tick); if (mr.state !== 'inactive') mr.stop(); silence(); chunks.length = 0; blob = null; bar.remove(); if (rec === self) rec = null }
    const discard = () => { if (confirm(L('Discard this recording?'))) close() }
    const show = (label, on, kids) => { state.textContent = label; dot.className = 'dot' + (on ? ' on' : ''); buttons.replaceChildren(...kids) }
    const running = () => show(L('Recording'), true, [button(L('Pause'), () => { mr.pause(); paused() }), button(L('Finish and convert'), () => finish(), 'main'), button(L('Consent withdrawn'), withdraw), button(L('Discard'), discard)])
    const paused = () => show(L('Paused'), false, [button(L('Continue recording'), () => { last = Date.now(); mr.resume(); running() }), button(L('Finish and convert'), () => finish(), 'main'), button(L('Consent withdrawn'), withdraw), button(L('Discard'), discard)])
    const failed = (message) => show(message, false, [button(L('Try again'), convert, 'main'), button(L('Discard'), discard)])
    async function withdraw() {
      if (!confirm(L('Discard the recording and note that the consent was withdrawn?'))) return
      close(); await app.api(`/patients/${bench.id}/consents`, 'POST', { type: 'recording', status: 'withdrawn', method: 'verbal' }); toast(L('Recording discarded, withdrawal noted'))
    }
    const finish = (why) => new Promise((done) => {
      if (mr.state === 'inactive') return done()
      clearInterval(tick)
      mr.onstop = () => { silence(); if (!gone) { blob = new Blob(chunks, { type: mime.split(';')[0] }); if (why) toast(why); convert() } done() }
      mr.stop()
    })
    async function convert() {
      show(L('Turning speech into text…'), false, [])
      try {
        const r = await app.api(`/patients/${bench.id}/scribe/speech?lang=${lang}&consent=${consent.id}`, 'POST', blob)
        if (gone) return
        close()
        if (!r.text) return toast(L('No speech was recognised.'))
        bench.heard(r.text); toast(L('The spoken text was added. Please read it.'))
      } catch (e) { if (!gone) failed(E(e.message)) }
    }
    const self = { drop: close, running: () => mr.state === 'recording' }
    rec = self
    mr.ondataavailable = (e) => { if (!gone && e.data.size) { chunks.push(e.data); size += e.data.size } }
    mr.onerror = () => finish(L('The microphone was disconnected. The recording up to that point is used.'))
    stream.getAudioTracks()[0].onended = mr.onerror
    const tick = setInterval(() => {
      if (mr.state === 'recording') { seconds += (Date.now() - last) / 1000; last = Date.now() }
      time.textContent = `${clock(seconds)} / ${clock(consent.maxSeconds)}`
      // The consent on the server also ends after some hours, paused or not.
      if (seconds >= consent.maxSeconds || size > consent.maxBytes * 0.95 || Date.now() - started > 3.5 * 3600_000) finish(L('The longest recording time is reached.'))
    }, 500)
    text.textContent = bench.name; time.textContent = clock(0)
    document.body.append(bar); mr.start(1000); last = Date.now(); running()
  }

  // --- Workbench ----------------------------------------------------------------------------------
  const KIND = { number: 'Figure', dose: 'Dose or amount', medicine: 'Medicine', negation: 'Negation', sentence: 'Statement', code: 'Code removed' }
  /** One per patient. It survives moving around in the app, so nothing typed is lost by opening another page. */
  function bench(ctx) {
    let type = TYPE_FOR[ctx.visit?.type] || 'consultation', checks = [], version = 0, aid = '', changed = false, saving = false, busy = false, timer = null, queue = Promise.resolve(), sorted = false, sortedText = null, sentText = null, ready = false
    const saved = h('span', { class: 'mute', role: 'status' }), source = h('textarea', { class: 'free', 'aria-label': L('Your text'), maxlength: 50000 }), right = h('div', {}), notice = h('div', {}), record_ = h('div', {}), actions = h('div', { class: 'row' }), inserts = h('div', { class: 'row' })
    const typeBox = h('select', {}), visitBox = h('select', {}), areas = {}
    const sections = () => Object.fromEntries(Object.entries(areas).map(([k, a]) => [k, a.value]).filter(([, v]) => v.trim()))
    const content = () => ({ type, encounterId: visitBox.value, source: source.value, sections: sections(), checks, sorted, version })
    const touch = () => { changed = true; saved.textContent = L('Not saved yet'); clearTimeout(timer); timer = setTimeout(() => save().catch((e) => { saved.textContent = E(e.message) }), 4000) }
    /** One save after the other, so that the version numbers match. */
    function save(always) {
      clearTimeout(timer)
      const run = queue.then(async () => {
        if (!changed && !(always && !version)) return
        changed = false; saving = true
        try { version = (await app.api(`/patients/${ctx.id}/scribe`, 'PUT', content())).version; if (!changed) saved.textContent = L('Draft saved') } catch (e) { changed = true; throw e } finally { saving = false }
      })
      queue = run.catch(() => {})
      return run
    }
    const grow = (a) => { a.style.height = 'auto'; a.style.height = Math.min(600, a.scrollHeight + 4) + 'px' }
    function fill(values) {
      for (const k of Object.keys(areas)) delete areas[k]
      right.replaceChildren(...[...Object.keys(SECTIONS[type]), OTHER].map((k) => {
        const a = areas[k] = h('textarea', { class: 'part', value: values[k] || '', maxlength: 50000, oninput: () => { grow(a); touch(); if (k === OTHER) look() } }), box = h('label', { class: 'part' + (k === OTHER ? ' rest' : '') }, h('span', {}, labelOf(type, k), k === OTHER && h('span', { class: 'mute' }, ' ', L('Move this text to the right place or leave it here.'))), a)
        const look = () => { if (k === OTHER) box.hidden = !a.value.trim() }
        look(); app.expand(a); return box
      }))
      requestAnimationFrame(() => Object.values(areas).forEach(grow))
    }
    /** Changing the kind of note must not lose a section it does not have. */
    function retype(t) {
      const old = sections(), next = {}
      for (const [k, v] of Object.entries(old)) { const fits = k === OTHER || k in SECTIONS[t]; const to = fits ? k : OTHER; next[to] = [next[to], fits ? v : `${labelOf(type, k)}: ${v}`].filter(Boolean).join('\n') }
      type = t; typeBox.value = t; fill(next)
    }
    const replaceable = () => !Object.keys(sections()).length || confirm(L('Replace the sections on the right? Changes you made there are lost, your own text stays.'))
    const warn = () => {
      const open = checks.filter((x) => !x.done).length, service = /speech|structure/.test(aid)
      const jump = (x) => { const [box, value] = x.where === 'source' ? [source, source.value] : [areas[x.section], areas[x.section]?.value]; if (!box) return; const at = (value || '').toLowerCase().indexOf(x.text.toLowerCase()); box.focus(); if (at >= 0) box.setSelectionRange(at, at + x.text.length) }
      notice.replaceChildren(...[
        aid.includes('structure') && h('div', { class: 'box warn' }, h('strong', {}, L('Draft from a service. It can be wrong.')), ' ', L('Compare it with your text on the left before you take it over. The marks below are found by simple rules and are not complete.')),
        checks.length && h('fieldset', { class: 'checks' }, h('legend', {}, L`Places to check (${open} open)`), checks.map((x) => h('div', { class: 'row item' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: x.done, onchange: (e) => { x.done = e.target.checked; touch(); warn() } }), h('span', {}, h('strong', {}, L(KIND[x.kind] || 'Statement') + ': '), h('q', {}, x.text), ' ', h('span', { class: 'mute' }, x.kind === 'code' ? L('was not in your text') : x.where === 'source' ? L('is in your text but not in the draft') : L`not found like this in your text (${labelOf(type, x.section && areas[x.section] ? x.section : OTHER)})`))), x.kind !== 'code' && h('button', { type: 'button', class: 'small push', onclick: () => jump(x) }, L('Show'))))),
        sentText !== null && h('details', {}, h('summary', {}, L('What was sent to the service')), h('p', { class: 'pre mute' }, sentText)),
        service && h('label', { class: 'check' }, compared, h('span', {}, L('I have compared the whole draft with my text and what I know of the visit.'))),
      ].filter(Boolean))
    }
    const compared = h('input', { type: 'checkbox' })
    function sortNow() {
      if (!source.value.trim()) throw new Error('Write or dictate something first.')
      if (!replaceable()) return
      fill(sort(source.value, type)); checks = []; sorted = true; sortedText = source.value; sentText = null
      compared.checked = false; warn(); touch()
    }
    async function structure() {
      const { own: mine, free } = split(source.value)
      if (!free) throw new Error('Write or dictate something first.')
      if (busy || !replaceable()) return
      busy = true; source.readOnly = true; tools()
      try {
        await save(true)
        const r = await app.api(`/patients/${ctx.id}/scribe/structure`, 'POST', { type, text: free }), all = { ...r.sections }
        for (const [k, v] of Object.entries(mine ? sort(mine, type) : {})) all[k] = [all[k], v].filter(Boolean).join('\n')
        fill(all); checks = r.checks.map((x) => ({ ...x, done: false })); sentText = r.sent; sortedText = source.value; sorted = false; compared.checked = false
        aid = [...new Set([...aid.split(',').filter(Boolean), 'structure'])].join(','); touch(); await save()
        toast(r.removed ? L`Draft ready. Personal details taken out before sending: ${r.removed}` : L('Draft ready. Please check it.'))
      } finally { busy = false; source.readOnly = false; tools(); warn() }
    }
    async function accept() {
      const s = sections()
      if (!Object.keys(s).length) throw new Error('Sort the text first.')
      if (checks.some((x) => !x.done)) { notice.querySelector('.checks')?.scrollIntoView({ block: 'center' }); throw new Error('Look at every marked place and tick it.') }
      if (/speech|structure/.test(aid) && !compared.checked) { compared.focus(); throw new Error('Compare the draft with your text and confirm that you did.') }
      const gone = source.value === sortedText ? [] : missing(source.value, s)
      if (gone.length && !confirm(L`Some words of your text are not in the note: ${gone.slice(0, 15).join(', ')}. Take it over anyway?`)) return
      touch(); await save()
      await app.api(`/patients/${ctx.id}/scribe/accept`, 'POST', { version, type, encounterId: visitBox.value, body: compose(s, type), checked: compared.checked, sorted })
      clearTimeout(timer); changed = false; benches.delete(ctx.id); toast(L('Taken over as an unsigned note. Read it below and sign it.')); await ctx.reload()
    }
    async function discard() {
      if (!confirm(L('Delete this draft and your text?'))) return
      clearTimeout(timer); changed = false; await queue; await app.api(`/patients/${ctx.id}/scribe/discard`, 'POST'); benches.delete(ctx.id); await ctx.reload()
    }
    function insert(text) {
      const a = source.selectionStart, before = source.value.slice(0, a), after = source.value.slice(source.selectionEnd)
      source.setRangeText((before.trim() ? (before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n') : '') + text + (after.startsWith('\n\n') ? '' : '\n\n'), a, source.selectionEnd, 'end'); source.focus(); touch()
    }
    function heard(text) { const end = source.value.trimEnd(); source.value = (end ? end + '\n\n' : '') + text; aid = [...new Set([...aid.split(',').filter(Boolean), 'speech'])].join(','); touch(); warn(); save().catch(() => {}) }

    function tools() {
      const s = info?.services || {}, on = (k) => s[k]?.on && !ctx.vip, small = (label, fn, cls = '') => h('button', { type: 'button', class: 'small ' + cls, onclick: app.guard(async () => fn()) }, label)
      const template = h('select', { 'aria-label': L('Template for'), onchange: app.guard(async () => { if (!template.value) return; const v = template.value; template.value = ''; retype(TYPE_FOR[v]); insert(templateFor(v)) }) }, h('option', { value: '' }, L('Insert template…')), VISITS.map((v) => h('option', { value: v }, app.nice(v))))
      inserts.replaceChildren(...[template, ctx.vitals && small(L('Insert vital signs'), () => insert(ctx.vitals())), ctx.questionnaire && small(L('Insert questionnaire'), () => insert(ctx.questionnaire())), ctx.lastNote && small(L('Insert last note'), () => insert(ctx.lastNote()))].filter(Boolean))
      actions.replaceChildren(...[
        h('button', { type: 'button', class: on('structure') ? '' : 'main', disabled: busy, onclick: app.guard(async () => sortNow()) }, L('Sort into sections')),
        on('structure') && h('button', { type: 'button', class: 'main', disabled: busy, onclick: app.guard(structure) }, busy ? L('The service is working…') : L('Sort with the service')),
      ].filter(Boolean))
      if (!on('speech')) return record_.replaceChildren()
      const agreed = h('input', { type: 'checkbox', onchange: () => { go.disabled = !agreed.checked } }), lang = h('select', { 'aria-label': L('Spoken language') }, [['de', 'Deutsch'], ['en', 'English']].map(([v, t]) => h('option', { value: v, selected: v === UI.lang() }, t)))
      const go = h('button', { type: 'button', disabled: true, onclick: app.guard(async () => { if (!agreed.checked) return; go.disabled = true; try { await record(self, visitBox.value, lang.value) } finally { agreed.checked = false } }) }, L('Start recording'))
      record_.replaceChildren(h('details', { class: 'speak' }, h('summary', {}, L('Dictate or record the conversation')), h('label', { class: 'check' }, agreed, h('span', {}, L`The patient and everyone else in the room agreed to this recording and to sending the sound to ${s.speech.host}.`)),
        h('p', { class: 'mute' }, L('Recording without consent can be a criminal offence (in Germany § 201 StGB). The sound is not stored here. It may contain names: they cannot be taken out of the sound before sending.')), h('div', { class: 'row' }, go, lang)))
    }
    function refresh(next) {
      if (next) ctx = next
      const v = visitBox.value; visitBox.replaceChildren(...ctx.visits.map(([id, t]) => h('option', { value: id }, t))); visitBox.value = ctx.visits.some(([id]) => id === v) && ready ? v : ctx.visits[0][0]
      tools()
    }
    const all = (list) => list.map((t) => h('option', { value: t }, app.nice(t)))
    typeBox.append(...all(Object.keys(SECTIONS))); typeBox.onchange = () => { retype(typeBox.value); touch() }; visitBox.onchange = touch
    source.addEventListener('input', touch); app.expand(source)
    const view = h('div', { class: 'scribe' }, h('p', { class: 'mute' }, L('Write as you like. Headings such as "Findings:" or "Plan:" are recognised, everything else is sorted by typical words or stays under "Not assigned". Nothing is left out.')),
      h('div', { class: 'grid' }, h('label', {}, h('span', {}, L('Type')), typeBox), h('label', {}, h('span', {}, L('Visit')), visitBox)),
      h('div', { class: 'two' }, h('div', {}, h('h3', {}, L('Your text')), inserts, source, record_, actions, h('p', { class: 'mute' }, L('Quick phrase: type # and your shortcut, then a space.'))), h('div', {}, h('h3', {}, L('Note draft')), right)),
      notice, h('div', { class: 'row' }, h('button', { type: 'button', class: 'main', onclick: app.guard(accept) }, L('Take over as unsigned note')), h('button', { type: 'button', onclick: app.guard(discard) }, L('Delete draft')), saved))
    const self = { id: ctx.id, name: ctx.name, view, refresh, save, heard, content, dirty: () => changed || saving }
    /** Continues a stored draft, or text that could not be saved before the session ended. */
    self.open = (d) => {
      const lost = kept?.drafts.get(ctx.id); if (lost) kept.drafts.delete(ctx.id)
      const start = lost && (!d || d.version === lost.version) ? { ...lost, aid: d?.aid } : d
      if (start) { type = start.type; aid = start.aid || ''; checks = start.checks; sorted = !!start.sorted }
      version = d?.version || 0
      source.value = (start?.source || '') + (lost && start !== d ? '' : lost ? '\n\n' + lost.source : '')
      refresh(); if (start && ctx.visits.some(([id]) => id === start.encounterId)) visitBox.value = start.encounterId
      typeBox.value = type; fill(start?.sections || {}); warn(); ready = true
      if (lost) touch(); else if (d) saved.textContent = L`Draft from ${app.when(d.updatedAt)}`
      return self
    }
    return self
  }
  /** The card on top of the notes of a patient. */
  function panel(ctx) {
    const slot = h('div', {}), title = L('Write freely'), show = (b) => slot.replaceChildren(b.view)
    const start = async (d) => { if (!info) await load(); let b = benches.get(ctx.id); if (!b) { b = bench(ctx).open(d); benches.set(ctx.id, b) } show(b) }
    const known = benches.get(ctx.id)
    if (known) { known.refresh(ctx); show(known) } else {
      const button = h('button', { type: 'button', class: 'main', onclick: app.guard(() => start(null)) }, L('Write freely and sort into sections'))
      // Only offered once it is known that no draft is waiting.
      app.guard(async () => { const d = await app.api(`/patients/${ctx.id}/scribe`); if (d || kept?.drafts.has(ctx.id)) return start(d); slot.replaceChildren(button) })()
    }
    return app.card(title, slot)
  }
  /** Drafts not yet taken over, for the work list. */
  async function waiting(open) {
    const rows = await app.api('/scribe/drafts')
    return rows.length ? app.card(L`Unfinished note drafts (${rows.length})`, rows.map((r) => h('div', { class: 'item row' }, `${r.family_name}, ${r.given_name}`, h('span', { class: 'mute' }, app.when(r.updated_at)), h('span', { class: 'push' }, open(r))))) : null
  }

  // --- Settings ---------------------------------------------------------------------------------------
  function phrases(again) {
    const remove = (x) => h('button', { type: 'button', class: 'small push', onclick: app.guard(async () => { if (!confirm(L('Delete this text?'))) return; await app.api(`/scribe/phrases/${x.id}/delete`, 'POST'); await load(); await again() }) }, L('Delete'))
    const template = app.form([['shortcut', L('Type of visit'), { choices: VISITS }], ['body', L('Text'), { type: 'area', wide: true, value: templateFor('outpatient') }]], L('Save template'), async (x) => { await app.api('/scribe/phrases', 'POST', { ...x, kind: 'template' }); await load(); toast(L('Saved')); await again() })
    template.inputs.shortcut.addEventListener('change', () => { template.inputs.body.value = templateFor(template.inputs.shortcut.value) })
    return h('div', { class: 'two' },
      app.card(L('My quick phrases'), h('p', { class: 'mute' }, L('Only for you. If a shortcut exists in both lists, yours is used. Never store patient data here.')), app.form([['shortcut', L('Shortcut, one word'), { required: true, max: 30 }], ['body', L('Text'), { type: 'area', wide: true, required: true }]], L('Save quick phrase'), async (x) => { await app.api('/scribe/phrases', 'POST', { ...x, kind: 'phrase', shortcut: x.shortcut.replace(/^#/, '') }); await load(); toast(L('Saved')); await again() }),
        own.map((x) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, '#' + x.shortcut), remove(x)), h('p', { class: 'pre' }, x.body)))),
      app.card(L('My templates for notes'), h('p', { class: 'mute' }, L('Headings with a colon become the sections of the note.')), template, (info?.templates || []).map((x) => h('div', { class: 'item row' }, h('strong', {}, app.nice(x.shortcut)), h('span', { class: 'mute' }, L('own template')), remove(x)))))
  }
  async function settings(again) {
    const { services } = await load()
    const NAME = { speech: L('Speech to text'), structure: L('Sorting text with a service') }, WHAT = { speech: L('The recording is sent to this service and comes back as text. The sound can contain names.'), structure: L('The text is sent without the name, birth date and numbers we hold. Misspelled names and other details in the text can remain.') }
    const one = (k) => {
      const s = services[k], set = (body) => app.api('/scribe/services/' + k, 'PUT', body)
      return h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, NAME[k]), !s.configured ? app.tag(L('Not set up on the server')) : s.on ? app.tag(L('Switched on'), 'good') : app.tag(L('Switched off'), 'warn')), h('p', { class: 'mute' }, WHAT[k]),
        s.changed && h('div', { class: 'box warn' }, L('The address or model on the server has changed. Confirm the contract again.')), s.configured && h('p', {}, L('Address:'), ' ', h('code', {}, s.host), ', ', L('model:'), ' ', h('code', {}, s.model)),
        s.on ? [h('p', { class: 'mute' }, L`Contract with ${s.contractWith} of ${s.contractDate}, confirmed by ${s.confirmedBy}, ${app.when(s.confirmedAt)}`), h('button', { type: 'button', onclick: app.guard(async () => { await set({ on: false }); toast(L('Switched off')); await again() }) }, L('Switch off'))]
          : s.configured && app.form([['contractWith', L('Contract partner'), { required: true, max: 200 }], ['contractDate', L('Date of the contract'), { type: 'date', required: true }], ['contractConfirmed', L('A data processing contract with this provider is signed, and it covers professional secrecy.'), { type: 'checkbox', wide: true }]], L('Switch on'), async (x) => { await set({ ...x, on: true }); toast(L('Switched on')); await again() }))
    }
    return app.card(L('Writing aids for notes'), h('p', { class: 'mute' }, L('Optional and off by default. Writing freely, quick phrases and templates work without them. These services have not been clinically evaluated: whoever signs a note checks it.')), one('speech'), one('structure'))
  }
  const AID = { speech: 'speech to text', structure: 'sorting by a service', rules: 'sorting by rules' }
  const aidText = (aid) => L`Written with a drafting aid: ${aid.split(',').map((x) => L(AID[x] || x)).join(', ')}`

  return { SECTIONS, sort, split, compose, missing, begin, leave, flush, panel, waiting, phrases, settings, aidText, own: () => own, recording: () => !!rec?.running?.(), busy: () => !!rec }
})()
