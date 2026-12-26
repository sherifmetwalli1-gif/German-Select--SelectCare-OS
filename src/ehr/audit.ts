import { sha256 } from './security'

export interface AuditEntry {
  facilityId: string
  staffId?: string | null
  staffRole?: string | null
  action: string
  resource: string
  resourceId?: string | null
  patientId?: string | null
  breakGlass?: boolean
  sensitive?: boolean
  ip?: string | null
  requestId?: string | null
  detail?: string | null
}

const GENESIS = '0'.repeat(64)

const canonical = (r: Record<string, unknown>) =>
  JSON.stringify([
    r.facility_id, r.at, r.staff_id, r.staff_role, r.action, r.resource, r.resource_id, r.patient_id,
    r.break_glass, r.sensitive, r.ip, r.request_id, r.detail, r.prev_hash,
  ])

/**
 * Writes the statements and their audit entry in one transaction: a change
 * without an audit entry cannot be stored. Each entry carries the hash of the
 * one before it. When two requests race for the same predecessor the unique
 * index rejects one, its whole batch rolls back, and it is tried again.
 */
export async function commit(db: D1Database, statements: D1PreparedStatement[], e: AuditEntry): Promise<D1Result[]> {
  for (let attempt = 0; ; attempt++) {
    const last = await db
      .prepare('SELECT hash FROM ehr_audit WHERE facility_id = ? ORDER BY seq DESC LIMIT 1')
      .bind(e.facilityId)
      .first<{ hash: string }>()
    const row = {
      facility_id: e.facilityId,
      at: new Date().toISOString(),
      staff_id: e.staffId ?? null,
      staff_role: e.staffRole ?? null,
      action: e.action,
      resource: e.resource,
      resource_id: e.resourceId ?? null,
      patient_id: e.patientId ?? null,
      break_glass: e.breakGlass ? 1 : 0,
      sensitive: e.sensitive ? 1 : 0,
      ip: e.ip ?? null,
      request_id: e.requestId ?? null,
      detail: e.detail ?? null,
      prev_hash: last?.hash ?? GENESIS,
    }
    const values = [...Object.values(row), await sha256(canonical(row))]
    const insert = db
      .prepare(`INSERT INTO ehr_audit (${Object.keys(row).join(', ')}, hash) VALUES (${values.map(() => '?').join(', ')})`)
      .bind(...values)
    try {
      return (await db.batch([...statements, insert])).slice(0, -1)
    } catch (err) {
      const lostRace = String(err).includes('ehr_audit.prev_hash')
      if (!lostRace || attempt >= 15) throw err
      await new Promise((r) => setTimeout(r, Math.random() * 20 * (attempt + 1)))
    }
  }
}

const WINDOW = 10 * 60_000
const lastAnchored = new Map<string, number>()

/**
 * Copies the newest fingerprint to a second store, at most once every ten minutes. A copy is never
 * overwritten: whoever rewrites the log in the database would also have to rewrite the other store.
 */
export async function anchor(db: D1Database, kv: KVNamespace, facilityId: string) {
  const window = Math.floor(Date.now() / WINDOW)
  if (lastAnchored.get(facilityId) === window) return
  const key = `audit:${facilityId}:${new Date(window * WINDOW).toISOString()}`
  if (!(await kv.get(key))) {
    const head = await db.prepare('SELECT seq, hash FROM ehr_audit WHERE facility_id = ? ORDER BY seq DESC LIMIT 1').bind(facilityId).first<{ seq: number; hash: string }>()
    if (!head) return
    await kv.put(key, JSON.stringify(head), { metadata: head })
  }
  lastAnchored.set(facilityId, window)
}

async function anchors(kv: KVNamespace, facilityId: string) {
  const found = new Map<number, string>()
  let cursor: string | undefined
  do {
    const page: any = await kv.list<{ seq: number; hash: string }>({ prefix: `audit:${facilityId}:`, cursor })
    for (const k of page.keys) if (k.metadata) found.set(k.metadata.seq, k.metadata.hash)
    cursor = page.list_complete ? undefined : page.cursor
  } while (cursor)
  return found
}

/**
 * Recomputes the chain and compares it with the copies in the second store. The chain alone finds edits
 * and gaps; the copies also find a log that was rewritten from scratch or cut off at the end.
 */
export async function verifyChain(db: D1Database, facilityId: string, kv?: KVNamespace) {
  const copies = kv ? await anchors(kv, facilityId) : null
  const missing = new Set(copies?.keys() ?? [])
  let prev = GENESIS, count = 0, seq = 0
  const result = (brokenAt: number | null) => ({ intact: brokenAt === null, entries: count, head: prev, brokenAt, copies: copies?.size ?? null })
  for (;;) {
    const { results } = await db
      .prepare('SELECT * FROM ehr_audit WHERE facility_id = ? AND seq > ? ORDER BY seq LIMIT 1000')
      .bind(facilityId, seq)
      .all<Record<string, unknown>>()
    if (!results.length) return result(missing.size ? Math.min(...missing) : null)
    for (const r of results) {
      seq = Number(r.seq)
      const copy = copies?.get(seq)
      if (r.prev_hash !== prev || r.hash !== (await sha256(canonical(r))) || (copy && copy !== r.hash)) return result(seq)
      missing.delete(seq)
      prev = String(r.hash)
      count++
    }
  }
}
