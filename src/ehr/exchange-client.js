// Connections of one record to other systems. Loaded before client.js, which passes in its helpers.
function createExchange(helpers) {
  'use strict'
  const { api, guard, form, card, tag, empty, can, when } = helpers, { L, E, h, toast, day } = UI
  const write = can('clinical:write'), short = (d) => day(d, { dateStyle: 'medium' })
  const KIND = { allergy: L('Allergies'), problem: L('Diagnoses'), medicine: L('Medicines'), immunization: L('Vaccinations'), procedure: L('Procedures') }
  const WHY = { opted_out: L('The patient objects to exchange with other systems.'), vip: L('Records of VIP patients are never sent.'), restricted: L('Restricted records are never sent.') }
  const DONE = { sent: L('Summary sent'), unchanged: L('Nothing has changed since the last time'), removed: L('Summary removed there'), excluded: L('This record is not sent') }
  /** "(source: OpenEMR)" behind an entry that was taken over */
  const origin = (x) => (x.source ? ` (${L`source: ${x.source}`})` : '')

  function inRecord(id, reload) {
    const out = h('div', {}), found = h('div', {}), fetchBox = h('div', {})

    const showOut = (o) => out.replaceChildren(card(L('Summary for openEHR'), ...(!o ? [empty(L('No openEHR server is set up.'))] : [
      h('p', { class: 'row' }, o.excluded ? tag(L('Not sent'), 'warn') : o.error ? tag(L('Not up to date'), 'bad') : o.sentAt ? tag(L('Sent'), 'good') : tag(L('Not sent yet')), h('span', {}, o.excluded ? WHY[o.excluded] : o.sentAt ? L`Version ${o.version}, ${when(o.sentAt)}` : '')),
      !o.excluded && o.error && h('p', { class: 'err' }, E(o.error)),
      h('p', { class: 'mute' }, L`Changes go to ${o.host} by themselves every few minutes: allergies, diagnoses, medicines, vaccinations, procedures, implants, laboratory values and the newest measurements. No name, address or birth date.`),
      write && (!o.excluded || o.sentAt) && h('button', { onclick: guard(async () => { const r = await api(`/patients/${id}/openehr`, 'POST', {}); toast(DONE[r.state]); showOut((await api(`/patients/${id}/exchange`)).openehr) }) }, o.excluded ? L('Remove there now') : L('Send now'))].filter(Boolean))))

    const input = (type, value, label, max) => h('input', { type, value: value || '', 'aria-label': label, maxlength: max })
    /** What a person ticks, and what is still missing for the record. */
    function line(x) {
      const tick = h('input', { type: 'checkbox', checked: !x.known }), need = []
      const ask = (key, el, label) => { need.push([key, el, label]); return h('label', {}, h('span', {}, label), el) }
      const title = x.substance || x.description || x.name || x.vaccine, date = x.onsetDate || x.since || x.occurredOn || x.performedOn
      const more = [x.icd10, x.reaction, x.severity && x.severity !== 'unknown' && helpers.nice(x.severity), x.dosage, x.code, x.lot && L`lot ${x.lot}`, date && short(date), x.status === 'resolved' && helpers.nice('resolved')].filter(Boolean).join(', ')
      const el = h('div', { class: 'item' }, h('label', { class: 'check' }, tick, h('span', {}, h('strong', {}, title), more && title !== more ? ', ' + more : '', ' ', x.known ? tag(L('Already in the record')) : '')),
        !x.known && h('div', { class: 'row' }, x.kind === 'problem' && !x.icd10 && ask('icd10', input('text', '', L('ICD-10 code'), 10), L('ICD-10 code')), x.kind === 'immunization' && !x.occurredOn && ask('occurredOn', input('date', '', L('Date')), L('Date')), x.kind === 'procedure' && !x.performedOn && ask('performedOn', input('date', '', L('Date')), L('Date'))))
      if (x.known) tick.disabled = true
      return { el, kind: x.kind, get: () => {
        if (!tick.checked) return null
        const { known: _, ...item } = x
        for (const [key, field, label] of need) { if (!field.value.trim()) { field.focus(); throw new Error(L`${title}: please fill in "${label}" or untick it.`) } item[key] = field.value.trim() }
        return item
      } }
    }
    function propose(r) {
      const lines = r.items.map(line), err = h('p', { class: 'err', role: 'alert' }), person = r.person, sure = h('input', { type: 'checkbox' })
      const save = h('button', { class: 'main', onclick: async () => {
        err.textContent = ''; save.disabled = true
        try {
          if (r.check && !sure.checked) throw new Error(L('Confirm first that this is the same person.'))
          const items = lines.map((l) => l.get()).filter(Boolean)
          if (!items.length) throw new Error(L('Tick at least one entry.'))
          const done = await api(`/patients/${id}/import`, 'POST', { source: r.source, items })
          toast(L`${done.added} entries taken over`); await reload()
        } catch (e) { err.textContent = E(e.message) } finally { save.disabled = false }
      } }, L('Take over the ticked entries'))
      found.replaceChildren(card(L`Found in ${r.source}`,
        h('p', {}, person ? [person.given, person.family].filter(Boolean).join(' ') + (person.birthDate ? ', ' + L`born ${short(person.birthDate)}` : '') : L('The file does not say who it is about.')),
        r.check && h('label', { class: 'check box warn' }, sure, h('span', {}, L('Name or birth date is missing or different. I have checked that this is the same person.'))),
        ...(lines.length ? [...Object.keys(KIND).flatMap((k) => { const of = lines.filter((l) => l.kind === k); return of.length ? [h('h3', {}, KIND[k]), of.map((l) => l.el)] : [] }), err, h('p', {}, save)] : [empty(L('No entries that can be taken over.'))]),
        r.left > 0 && h('p', { class: 'mute' }, L`${r.left} entries are left out because they are finished, refuted or incomplete.`), h('p', { class: 'mute' }, L('Measurements and laboratory values are not taken over. Add the report as a file.'))))
      found.scrollIntoView({ block: 'start' })
    }

    const file = h('input', { type: 'file', accept: '.json,application/json,application/fhir+json' })
    const byFile = form([], L('Read the file'), async () => {
      const f = file.files[0]
      if (!f) throw new Error(L('Choose a file first.'))
      if (f.size > 5 * 1024 * 1024) throw new Error('The file is too large (at most 5 MB).')
      propose(await api(`/patients/${id}/import/file`, 'POST', new Blob([f], { type: 'application/json' })))
    })
    byFile.prepend(h('label', { class: 'wide' }, h('span', {}, L('FHIR file (JSON) of this patient')), file))

    const showFetch = (s) => {
      const people = h('div', {}), look = h('button', { onclick: guard(async () => {
        look.disabled = true
        try {
          const r = await api(`/patients/${id}/import/server`, 'POST', {})
          people.replaceChildren(...(r.people.length ? r.people.map((x) => h('div', { class: 'item row' }, h('span', {}, h('strong', {}, x.name), `, ${short(x.birthDate)}${x.sex ? ', ' + helpers.nice(x.sex) : ''}`), h('button', { class: 'small push', onclick: guard(async () => propose(await api(`/patients/${id}/import/server`, 'POST', { record: x.record }))) }, L('Show entries')))) : [empty(L('Nobody there has this family name and birth date.'))]))
        } finally { look.disabled = false }
      }) }, L`Search in ${s.name}`)
      fetchBox.replaceChildren(h('br'), h('p', { class: 'mute' }, L`Asks ${s.host} for this family name and birth date. The search is noted in the access log.`), look, people)
    }
    async function load() { const r = await api(`/patients/${id}/exchange`); showOut(r.openehr); if (write && r.fhir) showFetch(r.fhir) }
    guard(load)()
    return h('div', {}, out, write && card(L('Take over from another system'), byFile, fetchBox), found)
  }

  function outside(d, id, { fold, post, withdraw }) {
    return card(L('Taken elsewhere'), h('p', { class: 'mute' }, L('Medicines the patient takes that nobody here prescribed. They count in the safety check.')),
      d.outsideMedicines.length ? d.outsideMedicines.map((m) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('strong', {}, m.name), m.dosage || ''), h('div', { class: 'mute' }, [m.since && L`Since ${short(m.since)}`, m.source && L`source: ${m.source}`].filter(Boolean).join(', ')), write && withdraw('medicines', m))) : empty(L('Nothing recorded.')),
      write && fold(L('Add medicine'), () => form([['name', L('Medicine'), { required: true, max: 200 }], ['dosage', L('Dose and times'), { max: 200 }], ['since', L('Since'), { type: 'date' }], ['source', L('Who says so, for example the patient or the family doctor'), { max: 60, wide: true }]], L('Add'), post(`/patients/${id}/medicines`))))
  }
  return { inRecord, outside, origin }
}
