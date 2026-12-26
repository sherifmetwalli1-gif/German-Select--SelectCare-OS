// Shared by the patient pages and the staff workspace. Loaded before either of them.
const UI = (() => {
  'use strict'
  const dicts = {}, store = { get: () => { try { return localStorage.getItem('ui_lang') } catch { return null } }, set: (v) => { try { localStorage.setItem('ui_lang', v) } catch { /* private mode */ } } }
  let lang = 'en'
  /**
   * Marks interface text for translation, as a call or as a template tag. Only marked text is ever looked up,
   * so names, diagnoses and other data can never be "translated".
   */
  function L(text, ...values) {
    const key = Array.isArray(text) ? text.map((t, i) => t + (i < values.length ? `{${i}}` : '')).join('') : text
    const found = dicts[lang]?.[key] ?? key
    return values.length ? found.replace(/\{(\d)\}/g, (_, i) => String(values[i])) : found
  }
  function setLang(v) {
    lang = dicts[v] ? v : 'en'
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }
  function begin(dictionaries) {
    Object.assign(dicts, { en: {} }, dictionaries)
    const asked = new URLSearchParams(location.search).get('lang')
    if (dicts[asked]) store.set(asked)
    setLang([asked, store.get(), (navigator.language || '').slice(0, 2)].find((x) => dicts[x]) || 'en')
  }
  /** Server messages are fixed English sentences. Unlisted ones stay English rather than being hidden. */
  const E = (message) => {
    if (/^\w+ is required\.$/.test(message)) return L('Please fill in all required fields.')
    if (lang !== 'en') {
      // These name a field in English, so they get a plain sentence instead.
      const general = [[/is in the future\.$/, 'A date lies in the future.'], [/must be a real date/, 'Please enter a valid date.'], [/must be a time /, 'Please enter a valid time.'], [/must be one of:/, 'Please choose one of the options.'], [/is too long \(/, 'One of the texts is too long.'], [/^The .* number has the wrong format\.$/, 'The ID number has the wrong format.']].find(([re]) => re.test(message))
      if (general) return L(general[1])
      const range = /^(.*) must be between (\S+) and (.*)\.$/.exec(message)
      if (range) return L`${L(range[1])} must be between ${range[2]} and ${range[3]}.`
    }
    return /^\w+ must have at least 12 characters\.$/.test(message) ? L('The password needs at least 12 characters.') : L(message || 'Something went wrong.')
  }

  // Everything goes through h(): strings become text nodes, never HTML.
  function h(tag, props, ...kids) {
    const el = document.createElement(tag)
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
      else if (k === 'value') el.value = v
      else el.setAttribute(k, v === true ? '' : v)
    }
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid)
    return el
  }
  let hide = null
  const toast = (m) => { const t = document.getElementById('toast'); clearTimeout(hide); t.textContent = m; t.className = 'on'; hide = setTimeout(() => (t.className = ''), 4000) }
  const locale = () => ({ de: 'de-DE', ar: 'ar-EG', en: 'en-GB' })[lang]
  const languages = (list, onChange) => h('select', { class: 'lang', 'aria-label': 'Sprache / Language', onchange: (e) => { store.set(e.target.value); setLang(e.target.value); onChange() } },
    list.map(([v, t]) => h('option', { value: v, selected: v === lang }, t)))
  /** "2027-03-28" as a readable day. Parsed as local noon, so no time zone can shift it. */
  const day = (date, o = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) => new Date(date + 'T12:00').toLocaleDateString(locale(), o)
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast(L('Copied')) } catch { prompt(L('Copy this text:'), t) } }
  return { L, E, h, toast, begin, languages, locale, day, copy, lang: () => lang }
})()
