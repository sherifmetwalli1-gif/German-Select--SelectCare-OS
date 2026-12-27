import type { Context } from 'hono'
import call from '../platform/call.js?raw'
import client from '../platform/account.js?raw'
import texts from '../platform/texts.js?raw'
import ui from '../platform/ui.js?raw'
import css from '../ehr/style.css?raw'

/** Patient pages: account, booking and video. Same strict rules as the clinical record: no foreign scripts, text-only rendering. */
const page = (name: 'account' | 'booking' | 'video', title: string) => (c: Context<any>) => {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
  c.header('Content-Security-Policy', [
    "default-src 'none'", `script-src 'nonce-${nonce}'`, `style-src 'nonce-${nonce}'`, "img-src 'self'", "connect-src 'self'", "media-src 'self' blob: mediastream:",
    "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
  ].join('; '))
  c.header('Cache-Control', 'no-store')
  // "SelectCare OS" is plain text here, the brand itself only ever appears as the original image files.
  return c.html(`<!DOCTYPE html>
<html lang="de"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${name === 'booking' ? '' : '<meta name="robots" content="noindex">'}<meta name="referrer" content="no-referrer"><title>${title} | SelectCare OS</title>
<style nonce="${nonce}">${css}</style>
</head><body data-page="${name}"><div id="app"></div><footer class="legal"><a href="/impressum">Impressum</a></footer><div id="toast" role="status" aria-live="polite"></div>
<script nonce="${nonce}">${[ui, texts, ...(name === 'video' ? [call] : []), client].join('\n;\n')}</script></body></html>`)
}
export const accountPage = page('account', 'Mein Konto')
export const bookingPage = page('booking', 'Termin buchen')
export const videoPage = page('video', 'Videosprechstunde')
