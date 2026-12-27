// @ts-ignore -- the project has no Node types
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import app from '../src/index'

vi.spyOn(console, 'log').mockImplementation(() => {})
const files = (d: string): string[] => (existsSync(d) ? readdirSync(d) : []).flatMap((f: string) => (statSync(`${d}/${f}`).isDirectory() ? files(`${d}/${f}`) : [`${d}/${f}`]))
const paths = [...new Set(app.routes.filter((r) => r.method === 'GET' && !r.path.startsWith('/api') && !r.path.includes('*')).map((r) => r.path))]
  .map((p) => p.replace('/doctor/:id', '/doctor/dr-metwalli').replace(':docType', 'mvp-specification').replace(/:\w+/, 'x'))
const PAGES = [...paths, '/dashboard?lang=de', '/dashboard?lang=ar', '/api/docs/mvp-specification/pdf', '/nothing-here']
const get = (p: string) => app.request(p, {}, {} as any)

/** Anything a browser would fetch by itself: scripts, styles, fonts, pictures, sound, frames, connections. A normal link (<a href>) is fine. */
const LOADS = [
  /<(?:script|img|source|audio|video|iframe|embed|track|input)\b[^>]*?\b(?:src|srcset|poster)\s*=\s*\\?["'](?:https?:)?\/\/[^"']+/gi,
  /<link\b[^>]*?\bhref\s*=\s*\\?["'](?:https?:)?\/\/[^"']+/gi,
  /(?<!\w)url\(\s*\\?["']?(?:https?:)?\/\/[^)]+/g, /@import\s+\\?["'](?:https?:)?\/\/[^"']+/gi, /\bimport\(\s*["'`]https?:\/\/[^)]+/gi,
  /\b(?:fetch|EventSource|WebSocket|Worker|importScripts|sendBeacon)\(\s*["'`](?:https?|wss?):\/\/[^)]+/gi, /\.(?:src|srcset)\s*=\s*["'`](?:https?:)?\/\/[^"'`]+/gi,
]
const foreign = (s: string) => LOADS.flatMap((re) => s.match(re) ?? [])
const HOSTS = /cdn\.tailwindcss|jsdelivr|unpkg\.com|cdnjs|fonts\.(?:googleapis|gstatic)|images\.unsplash|dicebear|genspark|mixkit|qrserver|jit\.si|google-analytics|googletagmanager/i

describe('nothing is loaded from other servers', () => {
  it('the check finds what it should', () => {
    for (const s of ['<script src="https://x.example/a.js">', '<link rel="stylesheet" href="//x.example/a.css">', "<div style=\"background:url('https://x.example/a.png')\">", "fetch('https://x.example')", "@import 'https://x.example/a.css'"]) expect(foreign(s), s).toHaveLength(1)
    expect(foreign('<a href="https://www.germanselect.org">German Select</a>')).toEqual([]); expect(PAGES.length).toBeGreaterThan(60)
  })
  it.each(PAGES)('%s', async (p) => {
    const r = await get(p)
    if (r.status === 302) return expect(r.headers.get('Location')).toMatch(/^\/(?!\/)/)
    const s = await r.text(), csp = r.headers.get('Content-Security-Policy') ?? ''
    expect(foreign(s)).toEqual([]); expect(s).not.toMatch(HOSTS)
    if (!r.headers.get('Content-Type')?.includes('html')) return
    expect(csp).toMatch(/default-src 'none'/); expect(csp).not.toMatch(/https?:|\*|unsafe-eval/)
    // Every local file the page asks for exists. site.css is made by the build.
    for (const [, f] of s.matchAll(/["'(](\/static\/[\w./-]+)/g)) if (f !== '/static/site.css') expect(existsSync('public' + f), f).toBe(true)
  })
  it('source, public and built files', () => {
    const bad = [...files('src'), ...files('public'), ...files('dist')].filter((f) => /\.(ts|tsx|js|css|html|svg)$/.test(f)).filter((f) => { const s = readFileSync(f, 'utf8'); return foreign(s).length || HOSTS.test(s) })
    expect(bad).toEqual([])
  })
  it('third-party files carry their licence', () => { for (const d of readdirSync('public/static/vendor').filter((d: string) => !d.includes('.md'))) expect(readdirSync(`public/static/vendor/${d}`).some((f: string) => /^licen[cs]e/i.test(f)), d).toBe(true) })
  it('the style sheet comes after the styles of the page, as its rules rely on that order', async () => {
    for (const p of ['/', '/dashboard', '/services', '/calculators', '/subscription']) { const head = (await (await get(p)).text()).split('</head>')[0]; expect(head.lastIndexOf('/static/site.css'), p).toBeGreaterThan(head.lastIndexOf('</style>')) }
  })
})

/** Promises and figures nobody has proven. Removed in 2026 and not to come back. Hotel stars and the video call's own encryption are facts, so they are not listed. */
const CLAIMS = [
  /\b24\s?\/\s?7\b/, /\b24[- ]hour (?:support|care|doctor)|around the clock|rund um die Uhr/i, /(?:under|less than|within|in|<|&lt;) ?(?:2|two) ?min(?:ute)?s?\b/i, /guaranteed (?:response|result|reply)|results? guaranteed/i, /money[- ]back/i, /bank[- ]level|military[- ]grade/i,
  /\b(?:MD|RD|physician|doctor)[- ]reviewed\b/i, /\b(?:success|satisfaction|accuracy|complication|adherence) rates?\b/i, /\d ?% (?:success|satisf|accura|adherence|recommend)/i, /\d[\d.,]*\+? ?(?:happy |satisfied )?(?:patients|users) (?:treated|served|today|trust)/i, /\b(?:2,500|10,000|50,000)\+/, /testimonial|what our patients say/i,
  /most popular|best value|best seller|limited time|money saver/i, /\bavg\.? rating|average rating|star reviews?\b|5-star (?:care|review)|total_reviews|review_count|reviewCount/i, /world[- ]class|clinically proven/i,
  /LIVE (?:DASHBOARD|DATA|MONITOR)|queries left|ahead of schedule|faster than average|health is improving/i, /doctors online now|verified patient/i,
]
const claims = (s: string) => CLAIMS.flatMap((re) => s.match(re)?.[0] ?? [])
describe('no claim without proof', () => {
  it('the check finds what it should', () => {
    for (const s of ['Support 24/7', 'a doctor in under 2 minutes', 'Guaranteed response', '30-day money-back guarantee', 'Bank-level encryption', 'MD Reviewed', '98% satisfaction', '50,000+ patients', 'Success rate', 'MOST POPULAR', '25% ahead of schedule']) expect(claims(s), s).not.toEqual([])
    expect(claims('In an emergency call 112. It is open day and night.')).toEqual([])
  })
  it.each(PAGES)('%s', async (p) => {
    const s = (await (await get(p)).text()).replace(/<style[\s\S]*?<\/style>/g, ''); expect(claims(s)).toEqual([])
    if (!/^\/(video|account|ehr|booking|medisense)/.test(p)) expect(s).not.toMatch(/end-to-end encr/i)
  })
  it('catalogue data carries no ratings', async () => {
    for (const p of app.routes.filter((r) => r.method === 'GET' && /^\/api\/(doctors|packages|treatments|aesthetic|retreat|hotels|accommodations|excursions|services|marketplace|pricing)/.test(r.path) && !r.path.includes(':')).map((r) => r.path)) { const s = await (await get(p)).text(); expect(claims(s), p).toEqual([]); expect(s, p).not.toMatch(/"(?:rating|reviews?|total_reviews)":/) }
  })
  it('page sources, also what only appears after a click', () => {
    const own = [...files('src/pages'), ...files('src/components'), ...files('src/data'), 'src/index.tsx', 'src/routes/documentation.ts', 'README.md']
    expect(own.map((f) => [f, ...claims(readFileSync(f, 'utf8'))]).filter((x) => x.length > 1)).toEqual([])
  })
  it('screens with made-up data say so', async () => { for (const p of ['/dashboard', '/premium', '/doctor-dashboard', '/admin', '/analytics', '/enterprise', '/affiliate', '/family', '/rewards']) expect(await (await get(p)).text(), p).toContain('data-sample') })
})
