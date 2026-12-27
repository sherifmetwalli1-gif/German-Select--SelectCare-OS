import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import app from '../src/index'
import { MEDISENSE_DATA } from '../src/pages/account'

vi.spyOn(console, 'log').mockImplementation(() => {})
const src = readFileSync('src/platform/triage.js', 'utf8'), M = new Function(`${src}; return MEDISENSE`)() as any
const ids = MEDISENSE_DATA.symptoms.map((s) => s.id), all = new Set(ids)
/** "id", "id!" strong, "id?" mild; "~" sudden, "+" getting worse, "w" weeks, "m" months, "t" today. Default: moderate, some days. */
const sym = (x: string) => { const [id, f = ''] = x.split(':'); if (!all.has(id)) throw new Error('no such symptom: ' + id); return { id, strength: f.includes('!') ? 3 : f.includes('?') ? 1 : 2, since: f.includes('w') ? 'weeks' : f.includes('m') ? 'months' : f.includes('t') ? 'today' : 'days', sudden: f.includes('~'), worse: f.includes('+') } }
const run = (s: string, p: any = {}) => M.run({ age: 35, sex: 'other', pregnant: false, risks: [], ...p, symptoms: s.split(' ').map(sym) })

// Textbook cases. A doctor should read and extend this list: docs/MEDISENSE.md
const CASES: [string, number, string, any?][] = [
  ['heart attack', 3, 'chest-pain-pressure:t excessive-sweating:t nausea:t', { age: 62 }], ['heart attack in a woman without pressure', 3, 'chest-pain:t shortness-breath:t nausea:t', { age: 66, sex: 'female' }], ['new mild chest pain at 55', 3, 'chest-pain:?', { age: 55 }],
  ['chest pain when breathing at 25', 2, 'chest-pain-breathing', { age: 25 }], ['stroke, speech', 3, 'speech-slurred:t', { age: 70 }], ['stroke, arm and leg', 3, 'numbness-limbs:t~', { age: 70 }], ['stroke, balance', 3, 'balance-problems:t~', { age: 70 }], ['sudden loss of sight', 3, 'vision-loss-sudden:t', { age: 65 }],
  ['tingling for months', 1, 'numbness-limbs:?m'], ['anaphylaxis', 3, 'hives:t difficulty-breathing:t'], ['swollen lips', 3, 'swelling-lips-tongue:t'], ['hives only', 1, 'hives'], ['meningitis', 3, 'fever neck-stiffness headache-severe', { age: 20 }], ['fever with spots', 3, 'high-fever petechiae', { age: 4 }],
  ['blood poisoning', 3, 'fever confusion', { age: 80 }], ['thunderclap headache', 3, 'headache:!t~'], ['strong headache without other signs', 2, 'headache-severe'], ['lung clot', 3, 'leg-swelling-one shortness-breath'], ['leg clot', 2, 'leg-swelling-one'], ['seizure', 3, 'seizure:t'], ['asthma attack', 3, 'wheezing:!t'],
  ['thoughts of suicide', 3, 'suicidal-thoughts:m'], ['vomiting blood', 3, 'vomiting-blood'], ['black stool', 2, 'black-stool'], ['black stool and dizzy', 3, 'black-stool dizziness'], ['black stool on blood thinners', 3, 'black-stool', { risks: ['thinner'] }],
  ['appendicitis', 2, 'abdominal-pain-right-lower fever nausea', { age: 22 }], ['sudden strong belly pain', 3, 'abdominal-pain:!t~'], ['torsion', 3, 'testicular-pain:t~', { age: 16, sex: 'male' }], ['cannot pass urine', 3, 'inability-urinate:t', { age: 72, sex: 'male' }],
  ['trapped nerves', 3, 'back-pain-lower incontinence'], ['back pain with weak leg', 2, 'back-pain-radiating muscle-weakness'], ['ectopic pregnancy', 3, 'missed-period:w pelvic-pain-severe:!', { sex: 'female', age: 28 }], ['bleeding with pain in pregnancy', 3, 'vaginal-bleeding-abnormal abdominal-pain', { sex: 'female', pregnant: true }],
  ['pre-eclampsia', 3, 'headache-severe swelling-face', { sex: 'female', pregnant: true }], ['fever during chemotherapy', 3, 'fever', { risks: ['immune'] }], ['fever after an operation', 2, 'fever', { risks: ['surgery'] }], ['breathless after an operation', 3, 'shortness-breath', { risks: ['surgery'] }],
  ['diabetes out of balance', 3, 'thirst-excessive vomiting', { risks: ['diabetes'] }], ['foot ulcer with diabetes', 2, 'skin-ulcer:w', { risks: ['diabetes'] }], ['red painful eye, blurred', 2, 'red-eyes eye-pain blurred-vision'], ['new floaters', 2, 'floaters:t~'], ['jaundice', 2, 'yellow-eyes'],
  ['infant with fever', 3, 'fever:t', { age: 0 }], ['toddler with a cough', 2, 'cough:?', { age: 1 }], ['fainting with racing heart', 3, 'fainting:t palpitations:t'], ['headache on blood thinners', 3, 'headache:t~', { risks: ['thinner'], age: 78 }],
  ['a cold', 0, 'runny-nose sore-throat sneezing', { age: 30 }], ['tension headache', 0, 'headache-tension:?'], ['dry skin', 0, 'dry-skin:?'], ['back strain', 0, 'back-pain-lower'], ['stomach upset', 0, 'diarrhea nausea'], ['a cold at 80', 1, 'runny-nose', { age: 80 }],
  ['cough for weeks', 1, 'cough:w'], ['weight loss', 1, 'weight-loss-unexplained:m'], ['breast lump', 1, 'breast-lump:w'], ['hair loss', 1, 'hair-loss:m'], ['knee pain', 1, 'knee-pain:w'], ['fever getting much worse', 2, 'fever:!+'],
]

