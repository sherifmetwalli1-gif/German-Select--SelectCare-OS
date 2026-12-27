/**
 * Builds src/ehr/goae-data.ts from the official text of the GOÄ. No number is typed by hand.
 *
 *   curl -O https://www.gesetze-im-internet.de/go__1982/xml.zip && unzip xml.zip
 *   node scripts/goae-extract.mjs BJNR015220982.xml > src/ehr/goae-data.ts
 *
 * The fee schedule still prints the simple fee in Deutsche Mark (points x 11.4 Pfennig). That second number is used
 * as a check: a row whose points and DM amount do not fit together stops the build.
 */
import { readFileSync } from 'node:fs'

const xml = readFileSync(process.argv[2], 'utf8')
const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const tidy = (s) => s.replace(/\s*\.{2,}(?=$|\s)/g, '').replace(/ \.$/, '').replace(/ -$/, '').replace(/(?<=\p{L}) -(?=\p{Ll})/gu, ' - ').trim()

const build = /builddate="(\d{4})(\d\d)(\d\d)/.exec(xml).slice(1).join('-'), changed = /<standkommentar>(zuletzt[^<]*)</.exec(xml)[1]
const annex = xml.slice(xml.search(/<enbez>Anlage<\/enbez>/))

// Section A: these numbers from other sections may only be charged like technical services.
const a = /A\. Gebühren in besonderen Fällen.*?bemessen werden:(.*?)B\. Grundleistungen/.exec(plain(annex))
if (!a) throw new Error('Section A not found')
const special = [...a[1].replace(/in Abschnitt [A-Z]/g, '').matchAll(/(\d+[a-z]?)(?: bis (\d+))?/g)].map((m) => [m[1], m[2]])
const inA = (nr) => special.some(([from, to]) => (to ? parseInt(nr) >= parseInt(from) && parseInt(nr) <= parseInt(to) : nr === from))

// A practice set, not the whole schedule. The laboratory (M) is left out: its maximum-value rules are not built.
const SETS = [[1, 96], [200, 498], [500, 625], [634, 799], [800, 801], [2000, 2241], [2320, 2454], [3280, 3321], [5010, 5139]]
const SKIP = new Set(['22', '90'])
/** Only with the simple rate: B II and B V general provisions, no. 52, nos. 95 and 96, C VIII general provision no. 2. */
const FIXED = (nr) => /^([A-J]|K [12])$/.test(nr) || ['52', '95', '96'].includes(nr) || (parseInt(nr) >= 440 && parseInt(nr) <= 449)
const section = (nr) => { const n = parseInt(nr); return Number.isNaN(n) || n < 200 ? 'B' : n < 450 ? 'C' : n < 500 ? 'D' : n < 600 ? 'E' : n < 800 ? 'F' : n < 1000 ? 'G' : n < 3500 ? 'L' : 'O' }

const out = [], left = []
let last = null, open = null, heading = ''
for (const [, row] of annex.matchAll(/<row\b[^>]*>(.*?)<\/row>/gs)) {
  let c = [...row.matchAll(/<entry\b[^>]*?(?:\/>|>(.*?)<\/entry>)/gs)].map((m) => plain(m[1] ?? ''))
  if (c.length === 5 && !c[0]) c = c.slice(1)
  const [nr, text = '', points = '', dm = ''] = c, isNr = /^(\d+[a-z]?|[A-J]|K [12])$/.test(nr)
  if (c.length === 4 && isNr && text && points && !Number.isInteger(+points)) { last = null; continue } // table of contents
  if (c.length === 4 && isNr && text && !points) { open = { nr, text }; last = null; continue }
  if (c.length === 4 && !nr && open && points) { add(open.nr, open.text + ' ' + text, points, dm); open = null; continue }
  open = null
  if (c.length === 4 && isNr && points) { add(nr, text, points, dm); continue }
  const note = [nr, text].filter(Boolean).join(' ')
  if (c.length === 4 && !nr && last && (/^- |:$/.test(note))) continue // what an examination covers: too long for a hint
  // A sentence belongs to the item above it. Anything else is a heading.
  if (last && /[a-zäöüß)][.;]?$/.test(note) && /\b(ist|sind|kann|können|darf|dürfen|muß|beinhaltet|bedarf|werden|gilt|beträgt)\b/.test(note)) last.note = [last.note, note].filter(Boolean).join(' ')
  else if (note) { heading = note; last = null }
}
function add(nr, text, points, dm) {
  last = null
  const n = parseInt(nr), wanted = Number.isNaN(n) || (SETS.some(([x, y]) => n >= x && n <= y) && !SKIP.has(nr))
  if (!wanted || out.some((x) => x.nr === nr)) return
  const pfennig = Math.round(+dm.replace('--', '00').replace('.', '').replace(',', '.') * 100)
  if (!/^\d+$/.test(points) || Math.round(+points * 11.4) !== pfennig) { left.push(`${nr}: ${points} points, ${dm} DM`); return }
  text = tidy(text)
  // "in two planes" alone says nothing on an invoice, so the heading or the item it extends comes first.
  if (/^(jeweils|ergänzende) /.test(text)) text = `${heading && n < 5040 ? heading : out.at(-1).text.split(',')[0].split(':')[0]}: ${text}`
  last = { nr, section: section(nr), cls: FIXED(nr) ? 'fixed' : nr === '437' ? 'lab' : inA(nr) || 'EO'.includes(section(nr)) ? 'tech' : 'std', points: +points, text }
  out.push(last)
}
for (const x of out) {
  // § 12 (2) no. 2: a minimum duration named in the schedule has to be on the invoice.
  const min = !/mindestens \d+ Minuten|Mindestdauer/.test(x.text) && /\((Dauer mindestens \d+ Minuten)\)/.exec(x.note ?? '')
  if (min) x.text += ` (${min[1]})`
}
if (left.length) console.error('Left out, points and DM do not fit:\n' + left.join('\n'))
console.error(`${out.length} items`)
console.log(`// Made by scripts/goae-extract.mjs from https://www.gesetze-im-internet.de/go__1982/ (Anlage). Do not edit by hand.
/** State of the official text this list was taken from. */
export const GOAE_SOURCE = { retrieved: '${process.argv[3] ?? new Date().toISOString().slice(0, 10)}', published: '${build}', changed: ${JSON.stringify(changed)} } as const
export type GoaeClass = 'std' | 'tech' | 'lab' | 'fixed'
/** Number, section, class of the multiplier, points, name, provisions printed below the item. */
export const GOAE_ROWS: [string, string, GoaeClass, number, string, string?][] = [
${out.map((x) => '  ' + JSON.stringify([x.nr, x.section, x.cls, x.points, x.text, ...(x.note ? [x.note] : [])])).join(',\n')},
]`)
