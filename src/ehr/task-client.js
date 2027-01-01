// Tasks of the team that belong to no patient. Loaded before client.js, which passes in its helpers.
function createTasks(helpers) {
  'use strict'
  const { me, api, guard, form, card, fold, tag, empty, when, shell, staff } = helpers, { L, h, toast, day } = UI
  const short = (d) => day(d, { dateStyle: 'medium' })
  const people = () => [['', L('Whoever has time')], ...staff().filter((s) => (s.active ?? 1) && ['admin', 'physician', 'nurse', 'reception'].includes(s.role)).map((s) => [s.id, s.name])]

  function line(t, today, again) {
    const open = t.status === 'open', late = open && t.dueOn < today
    const send = (path, more) => async (x) => { await api(`/tasks/${t.id}/${path}`, 'POST', { ...x, ...more, version: t.version }); toast(L('Saved')); await again() }
    return h('div', { class: 'item' },
      h('div', { class: 'row' }, tag(open ? (late ? L`Overdue since ${short(t.dueOn)}` : short(t.dueOn)) : t.status === 'done' ? L('Done') : L('Cancelled'), late ? 'bad' : t.status === 'done' ? 'good' : open && t.dueOn === today ? 'warn' : ''), h('strong', {}, t.title), open && t.urgent && tag(L('Urgent'), 'bad')),
      t.details && h('p', { class: 'pre' }, t.details),
      h('div', { class: 'mute' }, [t.assignee ? L`For ${t.assignee}` : L('For whoever has time'), L`entered by ${t.by}`, t.closedBy && `${t.closedBy}, ${when(t.closedAt)}`].filter(Boolean).join(' · ')), t.outcome && h('p', { class: 'pre' }, t.outcome),
      h('div', { class: 'row' }, open ? [
        fold(L('Done'), () => form([['outcome', L('Result (optional)'), { wide: true, max: 1000 }]], L('Mark as done'), send('close', { status: 'done' }))),
        fold(L('Move'), () => form([['dueOn', L('Due on'), { type: 'date', required: true, value: late ? today : t.dueOn }], ['assignedTo', L('Responsible'), { choices: people(), value: t.assignedTo || '' }]], L('Save'), send('move'))),
        fold(L('Cancel task'), () => form([['outcome', L('Reason'), { required: true, wide: true, max: 1000 }]], L('Cancel task'), send('close', { status: 'cancelled' })))]
        : h('button', { class: 'small', onclick: guard(() => send('reopen')()) }, L('Open again'))))
  }

  async function page(show = 'mine') {
    const r = await api('/tasks?show=' + show), TABS = { mine: L('For me'), all: L('Whole team'), closed: L('Closed') }, late = r.rows.filter((t) => t.status === 'open' && t.dueOn < r.today).length
    shell('tasks', h('h1', {}, L('Team tasks')), h('p', { class: 'mute' }, L('For everything that belongs to no patient. Write no patient names here, use follow-ups in the record for that.')),
      h('div', { class: 'tabs', role: 'tablist' }, Object.entries(TABS).map(([k, t]) => h('button', { role: 'tab', 'aria-selected': String(k === show), onclick: guard(() => page(k)) }, t))),
      late > 0 && h('p', { class: 'box bad' }, L`${late} overdue`),
      card(null, r.rows.length ? r.rows.map((t) => line(t, r.today, () => page(show))) : empty(show === 'closed' ? L('No entries.') : L('Nothing to do.'))),
      card(null, fold(L('New task'), () => form([['title', L('What has to happen'), { required: true, wide: true, max: 200 }], ['dueOn', L('Due on'), { type: 'date', required: true, value: r.today }], ['assignedTo', L('Responsible'), { choices: people(), value: me.id }], ['details', L('Details'), { type: 'area', wide: true, max: 2000 }], ['urgent', L('Urgent'), { type: 'checkbox', wide: true }]],
        L('Save'), async (x) => { await api('/tasks', 'POST', x); toast(L('Saved')); await page(x.assignedTo && x.assignedTo !== me.id ? 'all' : show === 'closed' ? 'mine' : show) }))))
  }
  return { page }
}
