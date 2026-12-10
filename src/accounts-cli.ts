// npm run accounts -- list | remove <username> | restore <username> | password <username> <new password> | webhook <username> <url|none>
//   | picture <euro budget> <file.jpg>  (the featured build for that budget, T-317)
import { existsSync, readFileSync } from 'node:fs'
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
} else if (command === 'picture' && /^\d+$/.test(username ?? '') && extra) {
  const res = await fetch(`${admin.url}/admin/templates/${Number(username) * 100}/image`, {
    method: 'PUT', body: readFileSync(extra), signal: AbortSignal.timeout(30_000),
    headers: { authorization: `Bearer ${admin.token}`, 'content-type': 'image/jpeg' },
  })
  if (!res.ok) throw new Error(`the accounts API answered ${res.status}: ${((await res.json().catch(() => ({}))) as { error?: string }).error ?? ''}`)
  console.log(`Picture set for the €${username} featured build.`)
} else {
  throw new Error('use: list, remove <username>, restore <username>, password <username> <new password>, webhook <username> <url|none>, or picture <euro budget> <file.jpg>')
}
