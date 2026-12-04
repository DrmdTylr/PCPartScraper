// #get-alerts (T-159): a member sends "new user alert for <site username>, <Discord name>" and, within a minute, the
// Worker's cron makes #alerts-<username> for that member and sets its webhook on the account. The owner only invites
// friends (04 Dec), so anyone in the server may ask; an account that already has a webhook is not moved, so one member
// cannot take another's alerts. Each answered message gets the bot's ✅ or ❌, so it is not answered twice.
import { alertsChannelName, discordApi, findMember, personChannel, type Api, type Channel, type Message } from '../discord/rest.ts'
import type { D1 } from './api.ts'

export type SignupEnv = { DB: D1; SITE_URL: string; DISCORD_BOT_TOKEN?: string; DISCORD_GUILD_ID?: string }
export const SIGNUP_CHANNEL = 'get-alerts'
/** "new user alert for sam, sam_builds": the site username, then the Discord name (or user id). */
export const SIGNUP = /^\s*new user alert for\s+([^,\s]+)\s*,\s*@?([^,\s]+)\s*$/i
const OK = '%E2%9C%85'
const NO = '%E2%9D%8C'
const HOW = 'Send it like this: `new user alert for <site username>, <Discord name>`, for example `new user alert for sam, sam_builds`.'

/** Answers the new requests in #get-alerts. Returns how many were answered. */
export async function checkSignups(env: SignupEnv, deps: { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; log?: (line: string) => void } = {}): Promise<number> {
  if (!env.DISCORD_BOT_TOKEN || !env.DISCORD_GUILD_ID) return 0
  const api = discordApi(env.DISCORD_BOT_TOKEN, deps.fetch, deps.sleep)
  const guildId = env.DISCORD_GUILD_ID
  const all = await api<Channel[]>('GET', `/guilds/${guildId}/channels`)
  const signup = all.find((c) => c.type === 0 && c.name === SIGNUP_CHANNEL)
  if (!signup) return 0
  const recent = await api<Message[]>('GET', `/channels/${signup.id}/messages?limit=20`)
  // Without the bot's Message Content Intent, Discord sends other people's messages with no text: those are left alone.
  const fresh = recent.filter((m) => !m.author.bot && m.content.trim() && !m.reactions?.some((r) => r.me)).reverse()
  if (!fresh.length) return 0
  const botId = (await api<{ id: string }>('GET', '/users/@me')).id
  for (const m of fresh) {
    let reply: { ok: boolean; text: string }
    try {
      reply = await answer(api, env, { guildId, botId, all }, m)
    } catch (e) {
      deps.log?.(`#get-alerts: ${(e as Error).message}`)
      reply = { ok: false, text: 'Something went wrong on my side. Try again in a few minutes, or ask the owner.' }
    }
    await api('POST', `/channels/${signup.id}/messages`, {
      content: reply.text, message_reference: { message_id: m.id, fail_if_not_exists: false }, allowed_mentions: { parse: [] },
    })
    await api('PUT', `/channels/${signup.id}/messages/${m.id}/reactions/${reply.ok ? OK : NO}/@me`)
  }
  return fresh.length
}

async function answer(api: Api, env: SignupEnv, o: { guildId: string; botId: string; all: Channel[] }, m: Message): Promise<{ ok: boolean; text: string }> {
  const ask = SIGNUP.exec(m.content)
  if (!ask) return { ok: false, text: `I did not understand that. ${HOW}` }
  const [, username, who] = ask as unknown as [string, string, string]
  const account = await env.DB.prepare('SELECT id, username, webhook FROM account WHERE username = ? AND revoked_at IS NULL')
    .bind(username).first<{ id: number; username: string; webhook: string | null }>()
  if (!account) return { ok: false, text: `There is no account called **${clean(username)}** on the site. Sign up first at ${env.SITE_URL} (menu, Log in, Sign up), then send it again.` }
  if (account.webhook) {
    const name = alertsChannelName(account.username)
    const c = o.all.find((x) => x.type === 0 && x.name === name)
    return { ok: false, text: `**${clean(account.username)}** already has an alerts channel${c ? ` (<#${c.id}>)` : ''}. To move it to someone else, ask the owner.` }
  }
  const w = who.toLowerCase()
  const member = [m.author.username, m.author.global_name, m.author.id].some((n) => n?.toLowerCase() === w)
    ? { id: m.author.id }
    : await findMember(api, o.guildId, who)
  if ('error' in member) return { ok: false, text: `I could not find that Discord name: ${clean(member.error)}. Use the name under your profile, for example \`sam_builds\`. ${HOW}` }
  const { channel, hook } = await personChannel(api, { ...o, username: account.username, userId: member.id, site: env.SITE_URL })
  await env.DB.prepare('UPDATE account SET webhook = ? WHERE id = ?').bind(hook, account.id).run()
  return { ok: true, text: `Done: <#${channel.id}> is **${clean(account.username)}**'s alerts channel. Only they and the owner can see it, and alerts start after the next price check (about every 6 hours).` }
}

/** Names from a message cannot ping anyone or change the formatting. */
const clean = (s: string) => s.replace(/[\\*_~`|>#[\]()<@]/g, '').slice(0, 60)
