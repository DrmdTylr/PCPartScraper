// Discord's REST API as the bot, shared by "npm run discord" (Node) and the Worker's #get-alerts check (T-159).
// No Node imports here: the Worker bundles this file too.
import { AVATAR } from './avatar.ts'

export const P = {
  invite: 1n << 0n, manageChannels: 1n << 4n, reactions: 1n << 6n, view: 1n << 10n, send: 1n << 11n, embed: 1n << 14n,
  history: 1n << 16n, manageRoles: 1n << 28n, manageWebhooks: 1n << 29n, publicThreads: 1n << 35n, privateThreads: 1n << 36n,
  threadSend: 1n << 38n,
}
/** What the bot is invited with: enough to make channels, their permissions and webhooks. */
export const BOT_PERMS = P.invite | P.manageChannels | P.view | P.send | P.embed | P.history | P.manageRoles | P.manageWebhooks
export const TALK = P.send | P.publicThreads | P.privateThreads | P.threadSend
export const HOOK_NAME = 'PartCatcher'
/** Names webhooks had before the site was named PartCatcher (T-252): found and renamed. */
export const OLD_HOOK_NAMES: readonly string[] = ['Price alerts']
export const isAlertsHook = (h: { name: string | null }) => h.name === HOOK_NAME || OLD_HOOK_NAMES.includes(h.name ?? '')
export const MY_ALERTS = '👤 My alerts'

export type Kind = 'read-only' | 'chat' | 'private'
export type Channel = { id: string; name: string; type: number; parent_id: string | null; permission_overwrites?: Overwrite[] }
export type Overwrite = { id: string; type: 0 | 1; allow: string; deny: string }
export type Webhook = { id: string; name: string; token?: string }
export type User = { id: string; username: string; global_name?: string | null; bot?: boolean }
export type Member = { user: User; nick?: string | null }
export type Message = { id: string; content: string; author: User; reactions?: { me: boolean; emoji: { name: string } }[] }
export type Api = <T>(method: string, path: string, body?: unknown) => Promise<T>

