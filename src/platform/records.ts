import { Hono, type Context } from 'hono'
import { commit } from '../ehr/audit'
import { deliver, receive } from '../ehr/files'
import { forPatient } from '../ehr/journeys'
import { GUESSES } from '../ehr/portal'
import { ApiError, ago, all, dateField, insert, must, now, ok, readBody, type Row, type Secrets } from '../ehr/http'
import type { Vault } from '../ehr/vault'
import { plainCode } from './account-mail'

/**
 * Documents between the clinic and the patient account. The account sees what staff shared (src/ehr/portal.ts) and what
 * it sent itself, nothing else. Every access is in the clinic's log. Mounted by patients.ts behind its checks.
 */
type Env = { Bindings: Secrets; Variables: { vault: Vault; account: Row | null; requestId: string } }
type C = Context<any>
export const recordRoutes = new Hono<Env>()

const PER_DAY = 30
const signedIn = (c: C): Row => { const a = c.get('account'); if (!a) throw new ApiError(401, 'signed_out', 'Please sign in.'); return a }

/** The action of a patient in the clinic's log. */
const log = (c: C, p: Row, statements: D1PreparedStatement[], action: string, resource: string, resourceId: string) => commit(c.env.DB, statements, {
  facilityId: p.facility_id, staffRole: 'patient', action, resource, resourceId, patientId: p.id, sensitive: !!p.restricted, ip: c.req.header('CF-Connecting-IP'), requestId: c.get('requestId'),
})
const mine = async (c: C, patientId: string): Promise<Row> => {
  const p = await c.env.DB.prepare('SELECT p.id, p.facility_id, p.restricted, p.given_name FROM portal_links l JOIN ehr_patients p ON p.id = l.patient_id WHERE l.patient_id = ? AND l.account_id = ?').bind(patientId, signedIn(c).id).first() as Row | null
  if (!p) throw new ApiError(404, 'not_found', 'Not found.')
  return p
}

/** With the code from the clinic and the birth date, so a lost piece of paper alone opens nothing. */
recordRoutes.post('/account/connect', async (c) => {
  const a = signedIn(c), b = await readBody(c), db = c.env.DB, birth = dateField(b, 'birthDate', true), hash = await c.get('vault').blind('portal-code', plainCode(must(b, 'code', 40)))
  const wrong = () => new ApiError(400, 'wrong_code', 'The code or the birth date is wrong, or the code is too old. Please ask the clinic for a new one.')
  // Counting comes first, in one statement, so parallel guesses all count.
  const code = await db.prepare('UPDATE portal_codes SET attempts = attempts + 1 WHERE code_hash = ? AND expires_at > ? AND attempts < ? RETURNING *').bind(hash, now(), GUESSES).first<Row>()
  const p = code && await db.prepare('SELECT * FROM ehr_patients WHERE id = ? AND birth_date = ?').bind(code.patient_id, birth).first<Row>()
  if (!p) throw wrong()
  // One transaction: of two requests with the same code only the first finds it.
  const [r] = await log(c, p, [
    db.prepare('INSERT INTO portal_links (patient_id, account_id, created_at) SELECT patient_id, ?, ? FROM portal_codes WHERE code_hash = ? ON CONFLICT (patient_id) DO NOTHING').bind(a.id, now(), hash),
    db.prepare('DELETE FROM portal_codes WHERE code_hash = ?').bind(hash),
  ], 'connect', 'online_access', p.id)
  if (!r.meta.changes) throw wrong()
  return ok(c, null, 201)
})

const DOCUMENTS = `SELECT f.id, 'file' AS kind, f.title, f.category, f.mime, f.size, f.document_date, f.uploaded_at AS at, h.shared_at, h.opened_at, f.from_account FROM ehr_files f LEFT JOIN portal_shares h ON h.item_id = f.id
  WHERE f.patient_id = ?1 AND f.withdrawn_at IS NULL AND (h.item_id IS NOT NULL OR f.from_account = ?2)
  UNION ALL SELECT l.id, 'letter', l.subject, 'report', NULL, NULL, substr(l.signed_at, 1, 10), l.signed_at, h.shared_at, h.opened_at, NULL FROM ehr_letters l JOIN portal_shares h ON h.item_id = l.id WHERE l.patient_id = ?1
  ORDER BY 8 DESC`
