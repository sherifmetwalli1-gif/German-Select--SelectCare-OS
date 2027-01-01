import type { Context } from 'hono'
import admin from './admin-client.js?raw'
import billing from './billing-ui.js?raw'
import care from './care-client.js?raw'
import exchange from './exchange-client.js?raw'
import enquiries from './enquiry-client.js?raw'
import tasks from './task-client.js?raw'
import journeys from './journey-client.js?raw'
import client from './client.js?raw'
import css from './style.css?raw'
import texts from './texts.js?raw'
import call from '../platform/call.js?raw'
import scribe from './scribe-client.js?raw'
import ui from '../platform/ui.js?raw'
import { appHead } from '../platform/app-head'

/** Staff workspace. A strict CSP and textContent-only rendering keep record text from running as code. */
export function ehrPage(c: Context<any>) {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
  c.header('Content-Security-Policy', [
    "default-src 'none'", `script-src 'nonce-${nonce}'`, `style-src 'nonce-${nonce}'`, "img-src 'self'", "manifest-src 'self'", "frame-src 'self'", "connect-src 'self'", "media-src 'self' blob: mediastream:",
    "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
  ].join('; '))
  c.header('Cache-Control', 'no-store')
  return c.html(`<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Global Select EHR | German Select</title>
${appHead('ehr')}
<style nonce="${nonce}">${css}</style>
</head><body><div id="app"></div><footer class="legal"><a href="/impressum">Impressum</a> · <a href="/datenschutz">Datenschutz</a></footer><div id="toast" role="status" aria-live="polite"></div>
<script nonce="${nonce}">${[ui, texts, call, scribe, billing, care, exchange, enquiries, tasks, journeys, admin, client].join('\n;\n')}</script></body></html>`)
}