export function discordApi(token: string, doFetch: typeof fetch = fetch, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))): Api {
  return async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await doFetch(`https://discord.com/api/v10${path}`, {
        method, signal: AbortSignal.timeout(20_000),
        headers: { authorization: `Bot ${token}`, 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      if (res.status === 429 && attempt < 5) {
        const wait = Number((await res.json().catch(() => ({})) as { retry_after?: number }).retry_after ?? 1)
        await sleep(Math.min(wait, 30) * 1000 + 100)
        continue
      }
      const json = res.status === 204 ? {} : await res.json().catch(() => ({}))
      if (!res.ok) {
        const why = (json as { message?: string }).message ?? ''
        if (res.status === 401) throw new Error('Discord did not accept the bot token: copy it again from the Bot page')
        if (res.status === 403) throw new Error(`Discord said the bot is missing a permission (${method} ${path.split('/')[1]})`)
        throw new Error(`Discord answered ${res.status} to ${method} ${path.split('/')[1]}: ${why}`)
      }
      return json as T
    }
  }
}

export const ow = (id: string, type: 0 | 1, allow: bigint, deny = 0n): Overwrite => ({ id, type, allow: String(allow), deny: String(deny) })

export function overwrites(kind: Kind, guildId: string, botId: string): Overwrite[] {
  const bot = ow(botId, 1, P.view | P.send | P.embed | P.history | P.reactions | P.manageWebhooks)
  if (kind === 'private') return [ow(guildId, 0, 0n, P.view), bot]
  if (kind === 'read-only') return [ow(guildId, 0, P.view | P.history | P.reactions, TALK), bot]
  return [bot]
}

/**
 * keepMembers: a member's own overwrites already on the channel stay (a shared channel someone hid for themselves, T-198);
 * the bot's are always replaced.
 */
export async function ensureChannel(api: Api, guildId: string, all: Channel[], def: { name: string; type: 0 | 4; parent?: string; topic?: string; overwrites: Overwrite[]; keepMembers?: boolean; botId?: string }) {
  // A text channel of the same name elsewhere (such as a new server's own #general) is moved in rather than doubled.
  const found = all.find((c) => c.type === def.type && c.name === def.name && (def.type === 4 || c.parent_id === def.parent))
    ?? (def.type === 0 ? all.find((c) => c.type === 0 && c.name === def.name) : undefined)
  const body = { name: def.name, type: def.type, permission_overwrites: def.overwrites, ...(def.parent ? { parent_id: def.parent } : {}), ...(def.topic ? { topic: def.topic } : {}) }
  if (found) {
    const kept = def.keepMembers ? (found.permission_overwrites ?? []).filter((o) => o.type === 1 && o.id !== def.botId && !def.overwrites.some((d) => d.id === o.id)) : []
    await api('PATCH', `/channels/${found.id}`, { permission_overwrites: [...def.overwrites, ...kept], ...(def.topic ? { topic: def.topic } : {}), ...(def.parent ? { parent_id: def.parent } : {}) })
    found.parent_id = def.parent ?? null
    return { channel: found, made: false }
  }
  const channel = await api<Channel>('POST', `/guilds/${guildId}/channels`, body)
  all.push(channel)
  return { channel, made: true }
}

export async function ensureWebhook(api: Api, channelId: string): Promise<string> {
  const hooks = await api<Webhook[]>('GET', `/channels/${channelId}/webhooks`)
  const found = hooks.find((h) => isAlertsHook(h) && h.token)
  if (found && found.name !== HOOK_NAME) await api('PATCH', `/webhooks/${found.id}`, { name: HOOK_NAME })
  const hook = found ?? await api<Webhook>('POST', `/channels/${channelId}/webhooks`, { name: HOOK_NAME, avatar: AVATAR })
  return `https://discord.com/api/webhooks/${hook.id}/${hook.token}`
}

export const alertsChannelName = (username: string) => `alerts-${username.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 80)}`

/** Finds a member by user id, or by their exact username, display name or server nickname. */
export async function findMember(api: Api, guildId: string, who: string): Promise<{ id: string } | { error: string }> {
  if (/^\d{17,20}$/.test(who)) return { id: who }
  const found = await api<Member[]>('GET', `/guilds/${guildId}/members/search?query=${encodeURIComponent(who)}&limit=10`)
  const w = who.toLowerCase()
  const exact = found.filter((m) => [m.user.username, m.user.global_name, m.nick].some((n) => n?.toLowerCase() === w))
  if (exact.length === 1) return { id: exact[0]!.user.id }
  return { error: exact.length ? `more than one member is called ${who}` : `no member called ${who} is in the server` }
}

/**
 * Makes (or updates) #alerts-<username> under My alerts, seen only by that member and the owner, with its webhook.
 * The caller saves the webhook on the account.
 */
export async function personChannel(api: Api, o: { guildId: string; botId: string; all: Channel[]; username: string; userId: string; site: string }) {
  const category = o.all.find((c) => c.type === 4 && c.name === MY_ALERTS)
  if (!category) throw new Error('the server has no My alerts group: run "npm run discord -- setup" first')
  const name = alertsChannelName(o.username)
  const perms = [...overwrites('private', o.guildId, o.botId), ow(o.userId, 1, P.view | P.history | P.reactions, TALK)]
  const { channel, made } = await ensureChannel(api, o.guildId, o.all, { name, type: 0, parent: category.id, topic: `${o.username}'s tracked parts, watches and builds`, overwrites: perms })
  const hook = await ensureWebhook(api, channel.id)
  if (made) {
    await api('POST', `/channels/${channel.id}/messages`, {
      content: `<@${o.userId}> this is your own alerts channel: only you and the owner can see it. Parts, watches and builds you track on ${o.site} are posted here.`,
      allowed_mentions: { users: [o.userId] }, flags: 1 << 2,
    })
  }
  return { channel, made, hook }
}

/** The shared channels a person may hide for themselves in the site's settings (T-198), in the server's order. */
export const SHARED_CHANNELS: readonly { name: string; label: string }[] = [
  { name: 'big-deals', label: 'Big deals' },
  { name: 'cpu-drops', label: 'CPUs' },
  { name: 'cooler-drops', label: 'CPU coolers' },
  { name: 'motherboard-drops', label: 'Motherboards' },
  { name: 'ram-drops', label: 'RAM' },
  { name: 'gpu-drops', label: 'GPUs' },
  { name: 'storage-drops', label: 'Storage' },
  { name: 'psu-drops', label: 'PSUs' },
  { name: 'case-drops', label: 'Cases' },
]

/** The member a person's #alerts channel was made for: the one member overwrite on it that is not the bot. */
export function alertsMember(all: Channel[], username: string, botId: string): string | null {
  const c = all.find((x) => x.type === 0 && x.name === alertsChannelName(username))
  const members = (c?.permission_overwrites ?? []).filter((o) => o.type === 1 && o.id !== botId)
  return members.length === 1 ? members[0]!.id : null
}

/** Whether a member's own overwrite on a channel hides it from them. */
export const hiddenFor = (c: Channel, userId: string) =>
  (c.permission_overwrites ?? []).some((o) => o.type === 1 && o.id === userId && (BigInt(o.deny) & P.view) !== 0n)

/** Hides a shared channel from one member, or shows it again by taking their overwrite away. */
export async function setShown(api: Api, channelId: string, userId: string, shown: boolean): Promise<void> {
  if (shown) await api('DELETE', `/channels/${channelId}/permissions/${userId}`)
  else await api('PUT', `/channels/${channelId}/permissions/${userId}`, { type: 1, allow: '0', deny: String(P.view) })
}
