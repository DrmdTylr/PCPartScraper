// npm run discord -- setup | person <site username> <Discord name or user id> | invite
// Builds the Discord server's channels and webhooks with a bot (docs/discord.md). Only this script uses the bot: the
// scheduled run posts through the webhooks it saves in .env.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { accounts, adminCall, adminFromEnv } from './worker/admin.ts'

const envFile = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(envFile)) process.loadEnvFile(envFile)
const TOKEN = process.env.DISCORD_BOT_TOKEN
if (!TOKEN) throw new Error('Put DISCORD_BOT_TOKEN in .env first (docs/discord.md, step 1)')

const API = 'https://discord.com/api/v10'
const SITE = 'https://drmdtylr.github.io/PCPartScraper/'
const HOOK_NAME = 'Price alerts'

const P = {
  invite: 1n << 0n, manageChannels: 1n << 4n, reactions: 1n << 6n, view: 1n << 10n, send: 1n << 11n, embed: 1n << 14n,
  history: 1n << 16n, manageRoles: 1n << 28n, manageWebhooks: 1n << 29n, publicThreads: 1n << 35n, privateThreads: 1n << 36n,
  threadSend: 1n << 38n,
}
/** What the bot is invited with: enough to make channels, their permissions and webhooks. */
const BOT_PERMS = P.invite | P.manageChannels | P.view | P.send | P.embed | P.history | P.manageRoles | P.manageWebhooks
const TALK = P.send | P.publicThreads | P.privateThreads | P.threadSend

type Kind = 'read-only' | 'chat' | 'private'
type ChannelDef = { name: string; topic: string; env?: string; post?: string }
type Group = { name: string; kind: Kind; channels: ChannelDef[] }

const LAYOUT: Group[] = [
  { name: '📌 Start here', kind: 'read-only', channels: [
    { name: 'welcome', topic: `PC part prices from 19 shops, checked every 6 hours. ${SITE}`, post: [
      '**Welcome!** This server posts price drops from the PC part price tracker.',
      `The site, with every part and its price history: ${SITE}`,
      '',
      '- **#big-deals**: drops of 25% or more, any part type. Follow just this if you only want the best ones.',
      '- **Drops by part**: one channel per part type. Mute the ones you are not shopping for.',
      '- **My alerts**: your own private channel for the parts, watches and builds you track on the site. Ask the owner for one.',
    ].join('\n') },
    { name: 'how-alerts-work', topic: 'What gets posted and when', post: [
      '**How alerts work**',
      '- A drop is posted when an in-stock price at one shop falls **10% or more in 24 hours**.',
      '- The same part at the same shop is not posted again for 72 hours, unless it falls another 5%.',
      '- Drops of **25% or more** go to #big-deals as well as to their part channel.',
      '- Prices are checked about every 6 hours, so a deal may already be gone. Check the shop before you buy.',
      '',
      '**Your own alerts**: make an account on the site, add parts to a list (with a target price if you like), then ask the owner for a private channel. You are told when a tracked part falls more than 5% in a day, goes under your target, or when a build gets cheaper.',
    ].join('\n') },
  ] },
  { name: '🔥 Deals', kind: 'read-only', channels: [
    { name: 'big-deals', topic: 'Drops of 25% or more, any part type', env: 'DISCORD_WEBHOOK_BIG' },
  ] },
  { name: '📉 Drops by part', kind: 'read-only', channels: [
    { name: 'cpu-drops', topic: 'CPUs down 10% or more', env: 'DISCORD_WEBHOOK_CPU' },
    { name: 'gpu-drops', topic: 'Graphics cards down 10% or more', env: 'DISCORD_WEBHOOK_GPU' },
    { name: 'ram-drops', topic: 'Memory down 10% or more', env: 'DISCORD_WEBHOOK_RAM' },
    { name: 'motherboard-drops', topic: 'Motherboards down 10% or more', env: 'DISCORD_WEBHOOK_MOTHERBOARD' },
    { name: 'storage-drops', topic: 'SSDs and hard drives down 10% or more', env: 'DISCORD_WEBHOOK_STORAGE' },
    { name: 'psu-drops', topic: 'Power supplies down 10% or more', env: 'DISCORD_WEBHOOK_PSU' },
    { name: 'cooler-drops', topic: 'CPU coolers down 10% or more', env: 'DISCORD_WEBHOOK_COOLER' },
    { name: 'case-drops', topic: 'Cases down 10% or more', env: 'DISCORD_WEBHOOK_CASE' },
  ] },
  { name: '👤 My alerts', kind: 'private', channels: [] },
  { name: '💬 Chat', kind: 'chat', channels: [
    { name: 'general', topic: 'Anything' },
    { name: 'build-help', topic: 'Is this a good price? What should I pair with it?' },
  ] },
  { name: '🔧 Admin', kind: 'private', channels: [
    { name: 'misc-summary', topic: 'Parts that fall outside the filters, after each run', env: 'DISCORD_WEBHOOK_ADMIN' },
    { name: 'run-status', topic: 'Runs that finished with problems', env: 'DISCORD_WEBHOOK_RUN' },
  ] },
]

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${path}`, {
      method, signal: AbortSignal.timeout(20_000),
      headers: { authorization: `Bot ${TOKEN}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    if (res.status === 429 && attempt < 5) {
      const wait = Number((await res.json().catch(() => ({})) as { retry_after?: number }).retry_after ?? 1)
      await new Promise((r) => setTimeout(r, Math.min(wait, 30) * 1000 + 100))
      continue
    }
    const json = res.status === 204 ? {} : await res.json().catch(() => ({}))
    if (!res.ok) {
      const why = (json as { message?: string }).message ?? ''
      if (res.status === 401) throw new Error('Discord did not accept DISCORD_BOT_TOKEN: copy it again from the Bot page')
      if (res.status === 403) throw new Error(`Discord said the bot is missing a permission (${method} ${path.split('/')[1]}): invite it again with the link from "npm run discord -- setup" after removing it`)
      throw new Error(`Discord answered ${res.status} to ${method} ${path.split('/')[1]}: ${why}`)
    }
    return json as T
  }
}

