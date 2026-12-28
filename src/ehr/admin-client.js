// Own password, import of patients and system status. Loaded before client.js, which passes in its helpers.

/** Reads patient lists exported by other programs. No screen code here, so tests/operations.test.ts can use it. */
const PATIENT_CSV = (() => {
  'use strict'
  /** Text of a file: UTF-8 or UTF-16 if it says so or fits, otherwise the encoding of older Windows programs. */
  function decode(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return new TextDecoder('windows-1252').decode(bytes) }
  }
  /** Rows of cells. Separator: semicolon, comma or tab, whichever the first line has most of. Quoted cells may contain line breaks. */
  function parse(text) {
    const s = text.replace(/^\uFEFF/, ''), first = s.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, ''), sep = [';', ',', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0]
    const rows = []
    let row = [], cell = '', quoted = false
    const endCell = () => { row.push(cell.trim()); cell = '' }, endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = [] }
    for (let i = 0; i < s.length; i++) {
      const x = s[i]
      if (quoted) { if (x !== '"') cell += x; else if (s[i + 1] === '"') { cell += '"'; i++ } else quoted = false }
      else if (x === '"' && !cell.trim()) { quoted = true; cell = '' }
      else if (x === sep) endCell()
      else if (x === '\n' || (x === '\r' && s[i + 1] !== '\n')) endRow()
      else if (x !== '\r') cell += x
    }
    endRow()
    return rows
  }
  const NAMES = {
    previousNo: 'patientennummer patientennr patnr patientnr patientnumber patientid aktennummer aktenzeichen fileno filenumber mrn id nummer nr number',
    givenName: 'vorname vornamen givenname firstname forename', middleName: 'zweitername middlename vatersname', familyName: 'nachname name familienname familyname lastname surname',
    birthDate: 'geburtsdatum geburtstag gebdatum geb birthdate dateofbirth dob birthday', sex: 'geschlecht sex gender', nationality: 'nationalität nationalitaet staatsangehörigkeit staatsangehoerigkeit nationality', language: 'sprache language',
    phone: 'telefon telefonnummer handy mobil mobiltelefon phone phonenumber mobile telephone', email: 'email mail emailadresse emailaddress', address: 'adresse anschrift address', street: 'strasse straße straßehausnummer street addressline1', postcode: 'plz postleitzahl zip zipcode postcode postalcode', city: 'ort stadt wohnort city town',
    emergencyName: 'notfallkontakt emergencycontact', emergencyPhone: 'notfalltelefon notfallnummer emergencyphone',
    de_insurance_no: 'versichertennummer krankenversichertennummer kvnr versichertennr', nhs_number: 'nhsnumber nhsno nhs', passport: 'passnummer reisepass reisepassnummer passport passportnumber', egypt_national_id: 'nationalid egyptiannationalid', emirates_id: 'emiratesid',
  }
  const FIELDS = Object.keys(NAMES), IDS = ['de_insurance_no', 'nhs_number', 'passport', 'egypt_national_id', 'emirates_id']
  /** Which column of the file is which field. Titles are compared without spaces, dots and hyphens. */
  function guess(titles) {
    const plain = titles.map((t) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')), taken = new Set(), out = {}
    // Best word first, so that "Name" is only the family name if nothing says so better.
    for (const f of FIELDS) for (const w of NAMES[f].split(' ')) { const i = plain.findIndex((p, k) => p === w && !taken.has(k)); if (i >= 0) { out[f] = i; taken.add(i); break } }
    return out
  }
  /** 31.12.1980, 31/12/1980, 31-12-1980 and 1980-12-31. The day comes before the month, as in Europe. Anything else stays as it is and is refused later. */
  function date(v) {
    const a = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(v), b = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(v), two = (x) => x.padStart(2, '0')
    return a ? `${a[3]}-${two(a[2])}-${two(a[1])}` : b ? `${b[1]}-${two(b[2])}-${two(b[3])}` : v
  }
  const SEX = { m: 'male', männlich: 'male', maennlich: 'male', male: 'male', mann: 'male', herr: 'male', w: 'female', weiblich: 'female', f: 'female', female: 'female', frau: 'female', d: 'other', divers: 'other', x: 'other', other: 'other', '': 'unknown', u: 'unknown', unbekannt: 'unknown', unknown: 'unknown' }
  const LANGUAGE = { de: 'de', deu: 'de', deutsch: 'de', german: 'de', en: 'en', eng: 'en', englisch: 'en', english: 'en', ar: 'ar', arabisch: 'ar', arabic: 'ar', العربية: 'ar', fr: 'fr', französisch: 'fr', french: 'fr', français: 'fr' }
  let countries = null
  function country(v) {
    if (v.length <= 2) return v.toUpperCase() === 'UK' ? 'GB' : v.toUpperCase()
    if (!countries) {
      countries = {}
      const A = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'], names = ['de', 'en'].map((l) => new Intl.DisplayNames([l], { type: 'region', fallback: 'none' }))
      for (const a of A) for (const b of A) for (const n of names) { const name = n.of(a + b); if (name) countries[name.toLowerCase()] ??= new Intl.Locale('und-' + a + b).region }
    }
    return countries[v.toLowerCase()] || v
  }
  /** One row as the server expects it. `standard` is the language for rows without one. */
  function patient(row, map, standard) {
    const at = (f) => (map[f] === undefined || map[f] === '' ? '' : row[map[f]] ?? ''), lang = at('language').toLowerCase()
    return {
      previousNo: at('previousNo'), givenName: at('givenName'), middleName: at('middleName'), familyName: at('familyName'), birthDate: date(at('birthDate')), sex: SEX[at('sex').toLowerCase()] ?? at('sex'),
      nationality: country(at('nationality')), language: lang ? LANGUAGE[lang] ?? lang : standard, phone: at('phone'), email: at('email'),
      address: at('address') || [at('street'), [at('postcode'), at('city')].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      emergencyName: at('emergencyName'), emergencyPhone: at('emergencyPhone'), identifiers: IDS.filter((t) => at(t)).map((type) => ({ type, value: at(type) })),
    }
  }
  return { decode, parse, guess, patient, FIELDS }
})()

