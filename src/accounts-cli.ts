// npm run accounts -- list | remove <username> | restore <username> | password <username> <new password> | webhook <username> <url|none>
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { accounts, adminCall, adminFromEnv } from './worker/admin.ts'

const env = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(env)) process.loadEnvFile(env)
const admin = adminFromEnv()
if (!admin) throw new Error('Put WORKER_URL and ADMIN_TOKEN in .env first (docs/accounts.md)')

const [command, username, extra] = process.argv.slice(2)
if (command === 'list') {
  const all = await accounts(admin)
  if (!all.length) console.log('No accounts yet: sign up on the site.')
  for (const a of all) {
    const items = a.lists.reduce((n, l) => n + l.items.length, 0)
    console.log(`${a.username}  ${a.lists.length} lists, ${items} items, Discord ${a.webhook ? 'set' : 'not set'}`)
  }
} else if (command === 'remove' && username) {
  await adminCall(admin, 'remove', { username })
  console.log(`Removed ${username}: logged out everywhere, and cannot log in or take the name again. See docs/accounts.md to replace the data key too.`)
} else if (command === 'restore' && username) {
  await adminCall(admin, 'restore', { username })
  console.log(`${username} can log in again.`)
} else if (command === 'password' && username && extra) {
  await adminCall(admin, 'password', { username, password: extra })
  console.log(`New password set for ${username}; they are logged out everywhere.`)
} else if (command === 'webhook' && username && extra) {
  await adminCall(admin, 'webhook', { username, webhook: extra === 'none' ? null : extra })
  console.log(`Discord webhook for ${username} ${extra === 'none' ? 'removed' : 'set'}.`)
} else {
  throw new Error('use: list, remove <username>, restore <username>, password <username> <new password>, or webhook <username> <url|none>')
}
