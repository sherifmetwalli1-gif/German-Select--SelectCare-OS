import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import app from '../src/index'

vi.spyOn(console, 'log').mockImplementation(() => {})
const files = (d: string): string[] => (existsSync(d) ? readdirSync(d) : []).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? files(`${d}/${f}`) : [`${d}/${f}`]))
const paths = [...new Set(app.routes.filter((r) => r.method === 'GET' && !r.path.startsWith('/api') && !r.path.includes('*')).map((r) => r.path))]
  .map((p) => p.replace('/doctor/:id', '/doctor/dr-metwalli').replace(':docType', 'mvp-specification').replace(/:\w+/, 'x'))
const PAGES = [...paths, '/dashboard?lang=de', '/dashboard?lang=ar', '/api/docs/mvp-specification/pdf', '/nothing-here']
const get = (p: string) => app.request(p, {}, {} as any)

/** Anything a browser would fetch by itself: scripts, styles, fonts, pictures, sound, frames, connections. A normal link (<a href>) is fine. */
const LOADS = [
  /<(?:script|img|source|audio|video|iframe|embed|track|input)\b[^>]*?\b(?:src|srcset|poster)\s*=\s*\\?["'](?:https?:)?\/\/[^"']+/gi,
  /<link\b[^>]*?\bhref\s*=\s*\\?["'](?:https?:)?\/\/[^"']+/gi,
  /url\(\s*\\?["']?(?:https?:)?\/\/[^)]+/gi, /@import\s+\\?["'](?:https?:)?\/\/[^"']+/gi, /\bimport\(\s*["'`]https?:\/\/[^)]+/gi,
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
  it('third-party files carry their licence', () => { for (const d of readdirSync('public/static/vendor').filter((d) => !d.includes('.md'))) expect(readdirSync(`public/static/vendor/${d}`).some((f) => /^licen[cs]e/i.test(f)), d).toBe(true) })
  it('the style sheet comes after the styles of the page, as its rules rely on that order', async () => {
    for (const p of ['/', '/dashboard', '/services', '/calculators', '/subscription']) { const head = (await (await get(p)).text()).split('</head>')[0]; expect(head.lastIndexOf('/static/site.css'), p).toBeGreaterThan(head.lastIndexOf('</style>')) }
  })
})
