// What still has to be done before patients may use the app.  npm run preflight -- https://<address>   (or --cloudflare)
// Reads files only; it changes nothing and prints no secrets. Ends with an error while something is missing.
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), missing = [], done = []
const check = (ok, text, todo) => (ok ? done.push(text) : missing.push(`${text}: ${todo}`))

const site = process.argv.find((x) => /^https?:\/\//.test(x))
if (process.argv.includes('--cloudflare')) {
  const config = read('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, '')
  check(/"binding"\s*:\s*"DB"/.test(config) && !/<ID>/.test(config), 'Database', 'create it and enter its ID in wrangler.jsonc (docs/CLINICAL_SETUP.md, 1)')

  let secrets = null
  try {
    secrets = execFileSync('npx', ['wrangler', 'pages', 'secret', 'list', '--project-name', 'selectcareos-app'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 })
  } catch { /* not signed in */ }
  for (const name of ['JWT_SECRET', 'DATA_KEY']) check(secrets?.includes(name), `Secret ${name}`, secrets === null ? 'could not be checked, sign in with "npx wrangler login" first' : 'set it (docs/CLINICAL_SETUP.md, 2)')
  if (secrets?.includes('EHR_BOOTSTRAP_TOKEN')) missing.push('Secret EHR_BOOTSTRAP_TOKEN: remove it once the first administrator exists')
} else if (site) {
  // 401 means that the database and the secrets are in place and nobody is signed in. Without them it is 503.
  const status = async (path) => (await fetch(new URL(path, site), { redirect: 'manual', signal: AbortSignal.timeout(20000) }).catch(() => null))?.status ?? 'no answer'
  const [health, record, sample] = await Promise.all([status('/api/health'), status('/api/ehr/auth/me'), status('/patient-dashboard')])
  check(health === 200, 'The app answers', `got ${health} (docs/HOSTINGER.md)`)
  check(record === 401, 'Database and secrets', `got ${record} (docs/HOSTINGER.md, 3)`)
  check(sample === 302, 'Example screens with invented data are off', `got ${sample}, remove DEMO on the server`)
} else missing.push('Server: run "npm run preflight -- https://<address of the app>", or with --cloudflare')

const legal = [...read('src/data/legal.ts').matchAll(/^\s*(\w+):\s*null\b/gm)].map((m) => m[1]).filter((k) => !['editor', 'disputes', 'insurance'].includes(k)) // these three are not needed by every company
check(!legal.length, 'Impressum and privacy notice', `fill in ${legal.join(', ')} in src/data/legal.ts`)

// People have to confirm these. Enter name and date in docs/RELEASE.md.
const release = read('docs/RELEASE.md')
for (const [, item, who] of release.matchAll(/^\| (.+?) \| (.*?) \|$/gm)) if (!/^(Check|-+)/.test(item)) check(/\d{4}-\d{2}-\d{2}/.test(who), item, 'name and date missing in docs/RELEASE.md')

console.log(done.map((x) => '  ok       ' + x).concat(missing.map((x) => '  missing  ' + x)).join('\n'))
console.log(missing.length ? `\nNot ready: ${missing.length} open.` : '\nReady.')
process.exit(missing.length ? 1 : 0)
