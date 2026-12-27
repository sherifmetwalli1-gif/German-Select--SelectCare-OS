import { Hono, type Context } from 'hono'
import { need, openPatient, save, type Ctx, type Env } from './context'
import { ApiError, all, bad, dateField, insert, must, now, ok, oneOf, readBody, readLimited, text, uuid, type FileStore, type Row } from './http'
import { can } from './rules'
import type { Vault } from './vault'

/**
 * Documents, scans and pictures in the patient record. The content is encrypted before it leaves this process and
 * lies outside the database. An entry can be withdrawn with a reason; nothing is ever deleted or replaced.
 */
export const fileRoutes = new Hono<Env>()

export const MAX_FILE = 25 * 1024 * 1024
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to))
/** Decided by the content, not by the name. Formats that can carry programs, such as Word or HTML, are not accepted. */
const KINDS: Record<string, { ext: string; is: (b: Uint8Array) => boolean }> = {
  'application/pdf': { ext: 'pdf', is: (b) => ascii(b, 0, 5) === '%PDF-' },
  'image/jpeg': { ext: 'jpg', is: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', is: (b) => ascii(b, 1, 4) === 'PNG' && b[0] === 0x89 },
  'image/webp': { ext: 'webp', is: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP' },
  'application/dicom': { ext: 'dcm', is: (b) => ascii(b, 128, 132) === 'DICM' },
}
const CATEGORIES = ['report', 'lab', 'imaging', 'photo', 'consent', 'identity', 'other'] as const

export const store = (c: Context<any>): FileStore => {
  if (!c.env.FILES) throw new ApiError(503, 'files_off', 'File storage is not set up on this server.')
  return c.env.FILES
}
async function openFile(c: Ctx): Promise<{ f: Row; access: Awaited<ReturnType<typeof openPatient>> }> {
  const f = await c.env.DB.prepare('SELECT * FROM ehr_files WHERE id = ?').bind(c.req.param('id')).first<Row>()
  if (!f) throw new ApiError(404, 'not_found', 'Record not found.')
  return { f, access: await openPatient(c, f.patient_id, 'clinical:read') }
}

fileRoutes.get('/patients/:id/files', async (c) => {
  const a = await openPatient(c, c.req.param('id'), 'clinical:read'), v = c.get('vault')
  const rows = await all(c, 'SELECT f.*, s.name AS by_name, x.name AS seen_name, h.shared_at, h.opened_at FROM ehr_files f LEFT JOIN ehr_staff s ON s.id = f.uploaded_by LEFT JOIN ehr_staff x ON x.id = f.seen_by LEFT JOIN portal_shares h ON h.item_id = f.id WHERE f.patient_id = ? AND f.withdrawn_at IS NULL ORDER BY (f.from_account IS NOT NULL AND f.seen_at IS NULL) DESC, COALESCE(f.document_date, substr(f.uploaded_at, 1, 10)) DESC, f.uploaded_at DESC', a.p.id)
  const photo = await c.env.DB.prepare("SELECT status FROM ehr_consents WHERE patient_id = ? AND type = 'photography' ORDER BY recorded_at DESC LIMIT 1").bind(a.p.id).first<Row>()
  await save(c, a, [], 'view', 'files', a.p.id)
  return ok(c, {
    ready: !!c.env.FILES, photoConsent: photo?.status === 'granted',
    files: await Promise.all(rows.map(async (f) => ({
      id: f.id, category: f.category, title: await v.open('file-title:' + f.id, f.title), fileName: await v.open('file-name:' + f.id, f.file_name), mime: f.mime, size: f.size, documentDate: f.document_date, by: f.by_name, uploadedAt: f.uploaded_at,
      fromPatient: !!f.from_account, seenAt: f.seen_at, seenBy: f.seen_name, sharedAt: f.shared_at, openedAt: f.opened_at,
    }))),
  })
})

/**
 * Takes a file from the request and stores its content, encrypted. The body is the file. Its description travels in the
 * header X-File (JSON, URI-encoded), so that it stays out of server logs. The caller writes the entry for the returned row,
 * and calls undo() if that fails: an entry without a file can then never exist.
 */
export async function receive(c: Context<any>, fixed: Row = {}): Promise<{ row: Row; undo: () => Promise<void> }> {
  const files = store(c)
  let b: Row
  try { b = JSON.parse(decodeURIComponent(c.req.header('X-File') ?? '')) } catch { throw bad('The description of the file is missing.') }
  if (!b || typeof b !== 'object') throw bad('The description of the file is missing.')
  b = { ...b, ...fixed }
  const mime = c.req.header('Content-Type') ?? '', kind = KINDS[mime], category = oneOf(b, 'category', CATEGORIES), title = must(b, 'title', 200), document_date = dateField(b, 'documentDate')
  if (!kind) throw new ApiError(415, 'file_type', 'Only PDF, JPEG, PNG, WebP and DICOM files can be stored.')
  const tooLarge = 'The file is too large (maximum 25 MB).'
  if (Number(c.req.header('Content-Length') ?? 0) > MAX_FILE) throw new ApiError(413, 'too_large', tooLarge)
  const content = c.req.raw.body ? await readLimited(c.req.raw.body, MAX_FILE, tooLarge) : new Uint8Array()
  if (!kind.is(content)) throw bad('The file is empty, damaged or of another type than its name says.')
  const id = uuid(), v: Vault = c.get('vault'), file_name = (text(b, 'fileName', 255) ?? 'file').replace(/[\u0000-\u001f\u007f/\\]/g, '_')
  await files.put(id, await v.sealBytes('file:' + id, content))
  return {
    row: { id, category, title: await v.seal('file-title:' + id, title), file_name: await v.seal('file-name:' + id, file_name), mime, size: content.byteLength, document_date, uploaded_at: now() },
    undo: () => files.delete(id).catch(() => {}),
  }
}

fileRoutes.post('/patients/:id/files', async (c) => {
  // The reception scans too. It can add documents, but not open them.
  const a = await openPatient(c, c.req.param('id'), can(c.get('staff').role, 'clinical:write') ? 'clinical:write' : 'patient:write')
  const { row, undo } = await receive(c)
  try { await save(c, a, [insert(c, 'ehr_files', { ...row, patient_id: a.p.id, uploaded_by: c.get('staff').id })], 'create', 'file', row.id, row.category) } catch (e) { await undo(); throw e }
  return ok(c, { id: row.id }, 201)
})

/** The decrypted content of an entry. `log` runs before anything is handed out. */
export async function deliver(c: Context<any>, f: Row, log: (download: boolean) => Promise<unknown>) {
  const v: Vault = c.get('vault'), download = c.req.query('download') === '1'
  if (f.withdrawn_at) throw new ApiError(410, 'withdrawn', 'Already withdrawn.')
  const sealed = await store(c).get(f.id)
  if (!sealed) { console.error('File content is missing', f.id); throw new ApiError(500, 'file_missing', 'The content of this file is missing. Please tell the administrator.') }
  const content = await v.openBytes('file:' + f.id, new Uint8Array(await sealed.arrayBuffer()))
  await log(download)
  const name = await v.open('file-name:' + f.id, f.file_name)
  return c.body(content as unknown as ArrayBuffer, 200, {
    'Content-Type': f.mime, 'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `${download || f.mime === 'application/dicom' ? 'attachment' : 'inline'}; filename="document.${KINDS[f.mime]?.ext ?? 'bin'}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (x) => '%' + x.charCodeAt(0).toString(16))}`,
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'",
  })
}

fileRoutes.get('/files/:id/content', async (c) => {
  const { f, access } = await openFile(c)
  return deliver(c, f, (download) => save(c, access, [], download ? 'export' : 'view', 'file', f.id))
})

/** Somebody clinical has looked at what the patient sent. */
fileRoutes.post('/files/:id/seen', async (c) => {
  const { f, access } = await openFile(c)
  need(c, 'clinical:write')
  if (!f.from_account || f.seen_at) throw new ApiError(409, 'closed', 'This file is already marked as checked.')
  await save(c, access, [c.env.DB.prepare('UPDATE ehr_files SET seen_by = ?, seen_at = ? WHERE id = ? AND seen_at IS NULL').bind(c.get('staff').id, now(), f.id)], 'check', 'file', f.id)
  return ok(c, null)
})

fileRoutes.post('/files/:id/withdraw', async (c) => {
  const { f, access } = await openFile(c)
  if (!can(c.get('staff').role, 'clinical:write')) throw new ApiError(403, 'forbidden', 'Your role does not allow this.')
  const reason = must(await readBody(c), 'reason', 300)
  if (f.withdrawn_at) throw new ApiError(409, 'withdrawn', 'Already withdrawn.')
  await save(c, access, [c.env.DB.prepare('DELETE FROM portal_shares WHERE item_id = ?').bind(f.id), c.env.DB.prepare('UPDATE ehr_files SET withdrawn_at = ?, withdrawn_by = ?, withdrawn_reason = ? WHERE id = ? AND withdrawn_at IS NULL').bind(now(), c.get('staff').id, reason, f.id)], 'withdraw', 'file', f.id, reason)
  return ok(c, null)
})
