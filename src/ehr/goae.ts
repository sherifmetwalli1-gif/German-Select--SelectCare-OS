import { GOAE_ROWS, GOAE_SOURCE, type GoaeClass } from './goae-data'

/**
 * Fees under the GOÄ (Gebührenordnung für Ärzte, https://www.gesetze-im-internet.de/go__1982/). Pure functions.
 * All money is in whole cents, all multipliers in hundredths (230 = 2,3-fach), so nothing is ever a rounded float.
 */
export { GOAE_SOURCE }
export interface GoaeItem { nr: string; section: string; cls: GoaeClass; points: number; text: string; note?: string }
export const GOAE = new Map<string, GoaeItem>(GOAE_ROWS.map(([nr, section, cls, points, text, note]) => [nr, { nr, section, cls, points, text, note }]))

/** § 5 (1) sentence 3: 5,82873 cent for each point, here in 1/100,000 cent. */
export const POINT_VALUE = 582_873

/**
 * `limit`: above this multiplier the invoice needs a written reason (§ 12 (3)). `max`: never more than this without an
 * agreement under § 2, which this program does not handle.
 * std § 5 (1) and (2); tech § 5 (3): sections A, E and O; lab § 5 (4): no. 437 and section M;
 * fixed: only the simple rate, see the general provisions of B II, B V and C VIII and the notes to nos. 52, 95 and 96.
 */
export const FACTORS: Record<GoaeClass, { limit: number; max: number }> = {
  std: { limit: 230, max: 350 }, tech: { limit: 180, max: 250 }, lab: { limit: 115, max: 130 }, fixed: { limit: 100, max: 100 },
}
/** Half the simple rate: D for surgery hours on a Saturday (note to D), E to H next to no. 51 (general provisions of B V). */
const HALF = new Set(['D', 'E', 'F', 'G', 'H'])
export const factorAllowed = (i: GoaeItem, factor: number) =>
  Number.isInteger(factor) && ((factor >= 100 && factor <= FACTORS[i.cls].max) || (factor === 50 && HALF.has(i.nr)))
export const needsReason = (i: GoaeItem, factor: number) => factor > FACTORS[i.cls].limit

/** a / b for whole numbers from 0 up. § 5 (1) sentence 4: fractions below 0.5 are dropped, 0.5 and more round up. */
export const divide = (a: number, b: number) => Math.floor((2 * a + b) / (2 * b))

/**
 * One fee: points x point value x multiplier, rounded once at the end. The simple rate itself is not rounded first,
 * because § 5 (1) rounds "bei der Bemessung von Gebühren" and calls points x point value the "Gebührensatz".
 */
export const fee = (points: number, factor: number) => divide(points * POINT_VALUE * factor, 100_000 * 100)

/** § 6a (1): 25 % less for stays in hospital, 15 % for Belegärzte and other doctors with their own practice. Not for surcharge J. */
export const STAYS = { none: 0, hospital: 25, own_practice: 15 } as const
export const reductionOf = (nr: string, amount: number, percent: number) => (nr === 'J' ? 0 : divide(amount * percent, 100))

/** Items whose official note asks for the organ or body part on the invoice (nos. 410, 420, 5035). */
export const needsDetail = (i: GoaeItem) => /untersuchten? \S+ (ist|sind) in der Rechnung anzugeben/.test(i.note ?? '')
/** B, general provision no. 3: billed more than once on a day, each needs its time on the invoice. */
export const NEEDS_TIME = new Set(['1', '3', '5', '6', '7', '8'])

// --- Items the official notes do not allow side by side --------------------------------------------------------

type Range = [string, string?]
const LIST = /(\d+[a-z]?|\b[A-J]\b|K [12])(?: bis (\d+|[A-J]\b))?/g
const ranges = (s: string): Range[] => {
  const at = s.search(/\b(Nummern?|Buchstaben?)\b/)
  return at < 0 ? [] : [...s.slice(at).replace(/\b(Nummern?|Buchstaben?)\b/g, '').matchAll(LIST)].map((m) => [m[1], m[2]])
}
const value = (nr: string) => (/^\d/.test(nr) ? parseInt(nr) : -100 + nr.charCodeAt(0))
const covers = (list: Range[], nr: string) => list.some(([a, b]) => a === nr || (!!b && /^\d/.test(a) === /^\d/.test(nr) && value(nr) >= value(a) && value(nr) <= value(b)))
const RULES = [...GOAE.values()].flatMap((i) => (i.note ?? '').split(/(?<=[a-zäöüß)])\.\s+(?=[A-ZÄÖÜ])/).flatMap((s) => {
  const m = /^Neben (.*?) (?:ist|sind) (.*?) nicht berechnungsfähig\.?$/.exec(s) ?? /^(?:Die|Der) (.*?) (?:ist|sind) neben (.*?) nicht berechnungsfähig\.?$/.exec(s)
  const one = m && ranges(m[1]), two = m && ranges(m[2])
  return one?.length && two?.length ? [[one, two]] : []
}))
/** Only finds what the notes to single items say in so many words. General provisions and other limits still need a person. */
export const excluded = (a: string, b: string) => a !== b && RULES.some(([x, y]) => (covers(x, a) && covers(y, b)) || (covers(x, b) && covers(y, a)))
