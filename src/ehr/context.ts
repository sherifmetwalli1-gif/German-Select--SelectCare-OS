import type { Context } from 'hono'
import { commit, type AuditEntry } from './audit'
import { ApiError, now, type Row, type Secrets } from './http'
import { can, type Permission, type Role } from './rules'
import type { Vault } from './vault'

export interface Staff {
  id: string; facility_id: string; email: string; name: string; role: Role; license_no: string | null
  facility_name: string; country: string; hie: string | null; mfa_on: number; must_change_password: number
}
export type Env = {
  Bindings: Secrets
  Variables: { staff: Staff; vault: Vault; requestId: string }
}
export type Ctx = Context<Env>

export function entry(c: Ctx, action: string, resource: string, more: Partial<AuditEntry> = {}): AuditEntry {
  const s = c.get('staff')
  return {
    facilityId: s.facility_id, staffId: s.id, staffRole: s.role, action, resource,
    ip: c.req.header('CF-Connecting-IP'), requestId: c.get('requestId'), ...more,
  }
}
export const need = (c: Ctx, p: Permission) => {
  if (!can(c.get('staff').role, p)) throw new ApiError(403, 'forbidden', 'Your role does not allow this.')
}

/** Loads a patient of the caller's facility and enforces the restricted-record rule. */
export async function openPatient(c: Ctx, id: string, permission: Permission): Promise<{ p: Row; breakGlass: boolean }> {
  need(c, permission)
  const s = c.get('staff')
  const p = await c.env.DB.prepare('SELECT * FROM ehr_patients WHERE id = ? AND facility_id = ?').bind(id, s.facility_id).first<Row>()
  if (!p) throw new ApiError(404, 'not_found', 'Patient not found.')
  const demographicsOnly = permission === 'patient:read' || permission === 'patient:write'
  if (!p.restricted || demographicsOnly) return { p, breakGlass: false }

  const member = await c.env.DB.prepare('SELECT 1 FROM ehr_care_team WHERE patient_id = ? AND staff_id = ?').bind(id, s.id).first()
  if (member) return { p, breakGlass: false }
  const grant = await c.env.DB
    .prepare('SELECT 1 FROM ehr_break_glass WHERE patient_id = ? AND staff_id = ? AND expires_at > ?').bind(id, s.id, now()).first()
  if (grant) return { p, breakGlass: true }
  await commit(c.env.DB, [], entry(c, 'access_denied', 'patient', { resourceId: id, patientId: id, sensitive: true }))
  throw new ApiError(403, 'restricted', 'This record is restricted to the care team.', { canBreakGlass: can(s.role, 'break_glass') })
}

/** Writes clinical rows for a patient together with the audit entry. */
export async function save(c: Ctx, a: { p: Row; breakGlass: boolean }, statements: D1PreparedStatement[], action: string, resource: string, resourceId: string, detail?: string) {
  return commit(c.env.DB, statements, entry(c, action, resource, {
    resourceId, patientId: a.p.id, breakGlass: a.breakGlass, sensitive: !!a.p.restricted, detail,
  }))
}
