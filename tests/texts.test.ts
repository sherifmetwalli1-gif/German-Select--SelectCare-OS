import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (f: string) => readFileSync(f, 'utf8')
/** All texts marked with L('…') or L`…`. */
function marked(...files: string[]) {
  const out = new Set<string>()
  for (const s of files.map(read)) {
    for (const m of s.matchAll(/\bL\(('(?:[^'\\]|\\.)*')\)/g)) out.add(eval(m[1]))
    for (const m of s.matchAll(/\bL`/g)) {
      let key = '', n = 0, i = m.index! + 2
      while (s[i] !== '`') {
        if (s.startsWith('${', i)) { let depth = 1; i += 2; while (depth) { if (s[i] === '{') depth++; if (s[i] === '}') depth--; i++ } key += `{${n++}}` } else key += s[i++]
      }
      out.add(key)
    }
  }
  return [...out]
}
const load = (file: string, name: string) => new Function(`${read(file)}; return ${name}`)() as Record<string, Record<string, string>>
const holes = (s: string) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort().join()

describe('translations', () => {
  const patient = load('src/platform/texts.js', 'TEXTS'), staff = load('src/ehr/texts.js', 'EHR_TEXTS')
  it.each(['de', 'ar'])('patient pages are complete in %s', (lang) => { expect(marked('src/platform/account.js', 'src/platform/medisense.js', 'src/platform/home.js', 'src/platform/enquiry.js', 'src/platform/site-header.js', 'src/platform/ui.js', 'src/platform/call.js').filter((k) => !patient[lang][k])).toEqual([]) })
  it('the staff workspace is complete in German', () => { expect(marked('src/ehr/client.js', 'src/ehr/scribe-client.js', 'src/ehr/billing-ui.js', 'src/ehr/care-client.js', 'src/ehr/exchange-client.js', 'src/ehr/enquiry-client.js', 'src/ehr/task-client.js', 'src/ehr/journey-client.js', 'src/ehr/admin-client.js', 'src/platform/ui.js', 'src/platform/call.js').filter((k) => !staff.de[k])).toEqual([]) })
  it('no placeholder is lost', () => { for (const d of [patient.de, patient.ar, staff.de]) for (const [k, v] of Object.entries(d)) expect(holes(v), k).toBe(holes(k)) })
  it('patients get no English answers from their own routes', () => {
    const s = ['src/platform/patients.ts', 'src/platform/schedule.ts', 'src/platform/account-mail.ts', 'src/platform/records.ts'].map(read).join('\n')
    const said = [...s.matchAll(/(?:bad\(|ApiError\(\d+, '\w+', )'((?:[^'\\]|\\.)+)'/g)].map((m) => m[1])
    expect(said.length).toBeGreaterThan(15); expect(said.filter((k) => !patient.de[k] && !k.startsWith('The appointment must end'))).toEqual([])
  })
})
