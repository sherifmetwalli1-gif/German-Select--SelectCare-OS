import { readFileSync, writeFileSync } from 'node:fs'
import { decrypt } from './backup'
import { recoverAdmin } from '../ehr/recover'
import { openData, start } from './node'

const [, , command, from, to] = process.argv
if (command === 'restore') {
  // node dist-node/server.js restore <backup.scb> <new file>. Never writes over an existing file.
  writeFileSync(to, decrypt(readFileSync(from), process.env.BACKUP_KEY ?? ''), { flag: 'wx', mode: 0o600 })
  console.log('Written:', to)
} else if (command === 'reset-admin') {
  // node dist-node/server.js reset-admin <email>. The app can keep running.
  const db = openData()
  recoverAdmin(db.d1, from ?? '').then((password) => console.log(`Password for one sign-in: ${password}\nChoose a new one and set up two-step login right after.`))
    .catch((e) => { console.error((e as Error).message); process.exitCode = 1 }).finally(() => db.close())
} else {
  const { stop } = start()
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => { setTimeout(() => process.exit(0), 5_000).unref(); void stop().then(() => process.exit(0)) })
}
