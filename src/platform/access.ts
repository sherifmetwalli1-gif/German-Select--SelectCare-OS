import type { Context, Next } from 'hono'

/**
 * Who may call which API route. Anything not listed here is refused, so a new route stays closed
 * until someone decides what it is. tests/open-routes.test.ts holds the app to this list.
 *
 * guarded  checks its own login (clinical record, patient account, bookings, video requests)
 * public   the same for every visitor, or computed only from what the caller sends; stores nothing
 * sample   made-up data for screens that are not connected yet; only with DEMO=on, read-only and marked as such
 */
type Kind = 'guarded' | 'public' | 'sample'

const RULES: [Kind, string, RegExp][] = [
  ['guarded', '*', /^\/api\/(ehr|account|bookings|video|enquiries)(\/|$)/],

  ['guarded', 'POST', /^\/api\/jobs\/mail$/], // own secret

  // Catalogue and reference content
  ['public', 'GET', /^\/api(\/health)?$/],
  ['public', 'GET', /^\/api\/(doctors|packages|treatments|surgery-timelines|aesthetic-packages|retreats|hotels|retreat-packages|accommodations|excursions|pricing|services|i18n)(\/|$)/],
  ['public', 'GET', /^\/api\/(dashboard\/calculators|dashboard\/metrics|subscriptions\/tiers|rewards\/config|marketplace\/products)$/],
  ['public', 'GET', /^\/api\/wellness$/],
  ['public', 'GET', /^\/api\/wellness\/(plans|exercise-programs|nutrition-plans|exercises|nutrition|stats|mappings|condition-mappings)(\/|$)/],
  // Calculators
  ['public', 'POST', /^\/api\/(calculators\/[a-z-]+|booking\/suggest|i18n\/translate|export\/(meal-plan|health-report))$/],
  ['public', 'POST', /^\/api\/wellness\/(recommend|recommendations|plans\/recommend)$/],

  // Example data
  ['sample', 'GET', /^\/api\/(vitals\/(current|history)|devices|appointments|messages|timeline|dashboard\/journey|user\/stats|tasks\/daily|rewards\/user|marketplace\/cart|family|analytics\/overview)$/],
  ['sample', 'GET', /^\/api\/(achievements|user\/streak|payments\/subscription-status)\/[^/]+$/],
  ['sample', 'GET', /^\/api\/wellness\/(daily|tasks|meal-plan|weekly|challenges)\/[^/]+$/],
  ['sample', 'GET', /^\/api\/engagement\//],
  ['sample', 'GET', /^\/api\/notifications(\/(medications|medications\/logs|appointments|surgery-prep|video-call\/[^/]+))?$/],
]

export const kindOf = (method: string, path: string): Kind | null =>
  RULES.find(([, m, re]) => (m === '*' || m === method) && re.test(path))?.[0] ?? null

export async function apiGate(c: Context<any>, next: Next) {
  const method = c.req.method === 'HEAD' ? 'GET' : c.req.method
  const kind = kindOf(method, c.req.path)
  // Only middleware matched: there is no such route, so let the 404 page answer.
  if (!kind && !c.req.matchedRoutes.some((r) => !r.path.endsWith('*'))) return next()
  if (!kind || (kind === 'sample' && !demo(c))) return c.json({ success: false, error: 'closed', message: 'This function is not available yet.' }, 403)
  await next()
  if (kind === 'public' && method === 'GET') c.header('Access-Control-Allow-Origin', '*')
  if (kind === 'sample' && c.res.headers.get('Content-Type')?.includes('json')) {
    const { status, headers } = c.res
    const body = await c.res.json() as object
    c.res = new Response(JSON.stringify({ ...body, sample: true }), { status, headers })
  }
}

/** For the website's pages. Their scripts sit in the page itself, so inline code has to stay allowed, but nothing may be loaded from or sent to another server. */
export const SITE_CSP = [
  "default-src 'none'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' data: blob:", "connect-src 'self'",
  "media-src 'self' blob:", "worker-src 'self' blob:", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'self'",
].join('; ')

/**
 * Screens that show made-up people, appointments or health values, and the real page that takes their place.
 * They only open with DEMO=on, which is for presentations and never for a site that patients use.
 */
const SAMPLE_PAGES: [RegExp, string][] = [
  [/^\/(patient-dashboard|timeline|care-team|messages|compose|profile|health-devices|family|family-hub)$/, '/account'],
  [/^\/(doctor-dashboard|doctor\/dashboard|dr|admin|admin\/dashboard|analytics|enterprise-dashboard)$/, '/ehr'],
  [/^\/(dashboard|dashboard-v2|affiliate|rewards|points|daily-wellness|wellness-hub|premium|enterprise)$/, '/'],
]
const samplePage = (path: string) => SAMPLE_PAGES.find(([re]) => re.test(path.replace(/(.)\/$/, '$1')))?.[1]
export const demo = (c: Context<any>) => c.env?.DEMO === 'on'

const NOTICE: Record<string, string> = {
  en: 'Example screen. The people, appointments and health values shown here are made up. Nothing you enter is saved.',
  de: 'Beispielansicht. Die gezeigten Personen, Termine und Gesundheitswerte sind erfunden. Eingaben werden nicht gespeichert.',
  ar: 'شاشة توضيحية. الأشخاص والمواعيد والقيم الصحية المعروضة هنا غير حقيقية. لا يتم حفظ أي بيانات تدخلها.',
  fr: "Écran d'exemple. Les personnes, rendez-vous et valeurs de santé affichés sont fictifs. Rien de ce que vous saisissez n'est enregistré.",
}

/**
 * The pages paste URL parameters into HTML and scripts. A crafted link could run code in the browser of
 * someone who is signed in to the clinical record on the same site, so characters that could break out are
 * removed here, once, for every page.
 */
export async function pageGate(c: Context<any>, next: Next) {
  if (c.req.path.startsWith('/api/') || c.req.path.startsWith('/static/')) return next()
  const url = new URL(c.req.url), unsafe = /[<>"'`\\{}()\u0000-\u001f\u2028\u2029]/g
  let dirty = false
  const clean = new URLSearchParams()
  for (const [k, v] of url.searchParams) {
    const a = k.replace(unsafe, ''), b = k === 'lang' ? (NOTICE[v] ? v : 'en') : v.replace(unsafe, '')
    if (a !== k || b !== v) dirty = true
    clean.append(a, b)
  }
  let path = c.req.path
  try { path = decodeURIComponent(path) } catch { return c.text('Bad request', 400) }
  if (path.replace(unsafe, '') !== path) return c.text('Not found', 404)
  if (dirty) return c.redirect(url.pathname + (clean.size ? '?' + clean : ''), 302)
  const instead = samplePage(url.pathname)
  if (instead && !demo(c)) return c.redirect(instead + (clean.get('lang') ? '?lang=' + clean.get('lang') : ''), 302)
  await next()

  // Every page leads to the Impressum and the privacy notice. Pages with their own strict policy bring their own link.
  if (c.res.headers.get('Content-Type')?.includes('html') && !c.res.headers.get('Content-Security-Policy')) {
    const { status, headers } = c.res, html = await c.res.text(), end = html.lastIndexOf('</body>')
    const link = '<div data-legal style="background:#1a1a2e;padding:12px 16px 88px;text-align:center;position:relative;font:14px/1.4 system-ui,sans-serif"><a href="/impressum" style="color:#fff;text-decoration:underline">Impressum</a> · <a href="/datenschutz" style="color:#fff;text-decoration:underline">Datenschutz</a></div>'
    headers.set('Content-Security-Policy', SITE_CSP)
    c.res = new Response(end < 0 ? html + link : html.slice(0, end) + link + html.slice(end), { status, headers })
  }

  if (instead && c.res.headers.get('Content-Type')?.includes('html')) {
    const { status, headers } = c.res, html = await c.res.text(), lang = NOTICE[clean.get('lang') ?? ''] ? clean.get('lang')! : 'en'
    const note = `<div role="note" lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}" data-sample style="background:#fff5dc;color:#4a2e00;border-bottom:2px solid #c9a227;padding:10px 16px;font:600 14px/1.4 system-ui,sans-serif;text-align:center;position:relative;z-index:9999">${NOTICE[lang]}</div>`
    c.res = new Response(html.replace(/<body[^>]*>/, (tag) => tag + note), { status, headers })
  }
}

/** Camera and microphone only on pages that hold a conversation. */
export async function micGate(c: Context<any>, next: Next) {
  await next()
  const own = /^\/(ehr|video)\/?$/.test(c.req.path) ? '(self)' : '()'
  c.header('Permissions-Policy', `microphone=${own}, camera=${own}, display-capture=${own}`)
}
