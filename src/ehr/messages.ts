import { Hono } from 'hono'
import { commit } from './audit'
import { entry, need, type Env } from './context'
import { ApiError, bad, emailField, insert, now, ok, readBody, uuid, type Row } from './http'
import { recoveryCode } from './totp'
import { RESET_MINUTES, plainCode } from '../platform/account-mail'
import { accountMail, later, mailReady, sendAgain, work } from '../platform/mail'
import { facilityOf, localAt } from '../platform/schedule'

/** Messages to patients and the password code given out by the clinic. Mounted by routes.ts behind the staff login. */
export const messageRoutes = new Hono<Env>()

messageRoutes.post('/bookings/:id/message', async (c) => {
  need(c, 'patient:write')
  const s = c.get('staff'), b = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ? AND facility_id = ?').bind(c.req.param('id'), s.facility_id).first<Row>()
  if (!b) throw new ApiError(404, 'not_found', 'Booking not found.')
  if (!mailReady(c.env)) throw new ApiError(409, 'mail_off', 'Email is not set up at this clinic.')
  if (!['requested', 'confirmed', 'cancelled'].includes(b.status) || `${b.date} ${b.time}` <= localAt(s.country)) throw new ApiError(409, 'closed', 'There is nothing left to tell about this appointment.')
  if (!JSON.parse(await c.get('vault').open('booking:' + b.id, b.details)).email) throw new ApiError(409, 'no_address', 'There is no email address for this appointment.')
  await commit(c.env.DB, [], entry(c, 'send_message', 'booking', { resourceId: b.id, patientId: b.patient_id }))
  if (!(await sendAgain(c, b))) throw new ApiError(409, 'not_sent', 'This cannot be sent right now. Check the address, or try again in a minute.')
  return ok(c, null)
})

/**
 * A code for a new password, for patients who cannot use the email link. Staff check the person's identity first and
 * say so. Only for accounts that have to do with this clinic; for all others the answer is "not found".
 */
messageRoutes.post('/account-codes', async (c) => {
  need(c, 'patient:write')
  const s = c.get('staff'), b = await readBody(c), v = c.get('vault'), email = emailField(b)
  if (b.identityChecked !== true) throw bad('Check who the person is first.')
  // Accounts without any booking belong to the clinic that runs the patient pages.
  const home = (await facilityOf(c.env.DB))?.id === s.facility_id ? 1 : 0
  const a = await c.env.DB.prepare(`WITH ties AS (SELECT account_id, facility_id FROM bookings WHERE account_id IS NOT NULL UNION SELECT account_id, facility_id FROM waitlist WHERE account_id IS NOT NULL)
    SELECT * FROM patient_accounts a WHERE email_hash = ? AND (EXISTS (SELECT 1 FROM ties WHERE account_id = a.id AND facility_id = ?) OR (? = 1 AND NOT EXISTS (SELECT 1 FROM ties WHERE account_id = a.id)))`)
    .bind(await v.blind('email', email), s.facility_id, home).first<Row>()
  if (!a) throw new ApiError(404, 'not_found', 'There is no patient account with this email at your clinic.')
  const code = recoveryCode(), id = uuid()
  await commit(c.env.DB, [
    c.env.DB.prepare("DELETE FROM account_tokens WHERE account_id = ? AND purpose = 'code'").bind(a.id),
    insert(c, 'account_tokens', { id, purpose: 'code', account_id: a.id, token_hash: await v.blind('code:' + a.id, plainCode(code)), created_by: s.id, created_at: now(), expires_at: new Date(Date.now() + RESET_MINUTES * 60_000).toISOString() }),
  ], entry(c, 'create', 'password_code', { resourceId: a.id, detail: 'identity checked' }))
  // The owner hears about it, in case somebody else asked.
  await later(c, accountMail(c.env, v, 'code', a, 'de').then((sent) => (sent ? work(c.env, v) : null)))
  return ok(c, { code, minutes: RESET_MINUTES })
})
