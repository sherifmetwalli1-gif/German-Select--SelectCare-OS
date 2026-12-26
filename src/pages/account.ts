import type { Context } from 'hono'
import client from '../platform/account.js?raw'
import css from '../ehr/style.css?raw'

/** Patient account. Same strict rules as the clinical record: no foreign scripts, text-only rendering. */
export function accountPage(c: Context<any>) {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
  c.header('Content-Security-Policy', [
    "default-src 'none'", `script-src 'nonce-${nonce}'`, `style-src 'nonce-${nonce}'`, "img-src 'self'", "connect-src 'self'",
    "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
  ].join('; '))
  c.header('Cache-Control', 'no-store')
  return c.html(`<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>My account | SelectCare OS</title>
<style nonce="${nonce}">${css}</style>
</head><body><div id="app"></div><div id="toast" role="status" aria-live="polite"></div>
<script nonce="${nonce}">${client}</script></body></html>`)
}
