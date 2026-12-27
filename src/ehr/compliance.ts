import { Hono } from 'hono'
import { commit, verifyChain } from './audit'
import { entry, need, openPatient, save, type Env } from './context'
import { all, bad, dateField, insert, must, now, ok, oneOf, readBody, text, uuid, type Row } from './http'

export const complianceRoutes = new Hono<Env>()

/**
 * Duties under the HIPAA Security Rule that people have to do, and after how many days we remind them.
 * The rule only says "regularly" or "periodically": the intervals are our own choice.
 */
export const DUTIES = {
  security_official: 365, risk_analysis: 365, risk_management: 365, policies: 365, training: 365, contracts: 365,
  log_review: 30, access_review: 90, backup_test: 90, contingency_plan: 365, evaluation: 365,
} as const
const TOPICS = [...Object.keys(DUTIES), 'incident'] as (keyof typeof DUTIES | 'incident')[]

complianceRoutes.get('/compliance', async (c) => {
  need(c, 'audit:read')
  const s = c.get('staff'), f = s.facility_id, v = c.get('vault'), today = now().slice(0, 10)
  const [rows, staff, open, chain] = await Promise.all([
    all(c, 'SELECT x.*, s.name AS by_name FROM ehr_compliance x JOIN ehr_staff s ON s.id = x.recorded_by WHERE x.facility_id = ? ORDER BY x.done_on DESC, x.recorded_at DESC LIMIT 500', f),
    all(c, `SELECT s.name, s.role, s.mfa_on, s.created_at, (SELECT MAX(a.at) FROM ehr_audit a WHERE a.facility_id = s.facility_id AND a.staff_id = s.id AND a.action = 'login') AS last_login
      FROM ehr_staff s WHERE s.facility_id = ? AND s.active = 1 ORDER BY s.name`, f),
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM ehr_break_glass b JOIN ehr_patients p ON p.id = b.patient_id WHERE p.facility_id = ? AND b.reviewed_at IS NULL').bind(f).first<Row>(),
    verifyChain(c.env.DB, f, c.env.KV),
  ])
  const last = new Map((await all(c, 'SELECT topic, MAX(done_on) AS day FROM ehr_compliance WHERE facility_id = ? GROUP BY topic', f)).map((r) => [r.topic, r.day as string]))
  const cutoff = new Date(Date.now() - 90 * 864e5).toISOString()
  await commit(c.env.DB, [], entry(c, 'view', 'compliance'))
  return ok(c, {
    duties: Object.entries(DUTIES).map(([topic, days]) => {
      const day = last.get(topic) ?? null, due = day && new Date(Date.parse(day) + days * 864e5).toISOString().slice(0, 10)
      return { topic, days, last: day, due, state: !due ? 'missing' : due < today ? 'overdue' : 'done' }
    }),
    checks: {
      logIntact: chain.intact, secondCopy: chain.copies !== null, emergenciesToReview: open?.n ?? 0,
      withoutTwoStep: staff.filter((x) => !x.mfa_on).map((x) => x.name),
      unused: staff.filter((x) => (x.last_login ?? x.created_at) < cutoff).map((x) => x.name),
    },
    entries: await Promise.all(rows.map(async (r) => ({ id: r.id, topic: r.topic, doneOn: r.done_on, note: await v.open('compliance:' + r.id, r.note), logSeq: r.log_seq, by: r.by_name, recordedAt: r.recorded_at }))),
  })
})

complianceRoutes.post('/compliance', async (c) => {
  need(c, 'audit:review')
  const b = await readBody(c), s = c.get('staff'), id = uuid(), topic = oneOf(b, 'topic', TOPICS), done_on = dateField(b, 'doneOn', true)!
  const note = await c.get('vault').seal('compliance:' + id, must(b, 'note', 5000))
  // A log review covers everything up to the entry that was newest at that moment.
  const seq = topic === 'log_review' ? (await c.env.DB.prepare('SELECT MAX(seq) AS n FROM ehr_audit WHERE facility_id = ?').bind(s.facility_id).first<Row>())?.n : null
  await commit(c.env.DB, [insert(c, 'ehr_compliance', { id, facility_id: s.facility_id, topic, done_on, note, log_seq: seq, recorded_by: s.id, recorded_at: now() })], entry(c, 'create', 'compliance', { resourceId: id, detail: topic }))
  return ok(c, { id }, 201)
})

/** Everything needed to answer a patient who asks who received their data. Six years, newest first. */
complianceRoutes.get('/patients/:id/disclosures', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:read'), v = c.get('vault')
  const since = new Date(); since.setUTCFullYear(since.getUTCFullYear() - 6)
  const rows = await all(c, 'SELECT x.*, s.name AS by_name FROM ehr_disclosures x JOIN ehr_staff s ON s.id = x.recorded_by WHERE x.patient_id = ? AND x.disclosed_on >= ? ORDER BY x.disclosed_on DESC, x.recorded_at DESC', a.p.id, since.toISOString().slice(0, 10))
  await save(c, a, [], 'view', 'disclosures', a.p.id)
  return ok(c, await Promise.all(rows.map(async (r) => ({ id: r.id, disclosedOn: r.disclosed_on, by: r.by_name, ...JSON.parse(await v.open('disclosure:' + r.id, r.details)) }))))
})

complianceRoutes.post('/patients/:id/disclosures', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:write'), b = await readBody(c), id = uuid()
  const disclosed_on = dateField(b, 'disclosedOn', true)!
  const details = { recipient: must(b, 'recipient', 200), address: text(b, 'address', 300), what: must(b, 'what', 1000), purpose: must(b, 'purpose', 1000) }
  await save(c, a, [insert(c, 'ehr_disclosures', { id, patient_id: a.p.id, disclosed_on, details: await c.get('vault').seal('disclosure:' + id, JSON.stringify(details)), recorded_by: c.get('staff').id, recorded_at: now() })], 'create', 'disclosure', id)
  return ok(c, { id }, 201)
})
