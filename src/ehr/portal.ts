import { Hono } from 'hono'
import { need, openPatient, save, type Ctx, type Env } from './context'
import { ApiError, all, bad, insert, must, now, ok, readBody, type Row } from './http'
import { recoveryCode } from './totp'
import { plainCode } from '../platform/account-mail'
import { accountMail, later, work } from '../platform/mail'

/** What a patient sees online: only what is shared here. The patient's side is in src/platform/records.ts. */
export const portalRoutes = new Hono<Env>()

export const CODE_DAYS = 7, GUESSES = 5
const accountOf = (c: Ctx, patientId: string) => c.env.DB.prepare('SELECT a.*, l.created_at AS linked_at FROM portal_links l JOIN patient_accounts a ON a.id = l.account_id WHERE l.patient_id = ?').bind(patientId).first<Row>()

portalRoutes.get('/patients/:id/portal', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'patient:write')
  const [account, code] = await Promise.all([accountOf(c, a.p.id), c.env.DB.prepare('SELECT expires_at FROM portal_codes WHERE patient_id = ? AND expires_at > ? AND attempts < ?').bind(a.p.id, now(), GUESSES).first<Row>()])
  await save(c, a, [], 'view', 'online_access', a.p.id)
  const d = account && JSON.parse(await c.get('vault').open('account:' + account.id, account.details))
  // Shows staff if an account may belong to somebody else. null: the record has no email to compare with.
  const sameEmail = account && a.p.email ? String(a.p.email).trim().toLowerCase() === String(d.email).trim().toLowerCase() : null
  return ok(c, { account: account ? { name: d.name, email: d.email, since: account.linked_at, sameEmail } : null, codeUntil: code?.expires_at ?? null })
})

/** Whoever has this code sees what is shared, so staff first check who the person is and say so. */
portalRoutes.post('/patients/:id/portal/code', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'patient:write'), b = await readBody(c)
  if (b.identityChecked !== true) throw bad('Check who the person is first.')
  if (await accountOf(c, a.p.id)) throw new ApiError(409, 'linked', 'An account is already connected. Disconnect it first.')
  const code = recoveryCode(), expires_at = new Date(Date.now() + CODE_DAYS * 86_400_000).toISOString()
  await save(c, a, [
    c.env.DB.prepare('DELETE FROM portal_codes WHERE patient_id = ?').bind(a.p.id),
    insert(c, 'portal_codes', { patient_id: a.p.id, code_hash: await c.get('vault').blind('portal-code', plainCode(code)), created_by: c.get('staff').id, created_at: now(), expires_at }),
  ], 'create', 'online_access_code', a.p.id, 'identity checked')
  return ok(c, { code, days: CODE_DAYS }, 201)
})

/** Ends online access at once, also an unused code. What was shared stays marked and is visible again after a new connection. */
portalRoutes.post('/patients/:id/portal/disconnect', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'patient:write')
  await save(c, a, [c.env.DB.prepare('DELETE FROM portal_links WHERE patient_id = ?').bind(a.p.id), c.env.DB.prepare('DELETE FROM portal_codes WHERE patient_id = ?').bind(a.p.id)], 'disconnect', 'online_access', a.p.id)
  return ok(c, null)
})

for (const [path, kind, table] of [['files', 'file', 'ehr_files'], ['letters', 'letter', 'ehr_letters']] as const) {
  const find = async (c: Ctx) => {
    const x = await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(must({ id: c.req.param('id') }, 'id')).first<Row>()
    if (!x) throw new ApiError(404, 'not_found', 'Record not found.')
    return { x, access: await openPatient(c, x.patient_id, 'clinical:write') }
  }
  portalRoutes.post(`/${path}/:id/share`, async (c) => {
    const { x, access } = await find(c), v = c.get('vault')
    if (x.withdrawn_at) throw new ApiError(410, 'withdrawn', 'Already withdrawn.')
    if (await c.env.DB.prepare('SELECT 1 FROM portal_shares WHERE item_id = ?').bind(x.id).first()) throw new ApiError(409, 'shared', 'The patient can already see this.')
    await save(c, access, [insert(c, 'portal_shares', { item_id: x.id, kind, patient_id: x.patient_id, shared_by: c.get('staff').id, shared_at: now() })], 'share', kind, x.id)
    const account = await accountOf(c, x.patient_id)
    // At most one email an hour, however many documents are shared. It says only that there is something to see.
    if (account) await later(c, accountMail(c.env, v, 'document', account, 'de', { link: '/account#documents', once: String(Math.floor(Date.now() / 3_600_000)) }).then((sent) => (sent ? work(c.env, v) : null)))
    return ok(c, { connected: !!account })
  })
  portalRoutes.post(`/${path}/:id/unshare`, async (c) => {
    const { x, access } = await find(c)
    await save(c, access, [c.env.DB.prepare('DELETE FROM portal_shares WHERE item_id = ?').bind(x.id)], 'unshare', kind, x.id)
    return ok(c, null)
  })
}

/** For "My work": sent by patients and not looked at yet. Restricted records only for their care team. */
export async function patientFiles(c: Ctx) {
  need(c, 'clinical:read')
  const s = c.get('staff')
  return all(c, `SELECT p.id AS patient_id, p.given_name, p.family_name, COUNT(*) AS n, MIN(f.uploaded_at) AS since FROM ehr_files f JOIN ehr_patients p ON p.id = f.patient_id
    WHERE p.facility_id = ? AND f.from_account IS NOT NULL AND f.seen_at IS NULL AND f.withdrawn_at IS NULL AND (p.restricted = 0 OR EXISTS (SELECT 1 FROM ehr_care_team m WHERE m.patient_id = p.id AND m.staff_id = ?))
    GROUP BY p.id ORDER BY since LIMIT 100`, s.facility_id, s.id)
}
