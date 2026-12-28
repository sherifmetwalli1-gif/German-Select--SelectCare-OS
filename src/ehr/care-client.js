// Files in the record and follow-ups. Loaded before client.js, which passes in its helpers.
function createCare(helpers) {
  'use strict'
  const { me, api, guard, form, card, fold, tag, empty, can, when, shell, patient, staff, newTab } = helpers, { L, E, h, toast, day } = UI
  const short = (d) => day(d, { dateStyle: 'medium' }), write = can('clinical:write')
  const name = (r) => `${r.family_name}, ${r.given_name}`

  // --- Files ---
  const TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', dcm: 'application/dicom' }
  const CATEGORY = { report: L('Report or letter'), lab: L('Laboratory report'), imaging: L('X-ray, CT, MRI, ultrasound'), photo: L('Clinical photo'), consent: L('Signed consent form'), identity: L('Identity or insurance document'), other: L('Other document') }
  const size = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toLocaleString(UI.locale(), { maximumFractionDigits: 1 })} MB`)
  const typeOf = (f) => TYPES[f.name.split('.').pop().toLowerCase()] || ''

  function viewer(f) {
    const src = `/api/ehr/files/${f.id}/content`, opener = document.activeElement
    const close = () => { box.close(); box.remove(); opener?.focus() }
    let zoom = 1, turn = 0, body
    if (f.mime.startsWith('image/')) {
      const img = h('img', { src, alt: f.title, onerror: () => frame.replaceChildren(h('p', { class: 'err' }, L('This file cannot be shown. Sign in again or download it.'))) })
      // The sheet always has the size of the turned picture. So nothing of it can lie outside the area that can be scrolled to.
      const sheet = h('div', { class: 'sheet' }, img), frame = h('div', { class: 'frame', tabindex: '0' }, sheet)
      const apply = () => {
        const w = img.naturalWidth, ht = img.naturalHeight, side = turn % 180 !== 0
        if (!w) return
        const k = zoom * Math.min(frame.clientWidth / (side ? ht : w), frame.clientHeight / (side ? w : ht))
        Object.assign(sheet.style, { width: `${(side ? ht : w) * k}px`, height: `${(side ? w : ht) * k}px` })
        Object.assign(img.style, { width: `${w * k}px`, height: `${ht * k}px`, transform: `translate(-50%, -50%) rotate(${turn}deg)` })
      }
      img.addEventListener('load', apply); new ResizeObserver(apply).observe(frame)
      body = [h('div', { class: 'row' }, h('button', { onclick: () => { zoom = Math.max(0.25, zoom / 1.4); apply() }, 'aria-label': L('Smaller') }, '−'), h('button', { onclick: () => { zoom = Math.min(8, zoom * 1.4); apply() }, 'aria-label': L('Larger') }, '+'),
        h('button', { onclick: () => { turn = (turn + 90) % 360; apply() } }, L('Rotate'))), frame]
    } else body = h('iframe', { class: 'frame', src, title: f.title })
    const box = h('dialog', { class: 'viewer', 'aria-label': f.title, oncancel: (e) => { e.preventDefault(); close() } },
      h('div', { class: 'row' }, h('strong', {}, f.title), h('span', { class: 'mute' }, f.documentDate ? short(f.documentDate) : when(f.uploadedAt)), h('a', { class: 'button push', href: src, target: '_blank', rel: 'noopener' }, L('Open in a new window')), h('button', { class: 'main', onclick: close }, L('Close'))), body)
    document.body.append(box); box.showModal()
  }

  function files(id) {
    const list = h('div', {}), hint = h('div', { class: 'wide' })
    let photoConsent = true
    const load = async () => {
      if (!can('clinical:read')) return
      const r = await api(`/patients/${id}/files`)
      photoConsent = r.photoConsent
      if (!r.ready) list.replaceChildren(h('p', { class: 'box warn' }, L('File storage is not set up on this server.')))
      else list.replaceChildren(...(r.files.length ? r.files.map((f) => h('div', { class: 'item' },
        h('div', { class: 'row' }, h('strong', {}, f.title), tag(CATEGORY[f.category]), f.fromPatient && tag(f.seenAt ? L('From the patient') : L('New from the patient'), f.seenAt ? '' : 'warn'), h('span', { class: 'push row' },
          f.mime !== 'application/dicom' && h('button', { class: 'small', onclick: () => viewer(f) }, L('View')), h('a', { href: `/api/ehr/files/${f.id}/content?download=1`, download: f.fileName }, L('Download')), write && f.fromPatient && !f.seenAt && h('button', { class: 'small main', onclick: guard(async () => { await api(`/files/${f.id}/seen`, 'POST'); toast(L('Saved')); await load() }) }, L('Checked')), write && !f.fromPatient && shareButton('files', f, load))),
        h('div', { class: 'mute' }, [f.documentDate && L`Dated ${short(f.documentDate)}`, `${f.fileName}, ${size(f.size)}`, f.fromPatient ? L`sent by the patient, ${when(f.uploadedAt)}` : L`added by ${f.by}, ${when(f.uploadedAt)}`, f.seenAt && L`checked by ${f.seenBy}`].filter(Boolean).join(' · ')),
        write && fold(L('Entered by mistake'), () => form([['reason', L('Reason'), { required: true }]], L('Withdraw entry'), async (x) => { await api(`/files/${f.id}/withdraw`, 'POST', x); toast(L('Entry withdrawn')); await load() })))) : [empty(L('No files yet.'))]))
    }
    const add = () => {
      const input = h('input', { type: 'file', multiple: true, accept: '.pdf,.jpg,.jpeg,.png,.webp,.dcm,application/pdf,image/jpeg,image/png,image/webp' })
      const f = form([['category', L('Type'), { choices: Object.entries(CATEGORY) }], ['title', L('Title'), { required: true, max: 180 }], ['documentDate', L('Date of the document'), { type: 'date' }]], L('Add to the record'), async (x) => {
        const chosen = [...input.files]
        if (!chosen.length) throw new Error(L('Choose a file first.'))
        if (!x.title.trim()) throw new Error(L('Please fill in all required fields.'))
        for (const one of chosen) {
          if (!typeOf(one)) throw new Error('Only PDF, JPEG, PNG, WebP and DICOM files can be stored.')
          if (one.size > 25 * 1024 * 1024) throw new Error('The file is too large (maximum 25 MB).')
        }
        // One after the other. If one fails, the stored ones leave the selection, so nothing is added twice.
        for (let i = 0; i < chosen.length; i++) {
          const about = { ...x, title: chosen.length > 1 ? `${x.title} (${i + 1}/${chosen.length})` : x.title, fileName: chosen[i].name }
          try {
            const r = await fetch(`/api/ehr/patients/${id}/files`, { method: 'POST', headers: { 'Content-Type': typeOf(chosen[i]), 'X-File': encodeURIComponent(JSON.stringify(about)) }, body: chosen[i] }), j = await r.json().catch(() => ({}))
            if (!r.ok) throw new Error(E(j.message || 'Something went wrong.'))
          } catch (e) {
            if (i) { await load(); const rest = new DataTransfer(); chosen.slice(i).forEach((o) => rest.items.add(o)); input.files = rest.files; throw new Error(L`${i} of ${chosen.length} files are stored. The rest is still selected: ${e.message}`) }
            throw e
          }
        }
        toast(L('Saved')); input.value = ''; f.inputs.title.value = ''; await load()
      })
      const check = () => hint.replaceChildren(...(f.inputs.category.value === 'photo' && can('clinical:read') && !photoConsent ? [h('p', { class: 'box warn' }, L('No consent to photographs is recorded. Record it under Privacy first.'))] : []))
      f.inputs.category.addEventListener('change', check)
      f.prepend(h('label', { class: 'wide' }, h('span', {}, L('Files (PDF, JPEG, PNG, WebP, DICOM, up to 25 MB each) *')), input), hint)
      return f
    }
    guard(load)()
    return h('div', {}, can('patient:write') && card(L('Add files'), h('p', { class: 'mute' }, L('On a phone or tablet you can take a photo of a document directly.')), add()),
      can('clinical:read') ? card(L('Files'), list) : h('p', { class: 'mute' }, L('You can add documents. Doctors and nurses can open them.')))
  }

  // --- Online access of the patient ---
  /** Files and letters: visible to the patient or not, and whether they opened it. */
  function shareButton(kind, x, reload) {
    const go = (path, text) => guard(async () => { const r = await api(`/${kind}/${x.id}/${path}`, 'POST'); toast(r && !r.connected ? L('Shared. The patient sees it once their account is connected.') : text); await reload() })
    return x.sharedAt ? h('span', { class: 'row' }, tag(x.openedAt ? L`Opened by the patient, ${when(x.openedAt)}` : L('Shared with the patient'), 'good'), h('button', { class: 'small', onclick: go('unshare', L('No longer shared')) }, L('Take back')))
      : h('button', { class: 'small', onclick: (e) => confirm(L('Show this document to the patient in their online account?')) && go('share', L('Shared'))(e) }, L('Share with the patient'))
  }
  function online(id) {
    const box = h('div', {})
    const load = async (code) => {
      const r = await api(`/patients/${id}/portal`)
      const end = () => h('button', { class: 'small', onclick: guard(async () => { if (!confirm(L('End online access? The patient can no longer open shared documents.'))) return; await api(`/patients/${id}/portal/disconnect`, 'POST'); toast(L('Online access ended')); await load() }) }, r.account ? L('Disconnect') : L('Cancel the code'))
      const text = code && [L('Your access to the documents of the clinic:'), `1. ${location.origin}/account`, L('2. Create an account or sign in.'), L`3. Under "My documents" enter this code and your birth date: ${code.code}`, L`The code works once and for ${code.days} days. Do not pass it on.`].join('\n')
      box.replaceChildren(card(L('Online access'), h('p', { class: 'mute' }, L('With an account, the patient sees the files and letters you share, and can send you documents. Nothing else in the record is visible.')),
        code && h('div', { class: 'box good' }, h('p', { class: 'pre' }, text), h('div', { class: 'row' }, h('button', { class: 'main', onclick: () => UI.copy(text) }, L('Copy')), h('button', { onclick: () => sheet(h('p', { class: 'pre' }, text)) }, L('Print'))), h('p', { class: 'mute' }, L('The code is shown only now.'))),
        r.account ? h('div', { class: 'row' }, tag(L('Connected'), 'good'), `${r.account.name}, ${r.account.email}`, h('span', { class: 'mute' }, L`since ${when(r.account.since)}`), end(), r.account.sameEmail === false && h('p', { class: 'box warn' }, L('This account uses another email than the record. Ask the patient whether it is theirs. If not, disconnect it.')))
          : [r.codeUntil && !code && h('div', { class: 'row' }, tag(L('Code given out'), 'warn'), L`valid until ${when(r.codeUntil)}`, end()),
            !code && form([['identityChecked', L('I have checked who the person is, for example with an ID card. For children: also that this is a parent or guardian.'), { type: 'checkbox', wide: true }]], L('Create access code'), async (x) => load(await api(`/patients/${id}/portal/code`, 'POST', x)))]))
    }
    guard(load)()
    return box
  }
  const newFiles = (rows) => (rows.length ? card(L`New documents from patients (${rows.reduce((n, r) => n + r.n, 0)})`, rows.map((r) => h('div', { class: 'item row' }, h('strong', {}, name(r)), h('span', { class: 'mute' }, L`${r.n} since ${when(r.since)}`), h('button', { class: 'small push', onclick: guard(() => { newTab('files'); return patient(r.patient_id) }) }, L('Open'))))) : null)

  // --- Printing ---
  function sheet(...content) {
    const page = h('div', { class: 'letter' }, h('img', { src: '/static/images/brand/german-select-logo.png', alt: 'German Select' }), h('p', {}, me.facility), content)
    const print = () => { document.body.append(page); addEventListener('afterprint', () => page.remove(), { once: true }); window.print() }
    const img = page.querySelector('img'); if (img.complete) print(); else img.onload = img.onerror = print
  }
  /** The record on paper or as a PDF: for the patient, or for a colleague who treats them next. */
  async function printRecord(d, { fullName, nice }) {
    const p = d.patient, files = (await api(`/patients/${p.id}/files`)).files
    await api(`/patients/${p.id}/print`, 'POST')
    const part = (title, rows) => rows.length ? [h('h2', {}, title), h('ul', {}, rows.map((r) => h('li', {}, r)))] : null, date = (x) => (x ? short(x.slice(0, 10)) : ''), join = (...x) => x.filter(Boolean).join(', ')
    const sets = new Map()
    for (const o of d.observations) { const k = o.set_id || o.id; sets.set(k, [...(sets.get(k) || []), o]) }
    // Drafts and psychotherapy notes stay out, as does everything withdrawn.
    const notes = d.notes.filter((n) => n.status === 'signed' && n.body && n.type !== 'psychotherapy'), hidden = d.notes.filter((n) => n.type === 'psychotherapy').length
    sheet(h('h1', {}, L('Patient record')), h('p', {}, h('strong', {}, fullName(p)), h('br'), join(p.mrn, L`born ${date(p.birth_date)}`, nice(p.sex)), h('br'), join(p.address, p.phone, p.email)), h('p', { class: 'mute' }, L`Printed on ${short(new Date().toLocaleDateString('sv-SE'))} by ${me.name}`),
      part(L('Allergies'), d.allergies.length ? d.allergies.map((a) => join(a.substance, a.reaction, nice(a.severity))) : [p.allergy_status === 'none_known' ? L('No known allergies') : L('Allergy status not recorded')]),
      part(L('Diagnoses'), d.problems.map((x) => join(`${x.icd10} ${x.description}`, x.onset_date && L`Since ${date(x.onset_date)}`, x.status === 'resolved' && nice('resolved')))),
      part(L('Medication'), d.prescriptions.map((x) => join(x.drug_name, x.dose, x.frequency, date(x.prescribed_at), nice(x.status)))),
      part(L('Taken elsewhere'), d.outsideMedicines.map((x) => join(x.name, x.dosage, x.since && L`Since ${date(x.since)}`, x.source))),
      part(L('Family and social history'), d.history.map((x) => `${nice(x.kind)}: ${x.topic}, ${x.detail}`)), part(L('Procedures'), d.procedures.map((x) => join(date(x.performed_on), x.description, x.code))), part(L('Vaccinations'), d.immunizations.map((x) => join(date(x.occurred_on), x.vaccine, x.lot && L`lot ${x.lot}`, x.status === 'refused' && L('Refused')))),
      part(L('Implants and products'), d.devices.map((x) => join(date(x.used_on), `${x.manufacturer} ${x.name}`, x.lot && L`lot ${x.lot}`))), part(L('Orders and results'), d.orders.map((x) => join(date(x.ordered_at), x.description, nice(x.status)))),
      part(L('Measurements and laboratory values'), [...sets.values()].map((s) => `${date(s[0].recorded_at)}: ${s.map((o) => `${L(o.label)} ${L(String(o.value))}${o.unit ? ' ' + o.unit.replace('mm[Hg]', 'mmHg').replace('Cel', '°C').replace('{score}', '') : ''}`).join(', ')}`)),
      part(L('Visits'), d.encounters.map((x) => join(date(x.started_at), nice(x.type), x.reason, x.clinician))),
      notes.length ? [h('h2', {}, L('Notes')), notes.map((n) => [h('p', {}, h('strong', {}, join(date(n.signed_at || n.created_at), nice(n.type), n.author))), h('p', { class: 'pre' }, n.body)])] : null, hidden ? h('p', { class: 'mute' }, L('Psychotherapy notes exist and are not part of this printout.')) : null,
      d.letters.length ? [h('h2', {}, L('Letters')), d.letters.map((l) => [h('p', {}, h('strong', {}, join(date(l.signed_at), l.subject, l.author))), h('p', { class: 'pre' }, l.body)])] : null,
      part(L('Files, kept separately'), files.map((f) => join(date(f.documentDate || f.uploadedAt), CATEGORY[f.category], f.title))))
  }

  // --- Follow-ups ---
  const KIND = { checkup: L('Check-up'), call: L('Phone call'), result: L('Waiting for a result'), document: L('Missing document'), other: L('Other') }
  const people = (desk) => [['', L('Whoever has time')], ...staff().filter((s) => (s.active ?? 1) && (desk ? ['physician', 'nurse', 'reception'] : ['physician', 'nurse']).includes(s.role)).map((s) => [s.id, s.name])]

  function line(r, today, reload, withPatient) {
    const open = r.status === 'open', late = open && r.dueOn < today
    const send = (path) => async (x) => { await api(`/follow-ups/${r.id}/${path}`, 'POST', x); toast(L('Saved')); await reload() }
    return h('div', { class: 'item' },
      h('div', { class: 'row' }, tag(open ? short(r.dueOn) : r.status === 'done' ? L('Done') : L('Cancelled'), late ? 'bad' : r.status === 'done' ? 'good' : open && r.dueOn === today ? 'warn' : ''),
        withPatient && h('button', { class: 'small', onclick: guard(() => { newTab('follow-ups'); return patient(r.patientId) }) }, name(r)), h('strong', {}, KIND[r.kind]), h('span', {}, r.title), r.forDesk && tag(L('Reception')), late && h('span', { class: 'err' }, L('Overdue'))),
      h('div', { class: 'mute' }, [r.assignee ? L`For ${r.assignee}` : L('For whoever has time'), withPatient && r.phone, L`entered by ${r.by}`, r.closedBy && `${r.closedBy}, ${when(r.closedAt)}`].filter(Boolean).join(' · ')),
      r.outcome && h('p', { class: 'pre' }, r.outcome),
      open && (write || (r.forDesk && can('patient:write'))) && h('div', { class: 'row' },
        fold(L('Done'), () => form([['outcome', L('Result (optional)'), { wide: true, max: 1000 }]], L('Mark as done'), send('done'))),
        fold(L('Move'), () => form([['dueOn', L('Due on'), { type: 'date', required: true, value: late ? today : r.dueOn }], ['assignedTo', L('Responsible'), { choices: people(r.forDesk), value: r.assignedTo || '' }]], L('Save'), send('move'))),
        fold(L('Cancel follow-up'), () => form([['outcome', L('Reason'), { required: true, wide: true }]], L('Cancel follow-up'), send('cancel')))))
  }

  function inRecord(id) {
    const list = h('div', {})
    const load = async () => { const r = await api(`/patients/${id}/follow-ups`); list.replaceChildren(...(r.rows.length ? r.rows.map((x) => line(x, r.today, load)) : [empty(L('No follow-ups.'))])) }
    const add = () => {
      const f = form([
        ['kind', L('Type'), { choices: Object.entries(KIND) }], ['title', L('What has to happen'), { required: true, wide: true, max: 300 }], ['dueOn', L('Due on'), { type: 'date', required: true }], ['assignedTo', L('Responsible'), { choices: people(!write) }],
        ['everyMonths', L('Repeat'), { choices: [['', L('Once')], ['1', L('Every month')], ['3', L('Every 3 months')], ['6', L('Every 6 months')], ['12', L('Every year')]] }], ['times', L('How many dates'), { mode: 'numeric', value: '1', max: 2 }],
        ...(write ? [['forDesk', L('Reception may see and finish it. Write nothing medical here.'), { type: 'checkbox', wide: true }]] : []),
      ], L('Save'), async (x) => { await api(`/patients/${id}/follow-ups`, 'POST', { ...x, times: x.everyMonths ? x.times : 1 }); toast(L('Saved')); f.inputs.title.value = ''; await load() })
      const repeat = () => { f.inputs.times.closest('label').hidden = !f.inputs.everyMonths.value }
      f.inputs.everyMonths.addEventListener('change', () => { if (f.inputs.everyMonths.value && f.inputs.times.value === '1') f.inputs.times.value = '4'; repeat() }); repeat()
      f.inputs.forDesk?.addEventListener('change', () => { const s = f.inputs.assignedTo, was = s.value; s.replaceChildren(...people(f.inputs.forDesk.checked).map(([v, t]) => h('option', { value: v, selected: v === was }, t))) })
      return f
    }
    guard(load)()
    return h('div', {}, can('patient:write') && card(null, fold(L('New follow-up'), add)), card(L('Follow-ups'), list))
  }

  async function page(show = 'due') {
    const r = await api('/follow-ups?show=' + show), TABS = { due: L('Due'), later: L('Later'), closed: L('Closed') }
    shell('followups', h('h1', {}, L('Follow-ups')), h('p', { class: 'mute' }, L('New follow-ups are entered in the patient record.')),
      h('div', { class: 'tabs', role: 'tablist' }, Object.entries(TABS).map(([k, t]) => h('button', { role: 'tab', 'aria-selected': String(k === show), onclick: guard(() => page(k)) }, t))),
      card(null, r.rows.length ? r.rows.map((x) => line(x, r.today, () => page(show), true)) : empty(show === 'due' ? L('Nothing is due.') : L('No entries.'))))
  }
  const dueCard = (rows) => card(L`Follow-ups due (${rows.length})`, rows.length ? [rows.slice(0, 8).map((r) => h('div', { class: 'item row' }, tag(short(r.dueOn), 'warn'), h('strong', {}, name(r)), `${KIND[r.kind]}: ${r.title}`, h('button', { class: 'small push', onclick: guard(() => { newTab('follow-ups'); return patient(r.patientId) }) }, L('Open')))),
    h('button', { onclick: guard(() => page()) }, L('Show all'))] : empty(L('Nothing is due.')))

  return { files, inRecord, page, dueCard, online, shareButton, newFiles, printRecord }
}