type Channel = { id: string; name: string; type: number; parent_id: string | null }
type Overwrite = { id: string; type: 0 | 1; allow: string; deny: string }
type Webhook = { id: string; name: string; token?: string }

const ow = (id: string, type: 0 | 1, allow: bigint, deny = 0n): Overwrite => ({ id, type, allow: String(allow), deny: String(deny) })

function overwrites(kind: Kind, guildId: string, botId: string): Overwrite[] {
  const bot = ow(botId, 1, P.view | P.send | P.embed | P.history | P.manageWebhooks)
  if (kind === 'private') return [ow(guildId, 0, 0n, P.view), bot]
  if (kind === 'read-only') return [ow(guildId, 0, P.view | P.history | P.reactions, TALK), bot]
  return [bot]
}

async function findGuild(): Promise<{ id: string; name: string }> {
  const app = await api<{ id: string }>('GET', '/oauth2/applications/@me')
  const invite = `https://discord.com/oauth2/authorize?client_id=${app.id}&scope=bot&permissions=${BOT_PERMS}`
  const guilds = await api<{ id: string; name: string }[]>('GET', '/users/@me/guilds')
  const want = process.env.DISCORD_GUILD_ID
  const g = want ? guilds.find((x) => x.id === want) : guilds.length === 1 ? guilds[0] : undefined
  if (g) return g
  if (!guilds.length) throw new Error(`The bot is not in a server yet. Open this link, pick your server and press Authorise, then run this again:\n${invite}`)
  if (want) throw new Error(`The bot is not in the server DISCORD_GUILD_ID names. Add it with:\n${invite}`)
  throw new Error(`The bot is in ${guilds.length} servers (${guilds.map((x) => `${x.name} = ${x.id}`).join(', ')}): put the one to use in .env as DISCORD_GUILD_ID`)
}

async function ensureChannel(guildId: string, all: Channel[], def: { name: string; type: 0 | 4; parent?: string; topic?: string; overwrites: Overwrite[] }) {
  // A text channel of the same name elsewhere (such as a new server's own #general) is moved in rather than doubled.
  const found = all.find((c) => c.type === def.type && c.name === def.name && (def.type === 4 || c.parent_id === def.parent))
    ?? (def.type === 0 ? all.find((c) => c.type === 0 && c.name === def.name) : undefined)
  const body = { name: def.name, type: def.type, permission_overwrites: def.overwrites, ...(def.parent ? { parent_id: def.parent } : {}), ...(def.topic ? { topic: def.topic } : {}) }
  if (found) {
    await api('PATCH', `/channels/${found.id}`, { permission_overwrites: def.overwrites, ...(def.topic ? { topic: def.topic } : {}), ...(def.parent ? { parent_id: def.parent } : {}) })
    found.parent_id = def.parent ?? null
    return { channel: found, made: false }
  }
  const channel = await api<Channel>('POST', `/guilds/${guildId}/channels`, body)
  all.push(channel)
  return { channel, made: true }
}

async function ensureWebhook(channelId: string): Promise<string> {
  const hooks = await api<Webhook[]>('GET', `/channels/${channelId}/webhooks`)
  const hook = hooks.find((h) => h.name === HOOK_NAME && h.token) ?? await api<Webhook>('POST', `/channels/${channelId}/webhooks`, { name: HOOK_NAME })
  return `https://discord.com/api/webhooks/${hook.id}/${hook.token}`
}

/** Sets KEY=value in .env, in place when the key is there already. */
function setEnv(values: Record<string, string>) {
  const lines = existsSync(envFile) ? readFileSync(envFile, 'utf8').split(/\r?\n/) : []
  for (const [k, v] of Object.entries(values)) {
    const i = lines.findIndex((l) => l.startsWith(`${k}=`))
    if (i >= 0) lines[i] = `${k}=${v}`
    else lines.splice(lines.at(-1) === '' ? lines.length - 1 : lines.length, 0, `${k}=${v}`)
  }
  writeFileSync(envFile, lines.join('\n'))
}

