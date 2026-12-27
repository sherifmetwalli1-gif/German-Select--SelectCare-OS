import { readFileSync, writeFileSync } from 'node:fs'
import { decrypt } from './backup'
import { start } from './node'

const [, , command, from, to] = process.argv
if (command === 'restore') {
  // node dist-node/server.js restore <backup.scb> <new file>. Never writes over an existing file.
  writeFileSync(to, decrypt(readFileSync(from), process.env.BACKUP_KEY ?? ''), { flag: 'wx', mode: 0o600 })
  console.log('Written:', to)
} else {
  const { stop } = start()
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => { setTimeout(() => process.exit(0), 5_000).unref(); void stop().then(() => process.exit(0)) })
}
