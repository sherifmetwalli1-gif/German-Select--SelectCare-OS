/**
 * Rules around the optional writing services: what is taken out before text leaves, what an answer may look like,
 * and which places in a draft a person has to compare with the source. Pure functions, no I/O.
 */
import { MEDICATIONS_DATABASE } from '../services/drug-interactions'
import { ApiError, type Row } from './http'

/** Same keys as SECTIONS in scribe-client.js; tests/scribe.test.ts compares them. Psychotherapy notes are left out on purpose. */
export const NOTE_SECTIONS: Record<string, string[]> = {
  consultation: ['complaint', 'history', 'medication', 'findings', 'assessment', 'plan'],
  progress: ['history', 'findings', 'assessment', 'plan'],
  operative: ['indication', 'procedure', 'team', 'anaesthesia', 'findings', 'technique', 'implants', 'complications', 'plan'],
  nursing: ['situation', 'findings', 'care', 'handover'],
  discharge: ['assessment', 'course', 'medication', 'advice', 'warning', 'travel', 'plan'],
}
export const OTHER = 'other'

// --- Before sending ---------------------------------------------------------------

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Also finds the usual other spellings: ä/ae/a, ß/ss, é/e. */
const loose = (s: string) => {
  const digraph: Record<string, string> = { ae: '(?:ae|ä)', oe: '(?:oe|ö)', ue: '(?:ue|ü)', ss: '(?:ss|ß)', 'ä': '(?:ä|ae|a)', 'ö': '(?:ö|oe|o)', 'ü': '(?:ü|ue|u)', 'ß': '(?:ß|ss)' }
  return s.normalize('NFC').toLowerCase().replace(/ae|oe|ue|ss|[^a-z0-9]/g, (x) => {
    if (digraph[x]) return digraph[x]
    if (/[\s\-–.,'’/]/.test(x)) return '[\\s\\-–.,\'’/]*'
    const base = x.normalize('NFD').replace(/\p{M}/gu, '')
    return base !== x && base ? `(?:${escape(x)}|${escape(base)})` : escape(x)
  })
}
const PARTICLES = new Set(['von', 'van', 'der', 'den', 'zu', 'zum', 'de', 'da', 'di', 'la', 'le', 'el', 'al', 'bin', 'ibn', 'abu', 'und'])
const MONTHS = [
  ['januar', 'january', 'jan'], ['februar', 'february', 'feb'], ['märz', 'march', 'mar'], ['april', 'apr'], ['mai', 'may'], ['juni', 'june', 'jun'],
  ['juli', 'july', 'jul'], ['august', 'aug'], ['september', 'sept', 'sep'], ['oktober', 'october', 'okt', 'oct'], ['november', 'nov'], ['dezember', 'december', 'dez', 'dec'],
]
export interface Known { names: (string | null | undefined)[]; birthDate?: string | null; numbers: (string | null | undefined)[]; contacts: (string | null | undefined)[] }

/** Takes out what the record knows about the person. Misheard or misspelled names stay in: the interface says so. */
export function redact(text: string, k: Known): { text: string; removed: number } {
  let out = text.normalize('NFC'), removed = 0
  const cut = (pattern: string, mark: string, flags = 'giu') => { out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, flags), () => { removed++; return mark }) }
  out = out.replace(/[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/g, () => { removed++; return '[Contact]' })
  const clean = (list: Known['numbers']) => list.map((x) => x?.trim()).filter((x): x is string => !!x)
  if (k.birthDate) {
    const [y, m, d] = k.birthDate.split('-'), dd = `0?${Number(d)}`, mm = `0?${Number(m)}`, yy = `(?:${y}|${y.slice(2)})`, month = MONTHS[Number(m) - 1].map(loose).join('|'), s = '\\s*[./-]\\s*'
    cut([`${y}${s}${mm}${s}${dd}`, `${dd}${s}${mm}${s}${yy}`, `${mm}${s}${dd}${s}${yy}`, `${dd}\\.?\\s*(?:${month})\\.?,?\\s*${yy}`, `(?:${month})\\.?\\s*${dd}(?:st|nd|rd|th)?,?\\s*${yy}`].join('|'), '[Date]')
  }
  // Numbers may be read out or typed in groups.
  for (const x of clean(k.numbers)) { const chars = [...x.replace(/[\s\-./]/g, '')]; if (chars.length >= 4) cut(chars.map(escape).join('[\\s\\-./]*'), '[ID]') }
  for (const x of clean(k.contacts)) {
    const digits = x.replace(/\D/g, '')
    if (/^[+\d\s()/-]+$/.test(x) && digits.length >= 6) { cut(`(?:\\+|00)?${[...digits].join('[\\s()/-]*')}`, '[Contact]'); cut(`0[\\s()/-]*${[...digits.replace(/^(00)?49|^0/, '')].join('[\\s()/-]*')}`, '[Contact]') }
    else for (const part of x.split(/[,;\n]/).map((p) => p.trim()).filter((p) => p.length >= 5)) cut(loose(part), '[Contact]')
  }
  const names = clean(k.names)
  for (const x of names) cut(`${loose(x)}(?:['’]?s)?`, '[Name]')
  for (const part of new Set(names.flatMap((x) => x.split(/[\s\-–.,]+/)))) {
    if (part.length < 2 || PARTICLES.has(part.toLowerCase())) continue
    // Two letters can also be an ordinary word, so there the spelling has to be exact.
    if (part.length === 2) cut(escape(part), '[Name]', 'gu')
    else cut(`${loose(part)}(?:['’]?s)?`, '[Name]')
  }
  return { text: out, removed }
}

// --- The answer -----------------------------------------------------------------------

const CODE = /(?<![\p{L}\p{N}-])(?:[A-TV-Z]\d[0-9A-Z]\.[0-9A-Z]{1,4}[GVAZ]?|(?!B12)[A-TV-Z]\d{2}|\d-\d{2}[0-9a-z](?:\.[0-9a-z]{1,2})?)(?![\p{L}\p{N}])/gu
const refuse = () => new ApiError(502, 'service_answer', 'The service gave an unusable answer. Your text is unchanged.')

/** Only known sections with plain text get through. Codes the source does not contain are taken out and named. */
export function readAnswer(content: unknown, type: string, source: string): { sections: Record<string, string>; codes: string[] } {
  if (typeof content !== 'string' || content.length > 200_000) throw refuse()
  let j: any
  try { j = JSON.parse(content.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, '$1')) } catch { throw refuse() }
  const allowed = [...NOTE_SECTIONS[type], OTHER], given = j?.sections
  if (!j || typeof j !== 'object' || Object.keys(j).join() !== 'sections' || !given || typeof given !== 'object' || Array.isArray(given)) throw refuse()
  const sections: Record<string, string> = {}, codes: string[] = []
  let total = 0
  for (const [k, v] of Object.entries(given)) {
    if (!allowed.includes(k) || (typeof v !== 'string' && v !== null)) throw refuse()
    // Control characters and invisible direction marks could make a text look different from what it says.
    const t = (v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '')
      .replace(CODE, (x) => { if (source.includes(x)) return x; codes.push(x); return '' }).replace(/[ \t]{2,}/g, ' ').trim()
    total += t.length
    if (t) sections[k] = t
  }
  // Sorting does not make a text much longer. If it is, something was invented.
  if (!total || total > source.length * 1.5 + 400) throw refuse()
  return { sections, codes: [...new Set(codes)] }
}

// --- What a person has to check -----------------------------------------------------------

export interface Flag { kind: 'number' | 'dose' | 'medicine' | 'negation' | 'sentence' | 'code'; where: 'draft' | 'source'; section: string | null; text: string }

const UNITS = new Map(Object.entries({
  mg: 'mg milligramm milligram milligrams', ug: 'µg μg ug mcg mikrogramm microgram micrograms', g: 'g gramm gram grams', kg: 'kg kilogramm kilo kilos kilogram kilograms', ml: 'ml milliliter millilitre milliliters', l: 'l liter litre',
  ie: 'ie i.e. einheiten einheit units unit iu', mmhg: 'mmhg', '%': '% prozent percent', deg: '° °c grad celsius degrees', cm: 'cm zentimeter centimeter centimeters', mm: 'mm millimeter millimeters', dl: 'dl deziliter', mmol: 'mmol',
  tab: 'tablette tabletten tbl tabl tablet tablets', drop: 'tropfen trpf gtt drops drop', puff: 'hub hübe puff puffs', min: 'min minute minuten minutes', h: 'h std stunde stunden hour hours', d: 'd tag tage tagen day days', w: 'woche wochen week weeks', mon: 'monat monate monaten month months', y: 'jahr jahre jahren year years', times: 'x mal times',
}).flatMap(([k, v]) => v.split(' ').map((x) => [x, k] as const)))
const unitOf = (s: string | undefined) => { const p = (s ?? '').toLowerCase().split('/').map((x) => UNITS.get(x)); return p.length && p.every(Boolean) ? p.join('/') : null }
const PER_DOSE = /^(mg|ug|g|ml|ie|tab|drop|puff)/

const ONES = ['null', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn']
const TENS = ['', 'zehn', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig']
const WORDS = new Map<string, number>([['eins', 1], ['one', 1], ['zwo', 2]])
{
  const below = (n: number) => (n < 20 ? ONES[n] : (n % 10 ? ONES[n % 10] + 'und' : '') + TENS[Math.floor(n / 10)])
  for (let n = 2; n < 1000; n++) {
    const h = Math.floor(n / 100), r = n % 100, w = (h ? (h === 1 ? ['hundert', 'einhundert'] : [ONES[h] + 'hundert']) : ['']).map((x) => x + (r ? (r === 1 ? 'eins' : below(r)) : ''))
    for (const x of w) { WORDS.set(x, n); WORDS.set(x.replace('ß', 'ss'), n) }
  }
  'two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ').forEach((w, i) => WORDS.set(w, i + 2))
  const small = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
  'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ').forEach((w, i) => small.forEach((s, n) => { for (const j of s ? ['-', ' '] : ['']) WORDS.set(w + j + s, (i + 2) * 10 + n) }))
}
const NUMBER_WORD = new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...WORDS.keys()].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{N}])`, 'giu')

/** One way of writing numbers: words as digits, decimal point, "140 zu 90" as 140/90, "2 bis 3" as 2-3. */
const digits = (s: string) => s.replace(/(?<![\p{L}])(?:ein(?:e[rmns]?)?|an?)\s+(?=(?:woche|tag|monat|stunde|jahr|tablette|hub|week|day|month|hour|year|tablet|puff)s?(?![\p{L}]))/giu, '1 ').replace(NUMBER_WORD, (w) => String(WORDS.get(w.toLowerCase())))
  .replace(/½/g, '0.5').replace(/¼/g, '0.25').replace(/¾/g, '0.75')
  .replace(/(\d)\s+(?:komma|point)\s+(?=\d)/gi, '$1.').replace(/(\d),(?=\d)/g, '$1.')
  .replace(/(\d)\s*(?:\/|\bzu\b|\bover\b)\s*(?=\d)/gi, '$1/').replace(/(\d)\s*(?:[-–]|\bbis\b|\bto\b)\s*(?=\d)/gi, '$1-')

const DRUGS = new Set([
  ...Object.values(MEDICATIONS_DATABASE).flatMap((m) => [m.name, ...m.genericName.split('/'), ...m.brandNames]).flatMap((x) => x.trim().toLowerCase().split(' ').slice(0, 1)).filter((x) => !['bayer', 'acetylsalicylic'].includes(x)),
  ...('ass paracetamol novalgin metamizol diclofenac voltaren tilidin morphin oxycodon hydromorphon fentanyl targin marcumar phenprocoumon eliquis xarelto pradaxa lixiana heparin clexane insulin ozempic wegovy mounjaro jardiance forxiga januvia thyroxin eisen magnesium kalium vitamin folsäure '
    + 'cortison kortison dexamethason hydrocortison salbutamol berodual spiriva symbicort torasemid furosemid hct spironolacton digitoxin digoxin amiodaron allopurinol colchicin pregabalin gabapentin lyrica citalopram escitalopram mirtazapin venlafaxin duloxetin quetiapin risperidon lithium lamotrigin levetiracetam valproat carbamazepin methotrexat mtx humira '
    + 'botox hyaluron lidocain propofol midazolam ciclosporin tacrolimus nitro nitrofurantoin fosfomycin cotrimoxazol doxycyclin cefuroxim penicillin clavulansäure aciclovir tamoxifen östradiol estradiol progesteron testosteron mcp vomex loperamid movicol lactulose cetirizin loratadin').split(/\s+/),
])
const SUFFIX = /(?:pril|sartan|olol|statin|prazol|mycin|micin|cillin|dipin|xaban|gliflozin|gliptin|glutid|azepam|zolam|zepam|floxacin|triptan|tinib|mab|parin|setron|solon|profen|coxib|thiazid|semid|codein|mide|cyclin|conazol|vastatin|thyroxin|barbital)$/
const NOT_DRUGS = new Set('täglich jeweils maximal maximum mindestens dosis dosierung dose daily morgens abends mittags nachts alle nach etwa circa mit von über unter gewicht weight about around auf bis beide links rechts gabe erhöhen reduzieren jetzt aktuell nimmt nehmen take takes und oder ohne kein keine dann noch zuletzt initial plus sowie insgesamt every with'.split(' '))

interface Dose { raw: string; at: number; n: string; unit: string | null; med: string | null; medRaw: string }
const words = (s: string) => [...s.matchAll(/[\p{L}][\p{L}\p{M}'’-]*/gu)].map((m) => ({ w: m[0].toLowerCase().replace(/-$/, ''), raw: m[0], at: m.index! }))
function medicines(s: string) {
  const found = words(s).filter(({ w }) => DRUGS.has(w) || (w.length > 5 && SUFFIX.test(w)))
  // Any other word right before an amount is most likely a medicine that is on no list.
  for (const m of s.matchAll(/([\p{L}][\p{L}-]{3,})\s+(?=\d[\d.]*\s*(?:mg|µg|μg|mcg|milligramm|mikrogramm|i\.?\s?e\.?|einheiten|hub|hübe)(?![\p{L}]))/giu)) {
    const w = m[1].toLowerCase()
    if (!NOT_DRUGS.has(w) && !COMMON.has(w) && !NEG.test(w) && !found.some((x) => x.at === m.index)) found.push({ w, raw: m[1], at: m.index! })
  }
  return found.sort((a, b) => a.at - b.at)
}
function doses(s: string): Dose[] {
  const meds = medicines(s)
  return [...s.matchAll(/(?<![\p{L}\d])(\d+(?:[./:x×-]\d+)*)(?:\s*(i\.\s?e\.|[%°][cC]?|[\p{L}µμ]+(?:\/[\p{L}]+)?))?/gu)].map((m) => {
    const unit = unitOf(m[2]?.replace(/\s/g, '')), med = [...meds].reverse().find((x) => x.at < m.index! && m.index! - x.at < 80 && !/[\n;]|\.\s/.test(s.slice(x.at, m.index!)))
    return { raw: unit ? m[0] : m[1], at: m.index!, n: m[1], unit, med: med?.w ?? null, medRaw: med?.raw ?? '' }
  })
}

const NEG = /^(?:kein(?:e|en|em|er|es|erlei)?|nein|nicht|nichts|nie|niemals|ohne|weder|verneint\w*|negiert|negativ\w*|no|not|none|never|without|denies|denied|deny|negative|neither|nor|cannot|\w+n['’]t)$/
const COMMON = new Set(('aber alle allem allen aller alles also auch beim bereits bisher dabei damit dann dass dessen dies diese diesem diesen dieser dieses doch durch eine einem einen einer eines etwas gegen gibt habe haben hatte hatten hier ihre ihrem ihren ihrer immer jetzt kann können mehr noch nach nachdem nahme oder ohne patient patientin patienten schon sehr sein seine seinem seinen seiner seit sich sind sonst sowie über unter viel vom von wegen weil weiter weitere weiterhin wenn werden wird wurde wurden zudem zurzeit zwischen bekannt berichtet angegeben gibt angaben '
  + 'about after again also been before being could does from have having into only over reports reported said some such than that their them then there these they this those under very were what when which while will with would known').split(' '))
const stems = (s: string) => [...new Set(words(s).map((x) => x.w).filter((w) => w.length >= 4 && !COMMON.has(w) && !NEG.test(w)).map((w) => w.slice(0, 6)))]
const share = (part: string[], whole: string[]) => (part.length ? part.filter((x) => whole.includes(x)).length / part.length : 0)
const clauses = (s: string) => s.split(/[.;,!?](?=\s|$)|\n|\s(?:und|aber|sondern|jedoch|and|but)\s/).map((x) => x.trim()).filter(Boolean)
const negated = (s: string) => clauses(s).filter((x) => words(x).some(({ w }) => NEG.test(w))).map((text) => ({ text, stems: stems(text) }))
const same = (a: string[], b: string[]) => (a.length ? share(a, b) >= 0.5 : !b.length)

/** Compares by rules, in both directions. It cannot find everything and is no substitute for reading. */
export function compare(source: string, sections: Record<string, string>): Flag[] {
  const flags: Flag[] = [], seen = new Set<string>()
  const add = (kind: Flag['kind'], where: Flag['where'], section: string | null, text: string) => {
    const key = [kind, where, section, text].join('|')
    if (!seen.has(key) && flags.length < 200) { seen.add(key); flags.push({ kind, where, section, text: text.slice(0, 200) }) }
  }
  const src = digits(source), all = digits(Object.values(sections).join('\n')), srcDoses = doses(src), srcMeds = new Set(medicines(src).map((m) => m.w)), srcNeg = negated(src), srcStems = stems(src)
  for (const [key, original] of Object.entries(sections)) {
    const s = digits(original)
    for (const d of doses(s)) {
      const hits = srcDoses.filter((x) => x.n === d.n), text = d.med && d.unit && PER_DOSE.test(d.unit) ? `${d.medRaw} ${d.raw}` : d.raw
      if (!hits.length) add(d.unit ? 'dose' : 'number', 'draft', key, text)
      else if (d.unit && !hits.some((x) => x.unit === d.unit)) add('dose', 'draft', key, text)
      else if (d.unit && d.med && PER_DOSE.test(d.unit) && !hits.some((x) => x.unit === d.unit && x.med === d.med)) add('dose', 'draft', key, text)
    }
    for (const m of medicines(s)) if (!srcMeds.has(m.w)) add('medicine', 'draft', key, m.raw)
    for (const n of negated(s)) if (!srcNeg.some((x) => same(n.stems, x.stems))) add('negation', 'draft', key, n.text)
    for (const line of original.split(/(?<=[.!?])\s+|\n/)) { const st = stems(line); if (st.length && share(st, srcStems) < 0.5) add('sentence', 'draft', key, line.trim()) }
  }
  // Left out: just as dangerous as added.
  const outDoses = doses(all), outMeds = new Set(medicines(all).map((m) => m.w)), outNeg = negated(all)
  for (const d of srcDoses) if (!outDoses.some((x) => x.n === d.n && (!d.unit || x.unit === d.unit))) add(d.unit ? 'dose' : 'number', 'source', null, d.raw)
  for (const m of medicines(src)) if (!outMeds.has(m.w)) add('medicine', 'source', null, m.raw)
  for (const n of srcNeg) if (!outNeg.some((x) => same(n.stems, x.stems))) add('negation', 'source', null, n.text)
  return flags
}
