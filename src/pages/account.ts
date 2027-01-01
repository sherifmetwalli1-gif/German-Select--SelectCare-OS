import type { Context } from 'hono'
import call from '../platform/call.js?raw'
import client from '../platform/account.js?raw'
import texts from '../platform/texts.js?raw'
import enquiry from '../platform/enquiry.js?raw'
import home from '../platform/home.js?raw'
import medisense from '../platform/medisense.js?raw'
import triage from '../platform/triage.js?raw'
import { SYMPTOM_DATABASE } from '../services/medisense-pro'
import siteHeader from '../platform/site-header.js?raw'
import ui from '../platform/ui.js?raw'
import { appHead } from '../platform/app-head'
import css from '../ehr/style.css?raw'

// Double entries, and words that only describe a finding, are left out of the list.
const HIDDEN = ['sweating-excessive', 'increased-urination', 'excessive-hunger', 'menstrual-changes', 'cold-intolerance']
const ONLY: Record<string, string> = {
  ...Object.fromEntries(['irregular-periods', 'heavy-periods', 'painful-periods', 'missed-period', 'vaginal-discharge', 'vaginal-bleeding-abnormal'].map((id) => [id, 'female'])),
  ...Object.fromEntries(['erectile-dysfunction', 'testicular-pain', 'testicular-swelling'].map((id) => [id, 'male'])),
}
const areas = Object.values(SYMPTOM_DATABASE) as any[], names = (x: any) => [x.name, x.nameDe, x.nameAr]
export const MEDISENSE_DATA = {
  categories: areas.map((a) => ({ id: a.id as string, names: names(a) })),
  symptoms: areas.flatMap((a) => a.symptoms.filter((s: any) => !HIDDEN.includes(s.id)).map((s: any) => ({ id: s.id as string, cat: a.id as string, names: names(s) as string[], keys: s.keywords as string[], only: ONLY[s.id] }))),
}
const data = `const MEDISENSE_DATA = ${JSON.stringify(MEDISENSE_DATA).replace(/</g, '\\u003c')}`

/** Patient pages: account, booking, video and MediSense. Same strict rules as the clinical record: no foreign scripts, text-only rendering. */
const page = (name: 'home' | 'account' | 'booking' | 'video' | 'medisense' | 'enquiry', title: string) => (c: Context<any>) => {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
  c.header('Content-Security-Policy', [
    "default-src 'none'", `script-src 'nonce-${nonce}'`, `style-src 'nonce-${nonce}'`, "img-src 'self'", "manifest-src 'self'", "connect-src 'self'", "media-src 'self' blob: mediastream:",
    "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
  ].join('; '))
  c.header('Cache-Control', 'no-store')
  // Names are plain text here, the brand itself only ever appears as the original image files.
  return c.html(`<!DOCTYPE html>
<html lang="de"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${name === 'home' || name === 'booking' || name === 'medisense' || name === 'enquiry' ? '' : '<meta name="robots" content="noindex">'}<meta name="referrer" content="no-referrer"><title>${title} | German Select</title>
${appHead('patient')}
<style nonce="${nonce}">${css}</style>
</head><body data-page="${name}"><div id="app"></div><footer class="legal"><a href="/impressum">Impressum</a> · <a href="/datenschutz">Datenschutz</a></footer><div id="toast" role="status" aria-live="polite"></div>
<script nonce="${nonce}">${[ui, texts, siteHeader, ...(name === 'home' ? [home] : name === 'enquiry' ? [enquiry] : name === 'medisense' ? [data, triage, medisense] : name === 'video' ? [call, client] : [client])].join('\n;\n')}</script></body></html>`)
}
export const homePage = page('home', 'Deutsche Ärzte, Erholung am Roten Meer')
export const enquiryPage = page('enquiry', 'Anfrage')
export const accountPage = page('account', 'Mein Konto')
export const bookingPage = page('booking', 'Termin buchen')
export const videoPage = page('video', 'Videosprechstunde')
export const medisensePage = page('medisense', 'MediSense')
