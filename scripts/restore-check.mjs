// Loads a decrypted backup into an empty database in memory and checks that it is complete and unchanged.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync(':memory:'), fail = (m) => { console.error('FAILED: ' + m); process.exit(1) }
db.exec('PRAGMA foreign_keys = OFF'); db.exec(readFileSync(process.argv[2], 'utf8'))
if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') fail('the database is damaged.')
if (db.prepare('PRAGMA foreign_key_check').all().length) fail('some rows point to rows that are missing.')
const need = ['ehr_patients', 'ehr_notes', 'ehr_prescriptions', 'ehr_audit', 'bookings']
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)
for (const t of need) if (!tables.includes(t)) fail(`table ${t} is missing.`)
// Same calculation as src/ehr/audit.ts.
const prev = {}
for (const r of db.prepare('SELECT * FROM ehr_audit ORDER BY seq').all()) {
  const text = JSON.stringify([r.facility_id, r.at, r.staff_id, r.staff_role, r.action, r.resource, r.resource_id, r.patient_id, r.break_glass, r.sensitive, r.ip, r.request_id, r.detail, r.prev_hash])
  if (r.prev_hash !== (prev[r.facility_id] ?? '0'.repeat(64)) || r.hash !== createHash('sha256').update(text).digest('hex')) fail(`the access log was changed at entry ${r.seq}.`)
  prev[r.facility_id] = r.hash
}
console.log('OK: restored and unchanged. ' + tables.filter((t) => /^(ehr_|book|patient_|wait)/.test(t)).map((t) => `${t} ${db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n}`).join(', '))
