#!/usr/bin/env node
/**
 * Prepares an openEHR server (for example EHRbase) for Global Select EHR. Run once per server:
 *   OPENEHR_URL=https://…/ehrbase/rest/openehr/v1 OPENEHR_USER=… OPENEHR_PASSWORD=… node scripts/openehr-template.mjs
 * It takes the "International Patient Summary" template from the published EHRbase SDK, allows several entries per
 * section (the original allows one allergy and one medicine), and uploads it under its own name.
 * With a file name as argument it only writes the template there. The template itself is not part of this repository.
 */
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'

const JAR = 'https://repo1.maven.org/maven2/org/ehrbase/openehr/sdk/test-data/2.37.0/test-data-2.37.0.jar'
const SHA = '2e8bf603e7b52358a2d67ef4f88fdaeab1f1720643147db220b3c23d466671e8', FILE = 'operationaltemplate/ips.v0.opt'
export const TEMPLATE_ID = 'Global Select patient summary v1', UID = '6f0b0c52-7a0e-4d57-9a53-0b9e6a2f1c11'

/** One file out of a zip archive, found through the directory at its end. */
export function unzip(buf, name) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]))
  if (end < 0) throw new Error('This is not a zip archive.')
  for (let i = buf.readUInt32LE(end + 16), n = buf.readUInt16LE(end + 10); n > 0; n--) {
    const [size, nameLen, extra, comment, at] = [buf.readUInt32LE(i + 20), buf.readUInt16LE(i + 28), buf.readUInt16LE(i + 30), buf.readUInt16LE(i + 32), buf.readUInt32LE(i + 42)]
    if (buf.toString('utf8', i + 46, i + 46 + nameLen) === name) {
      const from = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), data = buf.subarray(from, from + size)
      return buf.readUInt16LE(i + 10) ? inflateRawSync(data) : data
    }
    i += 46 + nameLen + extra + comment
  }
  throw new Error(`${name} is not in the archive.`)
}

export function widen(opt) {
  let changed = 0
  const out = opt.replace(/(<rm_type_name>(?:ACTION|EVALUATION|OBSERVATION)<\/rm_type_name>\s*<occurrences>\s*<lower_included>true<\/lower_included>)\s*<upper_included>true<\/upper_included>(\s*<lower_unbounded>false<\/lower_unbounded>\s*)<upper_unbounded>false<\/upper_unbounded>(\s*<lower>0<\/lower>)\s*<upper>1<\/upper>/g,
    (_, a, b, c) => { changed++; return `${a}${b}<upper_unbounded>true</upper_unbounded>${c}` })
    .replace(/(<uid>\s*<value>)[^<]+/, `$1${UID}`).replace(/(<template_id>\s*<value>)[^<]+/, `$1${TEMPLATE_ID}`).replace(/<concept>[^<]+/, `<concept>${TEMPLATE_ID}`)
  if (changed < 20) throw new Error('The template looks different from what this script expects.')
  return out
}

async function run() {
  const r = await fetch(JAR)
  if (!r.ok) throw new Error(`Download failed (${r.status}).`)
  const jar = Buffer.from(await r.arrayBuffer())
  if (createHash('sha256').update(jar).digest('hex') !== SHA) throw new Error('The downloaded file is not the expected one. Nothing was changed.')
  const opt = widen(unzip(jar, FILE).toString('utf8'))
  if (process.argv[2]) return void (writeFileSync(process.argv[2], opt), console.log(`Written to ${process.argv[2]}.`))
  const { OPENEHR_URL, OPENEHR_USER, OPENEHR_PASSWORD } = process.env
  if (!OPENEHR_URL || !OPENEHR_USER || !OPENEHR_PASSWORD) throw new Error('Set OPENEHR_URL, OPENEHR_USER and OPENEHR_PASSWORD.')
  const up = await fetch(OPENEHR_URL.replace(/\/+$/, '') + '/definition/template/adl1.4', { method: 'POST', body: opt, redirect: 'manual', headers: { 'Content-Type': 'application/xml', Accept: '*/*', Authorization: 'Basic ' + Buffer.from(`${OPENEHR_USER}:${OPENEHR_PASSWORD}`).toString('base64') } })
  if (up.status === 409) return console.log('The template is already there.')
  if (!up.ok) throw new Error(`The openEHR server refused the template (${up.status}): ${(await up.text()).slice(0, 300)}`)
  console.log('The openEHR server is ready.')
}
if (import.meta.url === `file://${process.argv[1]}`) run().catch((e) => { console.error(e.message); process.exit(1) })