function createAdmin(helpers) {
  'use strict'
  const { me, api, guard, form, card, table, cells, tag, empty, when, shell } = helpers, { L, E, h, toast } = UI

  /** `first`: the current password was given by somebody else. Nothing else works before it is changed. */
  function password(first, done) {
    const f = form([['current', first ? L('Password you were given') : L('Current password'), { type: 'password', required: true, auto: 'current-password' }], ['next', L('New password (12+ characters)'), { type: 'password', required: true, auto: 'new-password' }], ['again', L('New password again'), { type: 'password', required: true, auto: 'new-password' }]], L('Save new password'), async (x) => {
      if (x.next !== x.again) throw new Error('The two new passwords are not the same.')
      await api('/auth/password', 'POST', { current: x.current, next: x.next }); toast(L('Password changed')); await done()
    })
    return card(first ? L('Choose your own password') : L('Change password'), h('p', { class: 'mute' }, first ? L('Somebody else knows the password you just used. Choose one that only you know.') : L('All other devices are signed out.')), f)
  }
  function account(done) { shell('account', h('h1', {}, me.name), h('p', { class: 'mute' }, me.email || ''), password(false, done)) }

  // --- Import ---
  const LABEL = {
    previousNo: L('File number in the old system'), givenName: L('Given name'), middleName: L('Middle or father\'s name'), familyName: L('Family name'), birthDate: L('Birth date'), sex: L('Sex'), nationality: L('Nationality'), language: L('Preferred language'), phone: L('Phone'), email: L('Email'),
    address: L('Address'), street: L('Street'), postcode: L('Postcode'), city: L('City'), emergencyName: L('Emergency contact'), emergencyPhone: L('Emergency phone'),
    de_insurance_no: L('German insurance number'), nhs_number: L('NHS number'), passport: L('Passport'), egypt_national_id: L('Egyptian national ID'), emirates_id: L('Emirates ID'),
  }
  const NEEDED = ['givenName', 'familyName', 'birthDate'], PORTION = 25
  function importPage() {
    const out = h('div', {}), input = h('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', 'aria-label': L('Choose the list') })
    input.addEventListener('change', guard(async () => {
      const file = input.files[0]
      if (!file) return
      out.replaceChildren()
      if (/\.(xlsx?|ods|numbers)$/i.test(file.name)) throw new Error('Please save the table as CSV first.')
      if (file.size > 20 * 1024 * 1024) throw new Error('The list is too large. Please split it.')
      const [titles, ...rows] = PATIENT_CSV.parse(PATIENT_CSV.decode(new Uint8Array(await file.arrayBuffer())))
      if (!rows.length) throw new Error('No patients were found in this file.')
      columns(titles, rows)
    }))
    function columns(titles, rows) {
      const map = PATIENT_CSV.guess(titles), choices = [['', L('Not in the list')], ...titles.map((t, i) => [String(i), t || L`Column ${i + 1}`])]
      const f = form([...PATIENT_CSV.FIELDS.map((k) => [k, LABEL[k], { choices, value: map[k] === undefined ? '' : String(map[k]), required: NEEDED.includes(k) }]), ['standard', L('Language for patients without one'), { choices: [['de', 'Deutsch'], ['en', 'English'], ['ar', 'العربية'], ['fr', 'Français']], value: UI.lang() === 'de' ? 'de' : 'en' }]], L('Check the list'), async ({ standard, ...chosen }) => {
        if (NEEDED.some((k) => chosen[k] === '')) throw new Error('Given name, family name and birth date are needed.')
        await check(rows.map((r, i) => ({ line: i + 2, data: PATIENT_CSV.patient(r, chosen, standard) })), result)
      })
      const result = h('div', {})
      out.replaceChildren(card(L`${rows.length} rows found. Which column is what?`, f), result)
    }
    /** Sends the rows in portions and calls `each` with every answer. */
    async function send(list, apply, place, each) {
      const bar = h('progress', { max: list.length, value: 0 }), text = h('span', { role: 'status' })
      place.replaceChildren(card(null, h('div', { class: 'row' }, bar, text)))
      for (let i = 0; i < list.length; i += PORTION) {
        const part = list.slice(i, i + PORTION)
        text.textContent = `${i} / ${list.length}`; bar.value = i
        const r = await api('/patients/import', 'POST', { apply, rows: part.map((x) => ({ ...x.data, confirmNotDuplicate: !!x.confirmed })) })
        part.forEach((x, k) => each(x, r[k]))
      }
    }
    const nameOf = (x) => [x.data.familyName, x.data.givenName].filter(Boolean).join(', ') + (x.data.birthDate ? `, ${x.data.birthDate}` : '')
    async function check(list, place) {
      const seen = new Map()
      await send(list, false, place, (x, r) => {
        // The server knows who is registered; the same person twice in the list is found here.
        const { givenName, familyName, birthDate, previousNo } = x.data, key = `${givenName}|${familyName}|${birthDate}`.toLowerCase(), no = previousNo && 'no|' + previousNo
        const before = seen.get(key) ?? (no && seen.get(no))
        Object.assign(x, r, r.state === 'ready' && before ? { state: 'similar', inList: before } : {})
        if (r.state !== 'failed') { seen.set(key, seen.get(key) ?? x.line); if (no) seen.set(no, seen.get(no) ?? x.line) }
      })
      review(list, place)
    }
    function review(list, place) {
      const of = (s) => list.filter((x) => x.state === s), similar = of('similar'), failed = of('failed'), go = h('button', { class: 'main' })
      const chosen = () => list.filter((x) => x.state === 'ready' || x.confirmed), label = () => { go.textContent = L`Import ${chosen().length} patients`; go.disabled = !chosen().length }
      go.addEventListener('click', guard(async () => {
        const all = chosen(), done = { created: [], other: [] }; go.disabled = true
        try { await send(all, true, place, (x, r) => { (r.state === 'created' ? done.created : done.other).push({ ...x, ...r }) }) }
        catch (e) { place.replaceChildren(h('p', { class: 'box bad' }, L`${done.created.length} patients were imported, then it stopped: ${E(e.message)} Check the list again. Nobody is imported twice.`)); return }
        place.replaceChildren(card(L`${done.created.length} patients imported`, done.other.length ? [h('p', {}, L`${done.other.length} were left out:`), problems(done.other)] : h('p', {}, L('Everybody on the list is registered.')), h('p', { class: 'mute' }, L('Delete the list from this computer when you no longer need it.'))))
      }))
      label()
      place.replaceChildren(card(L('Result of the check. Nothing is saved yet.'), h('div', { class: 'row' }, tag(L`${of('ready').length} ready`, 'good'), tag(L`${of('known').length} already registered`), tag(L`${similar.length} possibly registered`, similar.length ? 'warn' : ''), tag(L`${failed.length} with errors`, failed.length ? 'bad' : ''))),
        similar.length && card(L('Possibly registered already'), h('p', { class: 'mute' }, L('Tick only those who are really a different person. The others are left out.')), similar.slice(0, 200).map((x) => h('label', { class: 'check item' }, h('input', { type: 'checkbox', onchange: (e) => { x.confirmed = e.target.checked; label() } }), h('span', {}, L`Row ${x.line}: ${nameOf(x)}`, h('div', { class: 'mute' }, x.inList ? L`Also in line ${x.inList} of the list` : x.similar.map((p) => `${p.name}, ${p.birthDate}, ${p.mrn}`).join('; ')))))),
        failed.length && card(L('Rows with errors'), h('p', { class: 'mute' }, L('Correct them in the list and choose it again. The others can be imported now.')), problems(failed)), h('p', {}, go))
    }
    const problems = (rows) => table([L('Line'), L('Patient'), L('Problem')], rows.slice(0, 200).map((x) => cells(String(x.line), nameOf(x), x.message ? E(x.message) : x.state === 'known' ? L('Already registered') : L('Possibly registered already'))))
    const example = () => { const a = h('a', { href: URL.createObjectURL(new Blob(['\uFEFFPatientennummer;Vorname;Nachname;Geburtsdatum;Geschlecht;Straße;PLZ;Ort;Telefon;E-Mail;Sprache\r\n'], { type: 'text/csv' })), download: 'patients.csv' }); document.body.append(a); a.click(); a.remove() }
    shell('patients', h('h1', {}, L('Import patients')), h('p', { class: 'mute' }, L('Export the patient list of your old program as a CSV file. First everything is only checked. Names, contact details and ID numbers are imported, medical records are not.')),
      card(null, h('div', { class: 'row' }, input, h('button', { class: 'small push', onclick: example }, L('Empty example list'))), h('p', { class: 'mute' }, L('In dates the day comes before the month, for example 31.12.1980. From Excel: "Save as", then "CSV UTF-8".'))), out)
  }

  // --- Status ---
  async function status() {
    const s = await api('/status'), old = (x, hours) => !x || Date.now() - new Date(x) > hours * 36e5
    const line = (state, text, more) => h('div', { class: 'item row' }, tag({ good: L('OK'), warn: L('Hint'), bad: L('To do') }[state], state), h('span', { class: 'grow' }, text, more ? h('div', { class: 'mute' }, more) : ''))
    const v = s.server
    shell('status', h('h1', {}, L('System')), h('br'), h('div', { class: 'two' },
      card(L('Safety of the data'),
        !v ? line('warn', L('Backups are made by the hosting service'), L('This page cannot check them. Test a restore regularly.')) : !v.backups ? line('bad', L('No backups are made'), L('Set BACKUP_KEY on the server.')) : line(old(v.lastBackup, 26) ? 'bad' : 'good', v.lastBackup ? L`Last backup: ${when(v.lastBackup)}` : L('No backup yet'), L('Copies must also be kept in another place.')),
        line(s.logIntact ? 'good' : 'bad', s.logIntact ? L('Access log is unchanged') : L('Access log was changed')), line(s.logCopy ? 'good' : 'warn', s.logCopy ? L('Access log has a second copy') : L('Access log has no second copy')),
        s.setupTokenLeft && line('warn', L('The setup token is still on the server'), L('It is no longer needed. Remove EHR_BOOTSTRAP_TOKEN.')), s.demo && line('bad', L('Example screens with invented data are on'), L('Remove DEMO on the server before patients use the site.'))),
      card(L('Technical services'),
        line(s.files ? 'good' : 'bad', s.files ? L('File storage works') : L('File storage is not set up on this server.')), v && line(v.freeGb === null ? 'warn' : v.freeGb < 5 ? 'bad' : 'good', v.freeGb === null ? L('Free disk space is unknown') : L`${v.freeGb.toLocaleString(UI.locale())} GB of disk space free`),
        !s.mail.ready ? line('warn', L('No emails are sent'), L('Patients get no confirmations and reminders.')) : line(s.mail.failed ? 'bad' : 'good', s.mail.failed ? L`${s.mail.failed} emails failed in the last 7 days` : L('Emails are sent'), [s.mail.lastSent && L`last one ${when(s.mail.lastSent)}`, s.mail.waiting && L`${s.mail.waiting} waiting`].filter(Boolean).join(', ')),
        line(s.videoRelay ? 'good' : 'warn', s.videoRelay ? L('Video relay is set up') : L('No video relay'), s.videoRelay ? '' : L('Some video calls will not connect, for example from company networks.')),
        s.openehr && line(s.openehr.failed ? 'bad' : 'good', s.openehr.failed ? L`openEHR: ${s.openehr.failed} records could not be sent` : L('openEHR server connected'), [s.openehr.host, L`${s.openehr.there} records there`, s.openehr.waiting && L`${s.openehr.waiting} waiting`, s.openehr.last && L`last one ${when(s.openehr.last)}`].filter(Boolean).join(', ')),
        s.fhir && line('good', L('Reading from another record system is set up'), s.fhir))),
    card(L('Contents'), h('p', {}, L`${s.counts.patients} patients, ${s.counts.files} files (${(s.counts.bytes / 1024 / 1024).toLocaleString(UI.locale(), { maximumFractionDigits: 0 })} MB)`), v && h('p', { class: 'mute' }, L`Running since ${when(v.startedAt)}`), s.version && h('p', { class: 'mute' }, L`Database version: ${s.version}`)))
  }
  return { password, account, importPage, status }
}
