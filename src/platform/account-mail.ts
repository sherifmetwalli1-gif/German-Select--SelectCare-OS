import { Hono, type Context } from 'hono'
import { ApiError, ago, emailField, must, now, ok, password, readBody, uuid, type Row, type Secrets } from '../ehr/http'
import { hashPassword, hex } from '../ehr/security'
import type { Vault } from '../ehr/vault'
import { accountMail, later, mailReady, work } from './mail'

/** Forgotten password and confirmation of the email address. Mounted by patients.ts behind its checks. */

type Env = { Bindings: Secrets; Variables: { vault: Vault; account: Row | null; requestId: string } }
type C = Context<any>
export const accountMailRoutes = new Hono<Env>()

const MINUTE = 60_000, HOUR = 60 * MINUTE
export const RESET_MINUTES = 30
const PER_ADDRESS = 5, PER_EMAIL = 3, GUESSES = 10
const secret = () => hex(crypto.getRandomValues(new Uint8Array(32)).buffer)
const until = (ms: number) => new Date(Date.now() + ms).toISOString()
const wrong = () => new ApiError(400, 'wrong_code', 'This link or code is wrong, was already used or is too old. Please ask for a new one.')
/** Typed from paper or from a call, so spaces, hyphens and small letters do not matter. */
export const plainCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')

const addToken = (c: C, row: Row) => c.env.DB.prepare(`INSERT INTO account_tokens (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`).bind(...Object.values(row).map((x) => x ?? null)) as D1PreparedStatement

/** Sends the link that confirms the address of an account. At most three per hour. */
export async function sendConfirmation(c: C, a: Row, language: unknown): Promise<boolean> {
  if (!mailReady(c.env)) return false
  const v: Vault = c.get('vault'), token = secret()
  const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM account_tokens WHERE account_id = ? AND purpose = 'confirm' AND created_at > ?").bind(a.id, ago(HOUR)).first() as Row
  if (n.n >= PER_EMAIL) throw new ApiError(429, 'too_many', 'Too many requests. Please try again in an hour or call us.')
  await addToken(c, { id: uuid(), purpose: 'confirm', account_id: a.id, token_hash: await v.blind('confirm', token), created_at: now(), expires_at: until(7 * 24 * HOUR) }).run()
  return accountMail(c.env, v, 'confirm', a, language, { link: '/account#confirm=' + token })
}

accountMailRoutes.post('/account/forgot', async (c) => {
  const b = await readBody(c), email = emailField(b), v = c.get('vault'), db = c.env.DB
  if (!mailReady(c.env)) throw new ApiError(409, 'mail_off', 'Please call the clinic. They give you a code for a new password.')
  const email_hash = await v.blind('email', email), ip = c.req.header('CF-Connecting-IP'), ip_hash = ip ? await v.blind('ip', ip) : null, id = uuid()
  const used = (await db.prepare("SELECT (SELECT COUNT(*) FROM account_tokens WHERE ip_hash = ?1 AND purpose = 'reset' AND created_at > ?3) AS ip, (SELECT COUNT(*) FROM account_tokens WHERE email_hash = ?2 AND purpose = 'reset' AND created_at > ?3) AS email").bind(ip_hash, email_hash, ago(HOUR)).first<Row>())!
  if (used.ip >= PER_ADDRESS) throw new ApiError(429, 'too_many', 'Too many requests. Please try again in an hour or call us.')
  await addToken(c, { id, purpose: 'reset', email_hash, ip_hash, created_at: now(), expires_at: until(RESET_MINUTES * MINUTE) }).run()
  // Whether the account exists is only looked up after the answer, so neither the text nor the time gives it away.
  await later(c, (async () => {
    // Links already sent stay valid, so somebody else's requests cannot lock the owner out.
    const a = await db.prepare('SELECT * FROM patient_accounts WHERE email_hash = ?').bind(email_hash).first<Row>()
    if (!a || used.email >= PER_EMAIL) return
    const token = secret()
    await db.prepare('UPDATE account_tokens SET account_id = ?, token_hash = ? WHERE id = ?').bind(a.id, await v.blind('reset', token), id).run()
    if (await accountMail(c.env, v, 'reset', a, b.language, { link: '/account#reset=' + token, minutes: RESET_MINUTES })) await work(c.env, v)
  })())
  return ok(c, null)
})