async function documents(c: C, patientId: string, accountId: string) {
  const v: Vault = c.get('vault')
  return Promise.all((await all(c, DOCUMENTS, patientId, accountId)).map(async (d) => ({
    id: d.id, kind: d.kind, title: await v.open((d.kind === 'file' ? 'file-title:' : 'letter-subject:') + d.id, d.title), category: d.category, mime: d.mime, size: d.size, documentDate: d.document_date,
    at: d.shared_at ?? d.at, sent: d.from_account === accountId, isNew: !!d.shared_at && !d.opened_at,
  })))
}
const linked = (c: C, accountId: string) => all(c, 'SELECT p.id, p.given_name, p.family_name FROM portal_links l JOIN ehr_patients p ON p.id = l.patient_id WHERE l.account_id = ? ORDER BY l.created_at', accountId)

recordRoutes.get('/account/records', async (c) => {
  const a = signedIn(c)
  return ok(c, { ready: !!c.env.FILES, records: await Promise.all((await linked(c, a.id)).map(async (p) => ({ id: p.id, name: `${p.given_name} ${p.family_name}`, journey: await forPatient(c.env.DB, c.get('vault'), p.id), documents: await documents(c, p.id, a.id) }))) })
})
export const exportRecords = async (c: C, accountId: string) => Promise.all((await linked(c, accountId)).map(async (p) => ({ record: `${p.given_name} ${p.family_name}`, journey: await forPatient(c.env.DB, c.get('vault'), p.id), documents: (await documents(c, p.id, accountId)).map(({ title, category, documentDate, at, sent }) => ({ title, category, documentDate, at, sentByYou: sent })) })))

const opened = (c: C, id: string) => c.env.DB.prepare('UPDATE portal_shares SET opened_at = ? WHERE item_id = ? AND opened_at IS NULL').bind(now(), id)

recordRoutes.get('/account/records/:id/files/:file/content', async (c) => {
  const p = await mine(c, c.req.param('id')), f = await c.env.DB.prepare(`SELECT f.* FROM ehr_files f LEFT JOIN portal_shares h ON h.item_id = f.id
    WHERE f.id = ? AND f.patient_id = ? AND f.withdrawn_at IS NULL AND (h.item_id IS NOT NULL OR f.from_account = ?)`).bind(c.req.param('file'), p.id, signedIn(c).id).first<Row>()
  if (!f) throw new ApiError(404, 'not_found', 'Not found.')
  return deliver(c, f, (download) => log(c, p, [opened(c, f.id)], download ? 'export' : 'view', 'file', f.id))
})

recordRoutes.get('/account/records/:id/letters/:letter', async (c) => {
  const p = await mine(c, c.req.param('id')), v = c.get('vault'), l = await c.env.DB.prepare(`SELECT l.*, s.name AS author, x.name AS facility FROM ehr_letters l JOIN portal_shares h ON h.item_id = l.id JOIN ehr_staff s ON s.id = l.author_id JOIN ehr_facilities x ON x.id = s.facility_id
    WHERE l.id = ? AND l.patient_id = ?`).bind(c.req.param('letter'), p.id).first<Row>()
  if (!l) throw new ApiError(404, 'not_found', 'Not found.')
  const letter = { subject: await v.open('letter-subject:' + l.id, l.subject), recipient: await v.open('letter-to:' + l.id, l.recipient), body: await v.open('letter:' + l.id, l.body), author: l.author, facility: l.facility, date: l.signed_at.slice(0, 10) }
  await log(c, p, [opened(c, l.id)], 'view', 'letter', l.id)
  return ok(c, letter)
})

recordRoutes.post('/account/records/:id/files', async (c) => {
  const p = await mine(c, c.req.param('id')), a = signedIn(c)
  const { n } = (await c.env.DB.prepare('SELECT COUNT(*) AS n FROM ehr_files WHERE from_account = ? AND uploaded_at > ?').bind(a.id, ago(86_400_000)).first<Row>())!
  if (n >= PER_DAY) throw new ApiError(429, 'too_many', 'You have sent many files today. Please continue tomorrow or call the clinic.')
  const { row, undo } = await receive(c)
  try { await log(c, p, [insert(c, 'ehr_files', { ...row, patient_id: p.id, from_account: a.id })], 'create', 'file', row.id) } catch (e) { await undo(); throw e }
  return ok(c, { id: row.id }, 201)
})

recordRoutes.post('/account/records/:id/disconnect', async (c) => {
  const p = await mine(c, c.req.param('id'))
  await log(c, p, [c.env.DB.prepare('DELETE FROM portal_links WHERE patient_id = ? AND account_id = ?').bind(p.id, signedIn(c).id)], 'disconnect', 'online_access', p.id)
  return ok(c, null)
})
