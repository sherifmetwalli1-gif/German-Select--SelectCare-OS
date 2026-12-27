import { DatabaseSync, type StatementSync } from 'node:sqlite'
import { copyFileSync, existsSync, readFileSync, readdirSync } from 'node:fs'

/**
 * The part of Cloudflare's D1 interface that this app uses, on a SQLite file of our own.
 * tests/server.test.ts runs the same work on both and compares.
 */
type Value = string | number | bigint | null | Uint8Array
const LITERAL_OR_PARAMETER = /'(?:[^']|'')*'|"(?:[^"]|"")*"|\?(\d*)/g

/** node:sqlite does not bind numbered parameters (?1) by position, so they become plain ones in the right order. */
export function plainParameters(sql: string): { sql: string; order: number[] } {
  const order: number[] = []
  let highest = 0
  return { sql: sql.replace(LITERAL_OR_PARAMETER, (all, n) => {
    if (all[0] !== '?') return all
    const at = n ? Number(n) : highest + 1
    highest = Math.max(highest, at); order.push(at - 1)
    return '?'
  }), order }
}

class Statement {
  constructor(private db: DatabaseSync, private sql: string, private values: Value[] = []) {}
  bind(...values: unknown[]) {
    for (const v of values) if (v === undefined) throw new TypeError('D1_TYPE_ERROR: undefined is not allowed.')
    return new Statement(this.db, this.sql, values.map((v) => (typeof v === 'boolean' ? Number(v) : v) as Value))
  }
  private go<T>(f: (s: StatementSync, values: Value[]) => T): T {
    const { sql, order } = plainParameters(this.sql), needed = order.length ? Math.max(...order) + 1 : 0
    if (needed !== this.values.length) throw new Error(`D1_ERROR: Wrong number of parameter bindings: ${needed} needed, ${this.values.length} given.`)
    return f(this.db.prepare(sql), order.map((i) => this.values[i]))
  }
  /** Synchronous, so nothing else can come between the statements of a batch. */
  now() {
    return this.go((s, values) => {
      if (s.columns().length) {
        const results = s.all(...values).map((r) => ({ ...r })), { n } = this.db.prepare('SELECT changes() AS n').get() as { n: number }
        return { success: true, results, meta: { changes: /^\s*(SELECT|WITH)\b/i.test(this.sql) ? 0 : n, last_row_id: 0, duration: 0 } }
      }
      const r = s.run(...values)
      return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid), duration: 0 } }
    })
  }
  async all() { return this.now() }
  async run() { return this.now() }
  async first(column?: string) {
    const row = this.now().results[0] as Record<string, unknown> | undefined
    return row ? (column ? row[column] : row) : null
  }
}

export interface Database { d1: D1Database; sqlite: DatabaseSync; close(): void }

export function openDatabase(file: string): Database {
  const sqlite = new DatabaseSync(file)
  // As in D1: foreign keys count. FULL: a confirmed change survives a power cut.
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 10000')
  const d1 = {
    prepare: (sql: string) => new Statement(sqlite, sql),
    batch: async (statements: Statement[]) => {
      sqlite.exec('BEGIN IMMEDIATE')
      try { const out = statements.map((s) => s.now()); sqlite.exec('COMMIT'); return out } catch (e) { if (sqlite.isTransaction) sqlite.exec('ROLLBACK'); throw e }
    },
  }
  return { d1: d1 as unknown as D1Database, sqlite, close: () => sqlite.close() }
}

/** Applies new files of `folder` in order, each completely or not at all. Uses the same list as wrangler. */
export function migrate({ sqlite }: Database, folder: string, file: string): string[] {
  sqlite.exec('CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)')
  const has = (name: string) => !!sqlite.prepare('SELECT 1 FROM d1_migrations WHERE name = ?').get(name)
  const open = readdirSync(folder).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort().filter((f) => !has(f))
  if (open.length && file !== ':memory:' && sqlite.prepare('SELECT 1 FROM d1_migrations').get()) {
    // A copy from before the change, next to the database. Only the newest is kept.
    sqlite.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    if (existsSync(file)) copyFileSync(file, file + '.before-update')
  }
  const done: string[] = []
  for (const name of open) {
    sqlite.exec('BEGIN IMMEDIATE')
    try {
      // Another process may have been faster.
      if (!has(name)) { sqlite.exec(readFileSync(`${folder}/${name}`, 'utf8')); sqlite.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run(name); done.push(name) }
      sqlite.exec('COMMIT')
    } catch (e) { if (sqlite.isTransaction) sqlite.exec('ROLLBACK'); throw new Error(`Database update ${name} failed: ${(e as Error).message}`) }
  }
  return done
}