/** Either the token from the email, or the email address with the code from the clinic. */
accountMailRoutes.post('/account/reset', async (c) => {
  const b = await readBody(c), v = c.get('vault'), db = c.env.DB
  const next = password(b, 'password')
  let t: Row | null = null
  if (b.token !== undefined) {
    t = await db.prepare("SELECT * FROM account_tokens WHERE token_hash = ? AND purpose = 'reset' AND used_at IS NULL AND expires_at > ?").bind(await v.blind('reset', must(b, 'token', 100)), now()).first<Row>()
  } else {
    const email = emailField(b), code = plainCode(must(b, 'code', 40))
    // Counting comes first, in one statement, so parallel guesses all count.
    const open = await db.prepare(`UPDATE account_tokens SET attempts = attempts + 1 WHERE purpose = 'code' AND used_at IS NULL AND expires_at > ? AND attempts < ?
      AND account_id = (SELECT id FROM patient_accounts WHERE email_hash = ?) RETURNING *`).bind(now(), GUESSES, await v.blind('email', email)).first<Row>()
    const hash = await v.blind('code:' + (open?.account_id ?? 'none'), code)
    t = open && open.token_hash === hash ? open : null
  }
  if (!t?.account_id) throw wrong()
  const hash = await hashPassword(next), at = now()
  // One transaction: of two requests with the same token only the first finds it unused.
  const [r] = await db.batch([
    db.prepare(`UPDATE patient_accounts SET password_hash = ?1, token_version = token_version + 1, failed_logins = 0, locked_until = NULL${t.purpose === 'reset' ? ', email_confirmed_at = COALESCE(email_confirmed_at, ?4)' : ''}
      WHERE id = ?2 AND EXISTS (SELECT 1 FROM account_tokens WHERE id = ?3 AND used_at IS NULL AND expires_at > ?4)`).bind(hash, t.account_id, t.id, at),
    db.prepare("UPDATE account_tokens SET used_at = ? WHERE account_id = ? AND purpose IN ('reset','code') AND used_at IS NULL").bind(at, t.account_id),
  ])
  if (!r.meta.changes) throw wrong()
  await tellChanged(c, t.account_id, b.language)
  return ok(c, null)
})

/** The owner hears about every new password. Never throws. */
export async function tellChanged(c: C, accountId: string, language: unknown) {
  await later(c, (async () => {
    const a = await c.env.DB.prepare('SELECT * FROM patient_accounts WHERE id = ?').bind(accountId).first() as Row | null
    if (a && await accountMail(c.env, c.get('vault'), 'changed', a, language)) await work(c.env, c.get('vault'))
  })())
}

accountMailRoutes.post('/account/confirm', async (c) => {
  const b = await readBody(c), hash = await c.get('vault').blind('confirm', must(b, 'token', 100)), at = now()
  // Opening the link twice is no mistake, so the token stays usable until it expires. It opens nothing.
  const r = await c.env.DB.prepare("UPDATE patient_accounts SET email_confirmed_at = COALESCE(email_confirmed_at, ?1) WHERE id = (SELECT account_id FROM account_tokens WHERE token_hash = ?2 AND purpose = 'confirm' AND expires_at > ?1)").bind(at, hash).run()
  if (!r.meta.changes) throw wrong()
  return ok(c, null)
})

accountMailRoutes.post('/account/confirm/send', async (c) => {
  const a = c.get('account')
  if (!a) throw new ApiError(401, 'signed_out', 'Please sign in.')
  if (!mailReady(c.env)) throw new ApiError(409, 'mail_off', 'Email is not set up at this clinic.')
  if (await sendConfirmation(c, a, (await readBody(c)).language)) await later(c, work(c.env, c.get('vault')))
  return ok(c, null)
})
