import { readdirSync, readFileSync, statSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { person, setup } from './harness'
import app from '../src/index'
import { LEGAL } from '../src/data/legal'

vi.spyOn(console, 'log').mockImplementation(() => {})
let t: Awaited<ReturnType<typeof setup>>, doc: any, desk: any, auditor: any
const today = new Date().toISOString().slice(0, 10)
beforeAll(async () => { t = await setup(); doc = await t.member('physician', 'Doc'); desk = await t.member('reception', 'Desk'); auditor = await t.member('auditor', 'Auditor') })
afterAll(() => t.mf.dispose())

describe('proof of duties', () => {
  it('admins record, auditors read, everyone else is kept out', async () => {
    const x = { topic: 'training', doneOn: today, note: 'All staff, phishing' }
    for (const c of [doc, desk]) { expect((await c.get('/compliance')).status).toBe(403); expect((await c.post('/compliance', x)).status).toBe(403) }
    expect((await auditor.post('/compliance', x)).status).toBe(403); expect((await t.admin.post('/compliance', x)).status).toBe(201)
    const d = (await auditor.get('/compliance')).data
    expect(d.duties.find((y: any) => y.topic === 'training')).toMatchObject({ last: today, state: 'done' }); expect(d.duties.find((y: any) => y.topic === 'risk_analysis').state).toBe('missing')
    expect(d.entries[0]).toMatchObject({ note: 'All staff, phishing', by: 'Admin' }); expect(d.checks).toMatchObject({ logIntact: true, withoutTwoStep: [], unused: [] })
  })
  it('old proof becomes overdue, a newer one counts even if entered first', async () => {
    await t.admin.post('/compliance', { topic: 'backup_test', doneOn: '2024-01-10', note: 'old' }); const state = async () => (await auditor.get('/compliance')).data.duties.find((y: any) => y.topic === 'backup_test').state
    expect(await state()).toBe('overdue'); await t.admin.post('/compliance', { topic: 'backup_test', doneOn: today, note: 'new' }); await t.admin.post('/compliance', { topic: 'backup_test', doneOn: '2024-02-10', note: 'late entry' }); expect(await state()).toBe('done')
  })
  it('a log review names the last entry it covers', async () => {
    await t.admin.post('/compliance', { topic: 'log_review', doneOn: today, note: 'nothing unusual' })
    expect((await auditor.get('/compliance')).data.entries.find((e: any) => e.topic === 'log_review').logSeq).toBeGreaterThan(0)
  })
  it('shows staff without a second step and refuses bad input', async () => {
    await t.admin.post('/staff', { name: 'New Nurse', email: 'nn@test.example', role: 'nurse', password: 'a long first password' })
    expect((await auditor.get('/compliance')).data.checks.withoutTwoStep).toEqual(['New Nurse'])
    for (const x of [{ topic: 'x' }, { doneOn: '2999-01-01' }, { note: '' }]) expect((await t.admin.post('/compliance', { topic: 'training', doneOn: today, note: 'n', ...x })).status).toBe(400)
  })
})

describe('data given to others', () => {
  const x = { disclosedOn: today, recipient: 'Gesundheitsamt', address: 'Rathausplatz 1', what: 'Lab result', purpose: 'Legal duty to report' }
  it('is sealed, listed for clinical staff, and leaves out entries older than six years', async () => {
    const p = (await desk.post('/patients', person())).data, at = `/patients/${p.id}/disclosures`
    expect((await desk.post(at, x)).status).toBe(403); expect((await desk.get(at)).status).toBe(403)
    expect((await doc.post(at, x)).status).toBe(201); await doc.post(at, { ...x, disclosedOn: '2015-01-01' })
    const list = (await doc.get(at)).data; expect(list).toHaveLength(1); expect(list[0]).toMatchObject({ ...x, by: 'Doc' }); expect((await doc.post(at, { ...x, purpose: '' })).status).toBe(400)
    expect(JSON.stringify((await t.DB.prepare('SELECT * FROM ehr_disclosures').all()).results)).not.toContain('Gesundheitsamt')
  })
  it('neither list can be changed or deleted', async () => {
    for (const table of ['ehr_disclosures', 'ehr_compliance']) { await expect(t.DB.prepare(`UPDATE ${table} SET recorded_at = 'x'`).run()).rejects.toThrow(/locked/); await expect(t.DB.prepare(`DELETE FROM ${table}`).run()).rejects.toThrow(/deleted/) }
  })
})

describe('Impressum and claims', () => {
  const page = async (p: string) => (await app.request(p, {}, t.env)).text()
  it('shows the known details and says which are missing', async () => {
    const de = await page('/impressum'); for (const x of [LEGAL.name, ...LEGAL.address, LEGAL.email, ...LEGAL.phones, '§ 5 DDG']) expect(de).toContain(x)
    expect(de.includes('noch ergänzt')).toBe([LEGAL.legalForm, LEGAL.representative, LEGAL.register, LEGAL.vatId, LEGAL.authority, LEGAL.profession].includes(null)); for (const x of ['Urheberrecht', 'Links zu anderen Websites', 'Eigene Inhalte']) expect(de).toContain(x)
    const en = await page('/impressum?lang=en'); expect(en).toContain('Legal notice'); expect(en).not.toContain('Urheberrecht')
    // The EU dispute platform closed in July 2025, and details of other companies must never slip in.
    for (const x of [de, en]) { expect(x).not.toMatch(/ec\.europa\.eu|zollsoft|doctolib|HRB 507075|HRB 175963/i); expect(x.includes('MStV')).toBe(LEGAL.editor !== null) }
  })
  it.each(['/', '/doctors', '/services', '/subscription', '/booking', '/video', '/account', '/ehr', '/instant-doctor', '/patient-dashboard', '/medisense'])('%s links to it once and makes no unproven certification claim', async (p) => {
    const s = await page(p); for (const x of ['impressum', 'datenschutz']) expect(s.split(`href="/${x}"`)).toHaveLength(2); expect(s).not.toMatch(/JCI|TEMOS|ISO 13485|ISO 27001|SOC 2|(HIPAA|GDPR|DSGVO)[ -](Compliant|Ready|konform)|MD Reviewed/i)
  })
  it('the privacy notice says what is stored and what is still open, without scripts', async () => {
    for (const [p, words] of [['/datenschutz', ['Verantwortlich', 'Buchung', 'MediSense', 'Ihre Rechte', '80 Tage']], ['/datenschutz?lang=en', ['Who is responsible', 'Booking', 'MediSense', 'Your rights', '80 days']]] as const) {
      const s = await page(p); for (const x of [...words, LEGAL.name, LEGAL.email]) expect(s).toContain(x)
      expect(s).not.toMatch(/<script|https?:\/\/(?!germanselect)/); expect(s.includes('class="note"')).toBe([LEGAL.hosting, LEGAL.privacyOfficer, LEGAL.euRepresentative, LEGAL.retention].includes(null))
    }
    expect(await page('/datenschutz')).not.toContain('E-Mail-Dienst')
    const mail = { ...t.env, MAIL_URL: 'https://mail.example/send', MAIL_KEY: 'x', MAIL_FROM: 'clinic@example.org', SITE_URL: 'https://site.example' }
    expect(await (await app.request('/datenschutz', {}, mail)).text()).toContain('E-Mail-Dienst')
    expect(await page('/datenschutz')).not.toContain('Schreibhilfe')
    expect(await (await app.request('/datenschutz', {}, { ...t.env, SCRIBE_TEXT_URL: 'https://notes.example' })).text()).toContain('Schreibhilfe')
    expect((await app.request('/privacy', {}, t.env)).headers.get('Location')).toBe('/datenschutz?lang=en')
  })
  it('no source file claims a certificate, or HIPAA or GDPR compliance', () => {
    const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? files(`${d}/${f}`) : [`${d}/${f}`]))
    expect(files('src').filter((f) => /JCI|Joint Commission|TEMOS|ISO 13485|ISO 27001|SOC 2|(HIPAA|GDPR|DSGVO)[/ -]*(GDPR)?[ -]*(compliant|ready|konform|certified)|(hipaa|gdpr)Compliant|MD[ -]Reviewed/i.test(readFileSync(f, 'utf8')))).toEqual([])
  })
})
