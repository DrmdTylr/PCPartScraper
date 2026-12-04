// npm run accounts -- invite <email> | remove <email> | link <email> | webhook <email> <url|none> | list
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { accounts, adminCall, adminFromEnv } from './worker/admin.ts'

const env = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(env)) process.loadEnvFile(env)
const admin = adminFromEnv()
if (!admin) throw new Error('Put WORKER_URL and ADMIN_TOKEN in .env first (docs/accounts.md)')

const [command, email, extra] = process.argv.slice(2)
if (command === 'list') {
  for (const a of await accounts(admin)) {
    const items = a.lists.reduce((n, l) => n + l.items.length, 0)
    console.log(`${a.email}  ${a.lists.length} lists, ${items} items, Discord ${a.webhook ? 'set' : 'not set'}`)
  }
} else if (command === 'invite' && email) {
  await adminCall(admin, 'invite', { email })
  console.log(`Invited ${email}. They log in from the site with this address.`)
} else if (command === 'remove' && email) {
  await adminCall(admin, 'remove', { email })
  console.log(`Removed ${email}: logged out everywhere at their next visit. See docs/accounts.md to replace the data key too.`)
} else if (command === 'link' && email) {
  const { link } = await adminCall<{ link: string }>(admin, 'link', { email })
  console.log(`Login link for ${email} (works once, within 15 minutes):\n${link}`)
} else if (command === 'webhook' && email && extra) {
  await adminCall(admin, 'webhook', { email, webhook: extra === 'none' ? null : extra })
  console.log(`Discord webhook for ${email} ${extra === 'none' ? 'removed' : 'set'}.`)
} else {
  throw new Error('use: invite <email>, remove <email>, link <email>, webhook <email> <url|none>, or list')
}
