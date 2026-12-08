// npm run discord -- setup | person <site username> <Discord name or user id> | invite | avatar
// Builds the Discord server's channels and webhooks with a bot (docs/discord.md). The scheduled run posts through the
// webhooks this saves in .env; the Worker uses the bot to answer #get-alerts (T-159).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  BOT_PERMS, discordApi, ensureChannel, ensureWebhook, findMember, overwrites, personChannel,
  HOOK_NAME, isAlertsHook, type Channel, type Kind, type Message, type Webhook,
} from './discord/rest.ts'
import { AVATAR } from './discord/avatar.ts'
import { accounts, adminCall, adminFromEnv } from './worker/admin.ts'

const envFile = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(envFile)) process.loadEnvFile(envFile)
const TOKEN = process.env.DISCORD_BOT_TOKEN
if (!TOKEN) throw new Error('Put DISCORD_BOT_TOKEN in .env first (docs/discord.md, step 1)')
const api = discordApi(TOKEN)

const SITE = 'https://drmdtylr.github.io/PCPartScraper/'

/** post: the bot's message at the top of the channel; {#name} becomes a link to that channel. */
type ChannelDef = { name: string; topic: string; env?: string; post?: string; kind?: Kind }
type Group = { name: string; kind: Kind; channels: ChannelDef[] }

