import { ApiError, readLimited, type Secrets } from './http'

/** Requests to other record systems. Addresses come only from the server settings, never from a request. */
export function address(value: string | undefined): string | null {
  const v = value?.trim()
  if (!v) return null
  try {
    const u = new URL(v), local = ['localhost', '127.0.0.1'].includes(u.hostname)
    return (u.protocol === 'https:' || (local && u.protocol === 'http:')) && !u.username && !u.password && !u.search && !u.hash ? u.href.replace(/\/+$/, '') : null
  } catch { return null }
}

/** Redirects are not followed, so a key or a record can never be sent on to another address. */
export async function ask(url: string, init: RequestInit, seconds = 20, max = 5 * 1024 * 1024): Promise<{ status: number; body: any; headers: Headers }> {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), seconds * 1000)
  try {
    const r = await fetch(url, { ...init, redirect: 'manual', signal: stop.signal })
    const raw = r.body ? new TextDecoder().decode(await readLimited(r.body, max, 'The answer is too large.')) : ''
    let body = null
    try { body = raw ? JSON.parse(raw) : null } catch { /* an error page, for example */ }
    return { status: r.status, body, headers: r.headers }
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError(502, 'unreachable', stop.signal.aborted ? 'The other system did not answer in time.' : 'The other system cannot be reached.')
  } finally { clearTimeout(timer) }
}

/** An OpenEMR or other FHIR server this practice may read from. */
export function fhirServer(env: Secrets) {
  const url = address(env.FHIR_URL), id = env.FHIR_CLIENT_ID?.trim(), key = env.FHIR_PRIVATE_KEY?.trim()
  return url && id && key ? { url, id, key, host: new URL(url).host, name: env.FHIR_NAME?.trim().slice(0, 60) || 'OpenEMR' } : null
}
export function openEhrServer(env: Secrets) {
  const url = address(env.OPENEHR_URL), user = env.OPENEHR_USER?.trim(), password = env.OPENEHR_PASSWORD
  return url && user && password ? { url, host: new URL(url).host, auth: 'Basic ' + btoa(String.fromCharCode(...new TextEncoder().encode(`${user}:${password}`))) } : null
}
