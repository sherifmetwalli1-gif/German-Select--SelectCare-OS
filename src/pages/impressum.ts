import type { Context } from 'hono'
import { html } from 'hono/html'
import { LEGAL } from '../data/legal'

const ROWS = [
  ['legalForm', 'Rechtsform', 'Legal form'], ['representative', 'Vertreten durch', 'Represented by'], ['register', 'Registereintrag', 'Register entry'],
  ['vatId', 'Umsatzsteuer-ID oder Wirtschafts-ID', 'VAT ID or business ID'], ['authority', 'Zuständige Aufsichtsbehörde', 'Supervisory authority'],
  ['profession', 'Kammer, Berufsbezeichnung und Berufsrecht', 'Chamber, professional title and rules'],
] as const

const EXTRA = [
  ['editor', 'Verantwortlich für redaktionelle Inhalte (§ 18 Abs. 2 MStV)', 'Responsible for editorial content (section 18 (2) MStV)'],
  ['disputes', 'Verbraucherstreitbeilegung', 'Consumer dispute resolution'], ['insurance', 'Berufshaftpflichtversicherung', 'Professional liability insurance'],
] as const

const NOTES = [
  ['Unsere Leistung', 'German Select koordiniert medizinische Leistungen. Die Behandlung selbst übernehmen zugelassene Ärztinnen und Ärzte.',
    'Our service', 'German Select coordinates medical services. The treatment itself is provided by licensed physicians.'],
  ['Medizinische Informationen', 'Die Texte auf dieser Website informieren allgemein. Sie ersetzen keine ärztliche Untersuchung oder Beratung. Wählen Sie im Notfall die örtliche Notrufnummer, in Deutschland 112.',
    'Medical information', 'The texts on this website give general information. They do not replace an examination or advice by a doctor. In an emergency, call your local emergency number, in Germany 112.'],
  ['Eigene Inhalte', 'Für unsere eigenen Inhalte sind wir nach den allgemeinen Gesetzen verantwortlich. Wenn Sie einen Fehler oder einen Rechtsverstoß bemerken, schreiben Sie uns bitte. Wir prüfen Ihren Hinweis und korrigieren oder entfernen den Inhalt, wenn er berechtigt ist.',
    'Our content', 'We are responsible for our own content under the general laws. If you notice a mistake or a violation of the law, please write to us. We will check it and correct or remove the content if you are right.'],
  ['Links zu anderen Websites', 'Für verlinkte Websites sind deren Betreiber verantwortlich. Auf ihre Inhalte haben wir keinen Einfluss. Erfahren wir von einem rechtswidrigen Inhalt, entfernen wir den Link.',
    'Links to other websites', 'The operators of linked websites are responsible for them. We have no influence on their content. If we learn of unlawful content, we remove the link.'],
  ['Urheberrecht', 'Texte, Bilder und Logos auf dieser Website sind urheberrechtlich oder als Marke geschützt, soweit das Gesetz es vorsieht. Wer sie über das gesetzlich Erlaubte hinaus nutzen möchte, braucht die Zustimmung der jeweiligen Rechteinhaber.',
    'Copyright', 'Texts, images and logos on this website are protected by copyright or as trade marks where the law provides for it. Any use beyond what the law allows needs the consent of the respective owner.'],
] as const

/** Page frame for the Impressum and the privacy notice: no scripts, nothing loaded from other sites. */
export function legalPage(c: Context<any>, path: string, title: [string, string], body: unknown) {
  const de = c.req.query('lang') !== 'en', name = title[de ? 0 : 1]
  c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
  return c.html(html`<!DOCTYPE html>
<html lang="${de ? 'de' : 'en'}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${name} | German Select</title>
<style>body{margin:0;background:#faf8f5;color:#1a1a2e;font:16px/1.6 system-ui,sans-serif}header{background:#1a1a2e;padding:12px 20px}header img{width:64px;height:auto;display:block}main{max-width:680px;margin:0 auto;padding:24px 20px 64px}h2{font-size:18px;margin:28px 0 4px}p{margin:4px 0}a{color:inherit}.note{background:#fff5dc;border:1px solid #c9a227;border-radius:8px;padding:12px 16px;margin-top:28px}</style></head>
<body><header><a href="/"><img src="/static/images/brand/german-select-emblem.png" alt="German Select"></a></header>
<main><p><a href="${path}${de ? '?lang=en' : ''}">${de ? 'English' : 'Deutsch'}</a></p>
<h1>${name}</h1>${body}
</main></body></html>`)
}

/** Impressum in German and English. No scripts and nothing loaded from other sites. */
export function impressumPage(c: Context<any>) {
  const de = c.req.query('lang') !== 'en', t = (german: string, english: string) => (de ? german : english)
  const known = [...ROWS, ...EXTRA].filter(([k]) => LEGAL[k]), missing = ROWS.filter(([k]) => LEGAL[k] === null)
  return legalPage(c, '/impressum', ['Impressum', 'Legal notice'], html`<p>${t('Angaben gemäß § 5 DDG', 'Information under section 5 of the German Digital Services Act (DDG)')}</p>
<h2>${t('Anbieter', 'Provider')}</h2><p>${LEGAL.name}${LEGAL.address.map((line) => html`<br>${line}`)}</p>
<h2>${t('Kontakt', 'Contact')}</h2>${LEGAL.phones.map((p) => html`<p>${t('Telefon', 'Phone')}: <a href="tel:${p.replace(/ /g, '')}">${p}</a></p>`)}<p>E-Mail: <a href="mailto:${LEGAL.email}">${LEGAL.email}</a></p><p>Website: <a href="${LEGAL.website}">${LEGAL.website}</a></p>
${known.map(([k, a, b]) => html`<h2>${t(a, b)}</h2><p style="white-space:pre-line">${LEGAL[k]}</p>`)}
${missing.length ? html`<div class="note"><strong>${t('Diese Angaben werden noch ergänzt:', 'These details are still to be added:')}</strong> ${missing.map(([, a, b]) => t(a, b)).join('; ')}.</div>` : ''}
${NOTES.map(([a, x, b, y]) => html`<h2>${t(a, b)}</h2><p>${t(x, y)}</p>`)}`)
}