describe('MediSense rules', () => {
  it.each(CASES)('%s: %i', (_, level, s, p) => { expect(run(s, p).level).toBe(level) })
  it('always gives a reason, except when there is none to worry', () => { for (const [n, level, s, p] of CASES) expect(run(s, p).why.length > 0, n).toBe(level > 0) })
  it('adding symptoms, strength or risks never makes it less urgent', () => {
    const risks = ['heart', 'diabetes', 'immune', 'thinner', 'surgery']
    let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    for (let i = 0; i < 20000; i++) {
      const p = { age: rnd(95), sex: 'other', pregnant: rnd(4) === 0, risks: risks.filter(() => rnd(4) === 0), symptoms: Array.from({ length: 1 + rnd(3) }, () => ({ id: ids[rnd(ids.length)], strength: 1 + rnd(3), since: ['today', 'days'][rnd(2)], sudden: rnd(2) === 0, worse: rnd(2) === 0 })) }, was = M.run(p).level
      const extra = ids[rnd(ids.length)]; if (p.symptoms.some((x) => x.id === extra) || new Set(p.symptoms.map((x) => x.id)).size < p.symptoms.length) continue // the page offers each symptom once
      const more = { ...p, risks: [...new Set([...p.risks, risks[rnd(5)]])], symptoms: [...p.symptoms.map((s) => ({ ...s, strength: 3, sudden: true, worse: true })), { id: extra, strength: 1, since: 'days', sudden: false, worse: false }] }
      expect(M.run(more).level, JSON.stringify([p, more])).toBeGreaterThanOrEqual(was)
    }
  })
  it('knows every symptom it names, and every reason has a text', () => {
    const named = [...src.matchAll(/list\(['`]([^'`]+)['`]\)/g)].slice(0, -1).flatMap((m) => m[1].trim().split(/\s+/)).filter((x) => x.includes('-') || all.has(x))
    // "increased-urination" is a double entry that the page does not offer.
    expect([...new Set([...named, ...M.words, ...Object.values(M.lists).flat() as string[]])].filter((x) => !all.has(x) && x !== 'increased-urination')).toEqual([])
    const codes = new Set([...src.matchAll(/add\([^;]*?'(\w+)'/g)].map((m) => m[1])), page = readFileSync('src/platform/medisense.js', 'utf8')
    for (const s of ids) for (const strength of [1, 3]) for (const w of run(s).why.concat(M.run({ age: 80, sex: 'female', pregnant: true, risks: ['immune'], symptoms: [{ id: s, strength, since: 'weeks', sudden: true, worse: true }] }).why)) codes.add(w.code)
    expect([...codes].filter((c) => !new RegExp(`\\b${c}: L\\(`).test(page))).toEqual([])
  })
  it('no symptom is in two lists', () => { const l = Object.values(M.lists).flat(); expect(new Set(l).size).toBe(l.length) })
})

describe('MediSense search', () => {
  it.each([['my chest hurts', 'chest-pain'], ['Bauchweh', 'abdominal-pain'], ['Atemnot', 'shortness-breath'], ['mir ist schwindelig', 'dizziness'], ['Rückenschmerzen', 'back-pain'], ['ich habe Fieber', 'fever'], ['صداع', 'headache'], ['حمى', 'fever'], ['kann nicht schlafen, schlaflos', 'insomnia'], ['Selbstmord', 'suicidal-thoughts'], ['knee', 'knee-pain'], ['Kopfschmerzen', 'headache']])('%s', (q, id) => {
    expect(M.find(MEDISENSE_DATA.symptoms, q).map((s: any) => s.id)).toContain(id)
  })
  it('nonsense finds nothing', () => { expect(M.find(MEDISENSE_DATA.symptoms, 'xqzw')).toEqual([]) })
})

describe('MediSense page', () => {
  it('replaces the earlier versions, and their analysis is gone', async () => {
    for (const p of ['/medisense-pro', '/symptom-analyzer', '/symptom-checker', '/ai-diagnosis']) expect((await app.request(p + '?lang=de')).headers.get('Location')).toBe('/medisense?lang=de')
    for (const p of ['/api/medisense/analyze', '/api/medisense/v4/analyze', '/api/medisense/v2/analyze', '/api/medisense-pro/analyze']) expect((await app.request(p, { method: 'POST', body: '{}' })).status).toBe(404)
  })
  it('loads nothing from elsewhere and makes no claims', async () => {
    const s = await (await app.request('/medisense')).text(); expect(s).not.toMatch(/https?:\/\/(?!www\.w3)/); expect(s).not.toMatch(/accuracy|98%|diagnostic engine/i)
    expect(readFileSync('src/platform/medisense.js', 'utf8')).not.toMatch(/fetch\(|XMLHttp|sendBeacon/)
  })
  it('every symptom has a name in all languages', () => { for (const s of MEDISENSE_DATA.symptoms) expect(s.names.filter(Boolean), s.id).toHaveLength(3) })
})
