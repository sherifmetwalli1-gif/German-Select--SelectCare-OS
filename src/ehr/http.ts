import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { isDate } from './rules'

export type Row = Record<string, any>

export interface FileStore {
  put(key: string, value: Uint8Array): Promise<unknown>
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>
  delete(key: string): Promise<void>
}

export interface Secrets {
  DB: D1Database
  JWT_SECRET: string
  /** Encrypts ID numbers, notes and contact details. At least 32 characters. Losing it loses that data. */
  DATA_KEY: string
  EHR_BOOTSTRAP_TOKEN?: string
  /** Second place for the access-log fingerprint. */
  KV?: KVNamespace
  /** Encrypted patient files: a folder on an own server, R2 on Cloudflare. Without it, files are switched off. */
  FILES?: FileStore
  /** Facts about an own server (src/server/node.ts), for the status page. */
  SERVER?: () => { backups: boolean; lastBackup: string | null; freeGb: number | null; startedAt: string }
  /** Relay (coturn) for video calls, e.g. "turn:turn.example.de:3478,turns:turn.example.de:5349". */
  TURN_URLS?: string
  TURN_SECRET?: string
  /** Emails to patients (src/platform/mail.ts). All four, or no emails. */
  MAIL_URL?: string
  MAIL_KEY?: string
  MAIL_FROM?: string
  /** Address of this site for links in emails. Never taken from a request. */
  SITE_URL?: string
  /** Optional openEHR server that receives chart summaries, and a FHIR server to read from. See docs/EXCHANGE.md. */
  OPENEHR_URL?: string
  OPENEHR_USER?: string
  OPENEHR_PASSWORD?: string
  FHIR_URL?: string
  FHIR_CLIENT_ID?: string
  /** The private key as one line of JSON (JWK), made by scripts/fhir-key.mjs. */
  FHIR_PRIVATE_KEY?: string
  FHIR_NAME?: string
  /** Protects /api/jobs/mail. */
  JOB_SECRET?: string
  /** Optional writing services for notes, OpenAI-compatible: full https address, key and model. See docs/CLINICAL_SETUP.md. */
  SCRIBE_SPEECH_URL?: string
  SCRIBE_SPEECH_KEY?: string
  SCRIBE_SPEECH_MODEL?: string
  SCRIBE_TEXT_URL?: string
  SCRIBE_TEXT_KEY?: string
  SCRIBE_TEXT_MODEL?: string
  SCRIBE_TIMEOUT_SECONDS?: string
  /** "on" shows the example screens with made-up data. Never on a site that patients use. */
  DEMO?: string
}

export class ApiError extends Error {
  constructor(public status: ContentfulStatusCode, public code: string, message: string, public extra: Row = {}) { super(message) }
}
export const bad = (message: string) => new ApiError(400, 'invalid_input', message)

export function onError(err: Error, c: Context<any>) {
  if (err instanceof ApiError) return c.json({ success: false, error: err.code, message: err.message, ...err.extra }, err.status)
  // No patient data in logs: message only.
  console.error('Request error', c.get('requestId'), err.message)
  return c.json({ success: false, error: 'internal', message: 'Something went wrong. Nothing was saved.' }, 500)
}

/** Closed until configured: no fallback secret, no demo data. */
export function requireSetup(env: Partial<Secrets> | undefined) {
  const { DB, JWT_SECRET, DATA_KEY } = env ?? {}
  if (!DB || !JWT_SECRET || JWT_SECRET.length < 32 || !DATA_KEY || DATA_KEY.length < 32 || DATA_KEY === JWT_SECRET) {
    throw new ApiError(503, 'not_configured', 'This service is not set up yet.')
  }
}
export function requireJson(c: Context<any>) {
  // A recording. Like JSON, other sites cannot send audio types without permission.
  if (/\/ehr\/patients\/[^/]+\/scribe\/speech$/.test(c.req.path) && c.req.header('Content-Type')?.startsWith('audio/')) return
  if (/\/(ehr\/patients|account\/records)\/[^/]+\/files$/.test(c.req.path) && /^(application\/(pdf|dicom)|image\/(jpeg|png|webp))$/.test(c.req.header('Content-Type') ?? '')) return
  // Other sites cannot send JSON here without permission, so this also stops forged form posts.
  if (c.req.method !== 'GET' && !c.req.header('Content-Type')?.startsWith('application/json')) throw new ApiError(415, 'json_required', 'Send JSON.')
}

export async function readLimited(stream: ReadableStream<Uint8Array>, max: number, message: string): Promise<Uint8Array> {
  const reader = stream.getReader(), parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) { await reader.cancel().catch(() => {}); throw new ApiError(413, 'too_large', message) }
    parts.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const x of parts) { out.set(x, at); at += x.byteLength }
  return out
}

export async function readBody(c: Context<any>): Promise<Row> {
  const b = await c.req.json().catch(() => null)
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('A JSON object is required.')
  return b
}
export function text(b: Row, key: string, max = 200): string | null {
  const v = b[key]
  if (v === undefined || v === null || v === '') return null
  if (typeof v !== 'string') throw bad(`${key} must be text.`)
  const t = v.trim()
  if (t.length > max) throw bad(`${key} is too long (maximum ${max} characters).`)
  return t || null
}
export function must(b: Row, key: string, max = 200): string {
  const v = text(b, key, max)
  if (!v) throw bad(`${key} is required.`)
  return v
}
export function oneOf<T extends string>(b: Row, key: string, options: readonly T[], fallback?: T): T {
  const v = b[key] ?? fallback
  if (!options.includes(v)) throw bad(`${key} must be one of: ${options.join(', ')}.`)
  return v
}
export function dateField(b: Row, key: string, required = false): string | null {
  const v = required ? must(b, key, 10) : text(b, key, 10)
  if (v && !isDate(v)) throw bad(`${key} must be a real date (YYYY-MM-DD).`)
  if (v && v > new Date().toISOString().slice(0, 10)) throw bad(`${key} is in the future.`)
  return v
}
export function password(b: Row, key: string): string {
  const v = b[key]
  if (typeof v !== 'string' || v.length < 12 || v.length > 200) throw bad(`${key} must have at least 12 characters.`)
  return v
}
export function emailField(b: Row, key = 'email') {
  const e = must(b, key).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw bad('email is not valid.')
  return e
}

export const now = () => new Date().toISOString()
export const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
export const uuid = () => crypto.randomUUID()
export const ok = (c: Context<any>, data: unknown, status: ContentfulStatusCode = 200) => c.json({ success: true, data }, status)

export function insert(c: { env: { DB: D1Database } }, table: string, row: Row): D1PreparedStatement {
  const keys = Object.keys(row)
  return c.env.DB.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`)
    .bind(...keys.map((k) => row[k] ?? null))
}
export const all = async (c: { env: { DB: D1Database } }, sql: string, ...args: unknown[]) => (await c.env.DB.prepare(sql).bind(...args).all<Row>()).results