const LAYOUT: Group[] = [
  { name: '📌 Start here', kind: 'read-only', channels: [
    { name: 'welcome', topic: `PartCatcher: PC part prices from 19 shops, checked every 6 hours. ${SITE}`, post: [
      '**Welcome!** This server posts deals from PartCatcher, the PC part price tracker: a shop selling a part for less than every other shop.',
      `The site, with every part and its price history: ${SITE}`,
      '',
      '- {#big-deals}: deals 15% or more under the next cheapest shop, any part type. Follow just this if you only want the best ones.',
      '- **Drops by part**: one channel per part type. Mute the ones you are not shopping for, or hide them on the site in Settings, Notifications (once you have your own alerts channel).',
      '- **My alerts**: your own private channel for the parts, watches and builds you track on the site.',
      '',
      '**Get your own alerts channel**',
      `1. Make an account on the site (${SITE}, menu, Log in, Sign up) and track some parts, with a target price if you like.`,
      '2. In {#get-alerts}, send this with your site username:',
      '```new user alert for <site username>```',
      '   For example: `new user alert for sam`',
      '3. Within a minute the bot answers and you get **#alerts-<site username>**, which only you (and the owner) can see. Your alerts are posted there after the next price check.',
    ].join('\n') },
    { name: 'how-alerts-work', topic: 'What gets posted and when', post: [
      '**How alerts work**',
      '- A deal is posted when a part\'s cheapest in-stock price at any shop has **just dropped** (within the last day, lower than any shop\'s price over the 7 days before) and is **5% or more under the cheapest price at any other shop**. A shop that has sat under the others for days is not posted.',
      '- 🔥 marks a deal that is also the lowest price any shop has had for that part in 30 days.',
      '- The same price at the same shop is posted once; again if that shop goes lower, or after 72 hours at a new price.',
      '- Deals **15% or more** under the next shop go to {#big-deals} as well as to their part channel.',
      '- Prices are checked about every 6 hours, so a deal may already be gone. Check the shop before you buy.',
      '',
      '**Your own alerts** (get a channel in {#get-alerts}, see {#welcome}): you are told when a tracked part is 5% or more under the next cheapest shop (the same rule), goes under your target, or when the total of a build falls more than 5% or goes under its target. Change either 5%, or turn part or build alerts off, on the site in Settings, Notifications.',
    ].join('\n') },
    { name: 'get-alerts', kind: 'chat', topic: 'Send: new user alert for <site username>', post: [
      'Send `new user alert for <site username>` here to get your own alerts channel, for example `new user alert for sam`.',
      'The bot answers within a minute: ✅ with a link to your channel, or ❌ with what to fix.',
    ].join('\n') },
  ] },
  { name: '🔥 Deals', kind: 'read-only', channels: [
    { name: 'big-deals', topic: 'Deals 15% or more under the next cheapest shop, any part type', env: 'DISCORD_WEBHOOK_BIG' },
  ] },
  { name: '📉 Drops by part', kind: 'read-only', channels: [
    { name: 'cpu-drops', topic: 'CPUs 5% or more under the next cheapest shop', env: 'DISCORD_WEBHOOK_CPU' },
    { name: 'gpu-drops', topic: 'Graphics cards 5% or more under the next cheapest shop', env: 'DISCORD_WEBHOOK_GPU' },
    { name: 'ram-drops', topic: 'Memory 5% or more under the next cheapest shop', env: 'DISCORD_WEBHOOK_RAM' },
    { name: 'motherboard-drops', topic: 'Motherboards 5% or more under the next cheapest shop', env: 'DISCORD_WEBHOOK_MOTHERBOARD' },
    { name: 'storage-drops', topic: 'SSDs and hard drives 5% or more under the next cheapest shop', env: 'DISCORD_WEBHOOK_STORAGE' },
    { name: 'psu-drops', topic: 'Power supplies 5% or more under the next cheapest shop', env: 'DISCORD_WEBHOOK_PSU' },
    { name: 'cooler-drops', topic: 'CPU coolers 5% or more under the next cheapest shop', env: 'DISCORD_WEBHOOK_COOLER' },
    { name: 'case-drops', topic: 'Cases 5% or more under the next cheapest shop', env: 'DISCORD_WEBHOOK_CASE' },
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

/** Posts the channel's message, or edits the bot's earlier one when the text has changed. */
async function setPost(channelId: string, botId: string, content: string): Promise<'posted' | 'updated' | 'same'> {
  const recent = await api<Message[]>('GET', `/channels/${channelId}/messages?limit=50`)
  const mine = recent.filter((m) => m.author.id === botId).at(-1)
  const body = { content, allowed_mentions: { parse: [] }, flags: 1 << 2 }
  if (!mine) return (await api('POST', `/channels/${channelId}/messages`, body), 'posted')
  if (mine.content === content) return 'same'
  await api('PATCH', `/channels/${channelId}/messages/${mine.id}`, body)
  return 'updated'
}

async function setup() {
  const { guild, botId, all } = await context()
  console.log(`Setting up "${guild.name}"`)
  const env: Record<string, string> = { DISCORD_GUILD_ID: guild.id }
  const posts: { id: string; name: string; text: string }[] = []
  for (const group of LAYOUT) {
    const { channel: category } = await ensureChannel(api, guild.id, all, { name: group.name, type: 4, overwrites: overwrites(group.kind, guild.id, botId) })
    for (const def of group.channels) {
      const perms = overwrites(def.kind ?? group.kind, guild.id, botId)
      // Members' own hides on the shared channels (set in the site's settings, T-198) survive a new setup.
      const { channel, made } = await ensureChannel(api, guild.id, all, { name: def.name, type: 0, parent: category.id, topic: def.topic, overwrites: perms, keepMembers: true, botId })
      if (def.env) env[def.env] = await ensureWebhook(api, channel.id)
      if (def.post) posts.push({ id: channel.id, name: def.name, text: def.post })
      console.log(`  #${def.name}${made ? ' made' : ' already there, permissions updated'}${def.env ? `, webhook saved as ${def.env}` : ''}`)
    }
  }
  // Posted once every channel exists, so {#name} can link to any of them.
  for (const p of posts) {
    const text = p.text.replace(/\{#([\w-]+)\}/g, (_, name: string) => {
      const c = all.find((x) => x.type === 0 && x.name === name)
      return c ? `<#${c.id}>` : `#${name}`
    })
    const did = await setPost(p.id, botId, text)
    if (did !== 'same') console.log(`  #${p.name}: message ${did}`)
  }
  setEnv(env)
  console.log(`\nSaved ${Object.keys(env).length - 1} webhooks in .env. The next scheduled run posts to the new channels.`)
  console.log(`Invite people with: ${await invite(all)}`)
}

async function invite(all?: Channel[]): Promise<string> {
  const channels = all ?? (await context()).all
  const welcome = channels.find((c) => c.name === 'welcome' && c.type === 0)
  if (!welcome) throw new Error('Run "npm run discord -- setup" first')
  const inv = await api<{ code: string }>('POST', `/channels/${welcome.id}/invites`, { max_age: 0, unique: false })
  return `https://discord.gg/${inv.code}`
}

/** The owner's way to give someone a channel; it may also move an account's channel to another member. */
async function person(username: string, who: string) {
  const admin = adminFromEnv()
  if (!admin) throw new Error('Put WORKER_URL and ADMIN_TOKEN in .env first (docs/accounts.md)')
  const account = (await accounts(admin)).find((a) => a.username.toLowerCase() === username.toLowerCase())
  if (!account) throw new Error(`No account called ${username} on the site: they sign up there first`)
  const { guild, botId, all } = await context()
  const member = await findMember(api, guild.id, who)
  if ('error' in member) throw new Error(`${member.error}: they join with the invite link first (npm run discord -- invite), or give their user id (right-click them, Copy User ID)`)
  const { channel, made, hook } = await personChannel(api, { guildId: guild.id, botId, all, username: account.username, userId: member.id, site: SITE })
  await adminCall(admin, 'webhook', { username: account.username, webhook: hook, discordUser: member.id })
  console.log(`#${channel.name} ${made ? 'made' : 'updated'} for ${account.username}, and set as their webhook on the site.`)
}

/** The logo (src/discord/avatar.png) as the bot's picture and every alerts webhook's; new webhooks are made with it. */
async function avatar() {
  const picture = AVATAR
  await api('PATCH', '/users/@me', { avatar: picture })
  console.log('Bot picture set.')
  const guild = await findGuild()
  const hooks = (await api<Webhook[]>('GET', `/guilds/${guild.id}/webhooks`)).filter(isAlertsHook)
  for (const h of hooks) await api('PATCH', `/webhooks/${h.id}`, { name: HOOK_NAME, avatar: picture })
  console.log(`Picture set on ${hooks.length} webhooks. The server's own icon is set by hand: Server Settings, Overview, upload src/discord/avatar.png.`)
}

const [command, a, b] = process.argv.slice(2)
if (command === 'setup') await setup()
else if (command === 'invite') console.log(await invite())
else if (command === 'person' && a && b) await person(a, b)
else if (command === 'avatar') await avatar()
else throw new Error('use: setup, invite, avatar, or person <site username> <Discord name or user id>')
