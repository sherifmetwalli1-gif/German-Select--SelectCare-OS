import { Hono } from 'hono'
import { verifyChain } from './audit'
import { need, type Env } from './context'
import { all, ago, ok, type Row } from './http'
import { openEhrStatus } from './openehr'
import { fhirServer } from './outside'
import { mailReady } from '../platform/mail'

/** Is the system healthy? For administrators, without any patient data. */
export const statusRoutes = new Hono<Env>()

statusRoutes.get('/status', async (c) => {
  need(c, 'staff:manage')
  const f = c.get('staff').facility_id, db = c.env.DB
  const [mail, counts, updates, log] = await Promise.all([
    db.prepare("SELECT SUM(status = 'failed' AND created_at > ?1) AS failed, SUM(status IN ('waiting','sending')) AS waiting, MAX(CASE WHEN status = 'sent' THEN finished_at END) AS lastSent FROM mail_outbox WHERE facility_id = ?2").bind(ago(7 * 86_400_000), f).first<Row>(),
    db.prepare('SELECT (SELECT COUNT(*) FROM ehr_patients WHERE facility_id = ?1) AS patients, (SELECT COUNT(*) FROM ehr_files f JOIN ehr_patients p ON p.id = f.patient_id WHERE p.facility_id = ?1) AS files, (SELECT COALESCE(SUM(size), 0) FROM ehr_files f JOIN ehr_patients p ON p.id = f.patient_id WHERE p.facility_id = ?1) AS bytes').bind(f).first<Row>(),
    all(c, 'SELECT name, applied_at FROM d1_migrations ORDER BY id DESC LIMIT 1').catch(() => []),
    verifyChain(db, f, c.env.KV),
  ])
  return ok(c, {
    server: c.env.SERVER?.() ?? null, files: !!c.env.FILES, logIntact: log.intact, logCopy: !!c.env.KV, videoRelay: !!(c.env.TURN_URLS && c.env.TURN_SECRET), demo: c.env.DEMO === 'on', setupTokenLeft: !!c.env.EHR_BOOTSTRAP_TOKEN,
    mail: { ready: mailReady(c.env), failed: mail?.failed ?? 0, waiting: mail?.waiting ?? 0, lastSent: mail?.lastSent ?? null }, counts, openehr: await openEhrStatus(c.env, f), fhir: fhirServer(c.env)?.host ?? null, version: updates[0]?.name ?? null,
  })
})
