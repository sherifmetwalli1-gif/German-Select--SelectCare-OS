import type { Context } from 'hono'
import { html } from 'hono/html'
import { LEGAL } from '../data/legal'

const ROWS = [
  ['legalForm', 'Rechtsform', 'Legal form'], ['representative', 'Vertreten durch', 'Represented by'], ['register', 'Registereintrag', 'Register entry'],
  ['vatId', 'Umsatzsteuer-ID oder Wirtschafts-ID', 'VAT ID or business ID'], ['authority', 'Zuständige Aufsichtsbehörde', 'Supervisory authority'],
  ['profession', 'Kammer, Berufsbezeichnung und Berufsrecht', 'Chamber, professional title and rules'],
] as const

/** Impressum in German and English. No scripts and nothing loaded from other sites. */
export function impressumPage(c: Context<any>) {
  const de = c.req.query('lang') !== 'en', t = (german: string, english: string) => (de ? german : english)
  c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
  const known = ROWS.filter(([k]) => LEGAL[k]), missing = ROWS.filter(([k]) => LEGAL[k] === null)
  return c.html(html`<!DOCTYPE html>
<html lang="${de ? 'de' : 'en'}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${t('Impressum', 'Legal notice')} | SelectCare OS</title>
<style>body{margin:0;background:#faf8f5;color:#1a1a2e;font:16px/1.6 system-ui,sans-serif}header{background:#1a1a2e;padding:12px 20px}header img{width:64px;height:auto;display:block}main{max-width:680px;margin:0 auto;padding:24px 20px 64px}h2{font-size:18px;margin:28px 0 4px}p{margin:4px 0}a{color:inherit}.note{background:#fff5dc;border:1px solid #c9a227;border-radius:8px;padding:12px 16px;margin-top:28px}</style></head>
<body><header><a href="/"><img src="/static/images/brand/german-select-emblem.png" alt="German Select"></a></header>
<main><p><a href="${de ? '/impressum?lang=en' : '/impressum'}">${de ? 'English' : 'Deutsch'}</a></p>
<h1>${t('Impressum', 'Legal notice')}</h1><p>${t('Angaben gemäß § 5 DDG', 'Information under section 5 of the German Digital Services Act (DDG)')}</p>
<h2>${t('Anbieter', 'Provider')}</h2><p>${LEGAL.name}${LEGAL.address.map((line) => html`<br>${line}`)}</p>
<h2>${t('Kontakt', 'Contact')}</h2>${LEGAL.phones.map((p) => html`<p>${t('Telefon', 'Phone')}: <a href="tel:${p.replace(/ /g, '')}">${p}</a></p>`)}<p>E-Mail: <a href="mailto:${LEGAL.email}">${LEGAL.email}</a></p><p>Website: <a href="${LEGAL.website}">${LEGAL.website}</a></p>
${known.map(([k, a, b]) => html`<h2>${t(a, b)}</h2><p style="white-space:pre-line">${LEGAL[k]}</p>`)}
${missing.length ? html`<div class="note"><strong>${t('Diese Angaben werden noch ergänzt:', 'These details are still to be added:')}</strong> ${missing.map(([, a, b]) => t(a, b)).join('; ')}.</div>` : ''}
</main></body></html>`)
}
