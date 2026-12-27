import { commit } from './audit'
import type { Row } from './http'
import { hashPassword } from './security'
import { recoveryCode } from './totp'

/** A password for one sign-in: ends all sessions, lifts a lock and has to be replaced by the person. */
export async function temporaryPassword(db: D1Database, staffId: string) {
  const password = `${recoveryCode()}-${recoveryCode()}`
  return {
    password,
    statement: db.prepare('UPDATE ehr_staff SET password_hash = ?, must_change_password = 1, failed_logins = 0, locked_until = NULL, on_call_until = NULL, token_version = token_version + 1 WHERE id = ?').bind(await hashPassword(password), staffId),
  }
}

/** For the last administrator who cannot sign in any more. Only for people with access to the server, see docs/HOSTINGER.md. */
export async function recoverAdmin(db: D1Database, email: string): Promise<string> {
  const s = await db.prepare("SELECT * FROM ehr_staff WHERE email = ? AND role = 'admin'").bind(email.trim()).first<Row>()
  if (!s) throw new Error('There is no administrator with this email.')
  const { password, statement } = await temporaryPassword(db, s.id)
  await commit(db, [statement, db.prepare('UPDATE ehr_staff SET active = 1, mfa_on = 0, mfa_secret = NULL, mfa_recovery = NULL WHERE id = ?').bind(s.id)],
    { facilityId: s.facility_id, staffId: s.id, staffRole: 'admin', action: 'password_reset', resource: 'staff', resourceId: s.id, detail: 'on the server, with two-step login' })
  return password
}