async function context() {
  const guild = await findGuild()
  const me = await api<{ id: string }>('GET', '/users/@me')
  const all = await api<Channel[]>('GET', `/guilds/${guild.id}/channels`)
  return { guild, botId: me.id, all }
}

async function setup() {
  const { guild, botId, all } = await context()
  console.log(`Setting up "${guild.name}"`)
  const env: Record<string, string> = { DISCORD_GUILD_ID: guild.id }
  for (const group of LAYOUT) {
    const perms = overwrites(group.kind, guild.id, botId)
    const { channel: category } = await ensureChannel(guild.id, all, { name: group.name, type: 4, overwrites: perms })
    for (const def of group.channels) {
      const { channel, made } = await ensureChannel(guild.id, all, { name: def.name, type: 0, parent: category.id, topic: def.topic, overwrites: perms })
      if (def.env) env[def.env] = await ensureWebhook(channel.id)
      if (made && def.post) await api('POST', `/channels/${channel.id}/messages`, { content: def.post, allowed_mentions: { parse: [] }, flags: 1 << 2 })
      console.log(`  #${def.name}${made ? ' made' : ' already there, permissions updated'}${def.env ? `, webhook saved as ${def.env}` : ''}`)
    }
  }
  // The misc summary goes to #misc-summary (DISCORD_WEBHOOK_ADMIN) and run problems to #run-status.
  setEnv(env)
  console.log(`\nSaved ${Object.keys(env).length - 1} webhooks in .env. The next scheduled run posts to the new channels.`)
  console.log(`Invite people with: ${await invite(all)}`)
  console.log('Give someone their private alerts channel with: npm run discord -- person <site username> <their Discord name>')
}

async function invite(all?: Channel[]): Promise<string> {
  const channels = all ?? (await context()).all
  const welcome = channels.find((c) => c.name === 'welcome' && c.type === 0)
  if (!welcome) throw new Error('Run "npm run discord -- setup" first')
  const inv = await api<{ code: string }>('POST', `/channels/${welcome.id}/invites`, { max_age: 0, unique: false })
  return `https://discord.gg/${inv.code}`
}

type Member = { user: { id: string; username: string; global_name?: string | null }; nick?: string | null }

async function person(username: string, who: string) {
  const admin = adminFromEnv()
  if (!admin) throw new Error('Put WORKER_URL and ADMIN_TOKEN in .env first (docs/accounts.md)')
  const account = (await accounts(admin)).find((a) => a.username.toLowerCase() === username.toLowerCase())
  if (!account) throw new Error(`No account called ${username} on the site: they sign up there first`)
  const { guild, botId, all } = await context()
  let userId = /^\d{17,20}$/.test(who) ? who : null
  if (!userId) {
    const found = await api<Member[]>('GET', `/guilds/${guild.id}/members/search?query=${encodeURIComponent(who)}&limit=10`)
    const w = who.toLowerCase()
    const exact = found.filter((m) => [m.user.username, m.user.global_name, m.nick].some((n) => n?.toLowerCase() === w))
    if (exact.length !== 1) {
      throw new Error(exact.length
        ? `More than one member is called ${who}: give their user id instead (right-click them, Copy User ID)`
        : `No member called ${who} in "${guild.name}". They join with the invite link first (npm run discord -- invite), or give their user id.`)
    }
    userId = exact[0]!.user.id
  }
  const category = all.find((c) => c.type === 4 && c.name === '👤 My alerts')
  if (!category) throw new Error('Run "npm run discord -- setup" first')
  const name = `alerts-${account.username.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 80)}`
  const perms = [...overwrites('private', guild.id, botId), ow(userId, 1, P.view | P.history | P.reactions, TALK)]
  const { channel, made } = await ensureChannel(guild.id, all, { name, type: 0, parent: category.id, topic: `${account.username}'s tracked parts, watches and builds`, overwrites: perms })
  const hook = await ensureWebhook(channel.id)
  await adminCall(admin, 'webhook', { username: account.username, webhook: hook })
  if (made) {
    await api('POST', `/channels/${channel.id}/messages`, {
      content: `<@${userId}> this is your own alerts channel: only you and the owner can see it. Parts, watches and builds you track on ${SITE} are posted here.`,
      allowed_mentions: { users: [userId] }, flags: 1 << 2,
    })
  }
  console.log(`#${name} ${made ? 'made' : 'updated'} for ${account.username}, and set as their webhook on the site.`)
}

const [command, a, b] = process.argv.slice(2)
if (command === 'setup') await setup()
else if (command === 'invite') console.log(await invite())
else if (command === 'person' && a && b) await person(a, b)
else throw new Error('use: setup, invite, or person <site username> <Discord name or user id>')
