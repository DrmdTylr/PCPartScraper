import { deal, type Deal } from '../derive/prices.ts'
import type { Product } from '../derive/products.ts'
import { toEur } from '../shared/euro.ts'
import type { Currency } from '../shared/types.ts'
import type { Store } from './store.ts'

const HOUR = 3_600_000
/** A shop's price this far under the cheapest other shop's is posted (owner, 05 Dec, T-194). */
export const MIN_PCT = 5
const QUIET_HOURS = 72
/** After this long, a deal at a new price is posted again even if it is not cheaper than the last post. */
const COOLDOWN_HOURS = 72
/** Deals this big also go to #big-deals (owner, 05 Dec). */
export const BIG_PCT = 15
/** Discord takes at most 10 embeds in one message. */
const PER_MESSAGE = 10
/** Embeds per channel per run; the rest are listed in one line each. */
const MAX_EMBEDS = 30

/** A deal: `to` is this shop's price and `from` the cheapest other shop's (`nextName`), both in euro. */
export type AlertItem = {
  shop: string; shopName: string; sku: string; name: string; category: string; from: number; to: number; pct: number
  currency: Currency; url: string; link: string; image?: string; nextName: string; fire: boolean
}
/**
 * Where deals go: the part type's channel (DISCORD_WEBHOOK_CPU, _GPU, ...), else the fallback (DISCORD_WEBHOOK_URL);
 * deals of BIG_PCT or more also go to big (DISCORD_WEBHOOK_BIG).
 */
export type Webhooks = { fallback?: string; big?: string; category: Record<string, string | undefined> }
type Options = { store: Store; webhooks: Webhooks; now: number; fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; log?: (line: string) => void }
export type Embed = {
  title?: string; url?: string; description?: string; color?: number; thumbnail?: { url: string }; image?: { url: string }
  fields?: { name: string; value: string; inline?: boolean }[]; footer?: { text: string }; timestamp?: string
}
export type Payload = { content?: string; embeds?: Embed[] }

/** The drop channels' webhooks from the environment (see docs/discord.md). */
export function webhooksFromEnv(env: Record<string, string | undefined> = process.env): Webhooks {
  const category: Record<string, string | undefined> = {}
  for (const [k, v] of Object.entries(env)) {
    const m = /^DISCORD_WEBHOOK_(\w+)$/.exec(k)
    if (m && v && !['URL', 'BIG', 'ADMIN', 'RUN'].includes(m[1]!)) category[m[1]!.toLowerCase()] = v
  }
  return { fallback: env.DISCORD_WEBHOOK_URL || undefined, big: env.DISCORD_WEBHOOK_BIG || undefined, category }
}

/** One colour per part type, so a busy channel scans by colour. */
const COLOURS: Record<string, number> = {
  cpu: 0x3b82f6, gpu: 0x22c55e, ram: 0xa855f7, motherboard: 0xf97316, storage: 0x06b6d4, psu: 0xeab308, cooler: 0x14b8a6, case: 0x64748b,
}
const LABELS: Record<string, string> = {
  cpu: 'CPU', gpu: 'Graphics card', ram: 'Memory', motherboard: 'Motherboard', storage: 'Storage', psu: 'Power supply', cooler: 'CPU cooler', case: 'Case',
}
export const colourOf = (category: string) => COLOURS[category] ?? 0x94a3b8

const money = (minor: number, currency: Currency) =>
  new Intl.NumberFormat('en-IE', { style: 'currency', currency }).format(minor / 100)
/** Shop text cannot ping anyone or change the formatting. */
export const safe = (s: string) => s.replace(/[\\*_~`|>#[\]()]/g, (c) => `\\${c}`).replace(/@/g, '@​').slice(0, 200)

/** In #big-deals the picture is full width under the card; elsewhere a small thumbnail (owner, 04 Dec). */
export function embed(a: AlertItem, now: number, big = false): Embed {
  return {
    title: `${a.fire ? '🔥 ' : ''}${safe(a.name)}`.slice(0, 250), url: a.url, color: colourOf(a.category),
    description: `**${a.pct}% under** the next cheapest shop, at ${safe(a.shopName)} · [price history](${a.link})`,
    fields: [
      { name: 'Now', value: money(a.to, a.currency), inline: true },
      { name: 'Next cheapest', value: `${money(a.from, a.currency)} at ${safe(a.nextName)}`, inline: true },
      { name: 'You save', value: money(a.from - a.to, a.currency), inline: true },
    ],
    ...(a.image?.startsWith('https://') ? (big ? { image: { url: a.image } } : { thumbnail: { url: a.image } }) : {}),
    footer: { text: `${LABELS[a.category] ?? a.category}${a.fire ? ' · 🔥 lowest price at any shop in 90 days' : ''}` },
    timestamp: new Date(now).toISOString(),
  }
}

export async function post(webhook: string, body: string | Payload, o: Pick<Options, 'fetch' | 'sleep'>): Promise<void> {
  const payload = typeof body === 'string' ? { content: body } : body
  const doFetch = o.fetch ?? fetch
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response
    try {
      res = await doFetch(`${webhook}?wait=true`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({ ...payload, allowed_mentions: { parse: [] } }),
      })
    } catch {
      throw new Error('Discord could not be reached')
    }
    if (res.ok) return
    if (res.status === 429 && attempt === 0) {
      const wait = Number((await res.json().catch(() => ({})) as { retry_after?: number }).retry_after ?? 2)
      await (o.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms))))(Math.min(wait, 30) * 1000)
      continue
    }
    throw new Error(`Discord answered ${res.status}`)
  }
  throw new Error('Discord kept asking to wait')
}

/** Euro prices at today's rate, for comparing shops. */
export const euroToday = (rates: Record<string, number>, now: number) =>
  (price: number, currency: Currency) => toEur(price, currency, new Date(now).toISOString(), rates)

/** A part's offers, each with its deal against the cheapest other shop (T-194), when it has one. */
export const dealsOf = (p: Product, rates: Record<string, number>, now: number): { o: Product['offers'][number]; d: Deal }[] =>
  p.offers.flatMap((o) => {
    const d = deal(p.offers, o, euroToday(rates, now), now)
    return d ? [{ o, d }] : []
  })

/** Current in-stock prices under the cheapest current in-stock price at another shop, prices checked within the last day. */
export function alertItems(products: Product[], shops: { id: string; name: string }[], site: string, now: number, rates: Record<string, number> = {}): AlertItem[] {
  const names = new Map(shops.map((s) => [s.id, s.name]))
  return products.flatMap((p) => dealsOf(p, rates, now).map(({ o, d }) => {
    // The card's picture: this shop's, else another shop's picture of the same part.
    const image = o.image ?? p.offers.find((x) => x.image)?.image
    return {
      shop: o.shop, shopName: names.get(o.shop) ?? o.shop, sku: o.sku, name: p.name, category: p.category, from: d.from, to: d.to, pct: d.pct,
      currency: 'EUR' as const, url: o.url, link: `${site}#/p/${p.category}/${p.id}`, ...(image ? { image } : {}),
      nextName: names.get(d.next) ?? d.next, fire: d.fire,
    }
  }))
}

/** The channels one deal goes to. */
export function targets(a: AlertItem, w: Webhooks): string[] {
  const out = new Set<string>()
  const own = w.category[a.category] ?? w.fallback
  if (own) out.add(own)
  if (w.big && a.pct >= BIG_PCT) out.add(w.big)
  return [...out]
}

/** Posts drops as embeds, ten to a message, and the ones past MAX_EMBEDS as one list. Throws if any post fails. */
export async function postEmbeds<T>(webhook: string, due: T[], toEmbed: (x: T) => Embed, line: (x: T) => string, more: string,
  o: Pick<Options, 'fetch' | 'sleep'>, done: (x: T) => void): Promise<void> {
  const shown = due.slice(0, MAX_EMBEDS)
  for (let i = 0; i < shown.length; i += PER_MESSAGE) {
    const chunk = shown.slice(i, i + PER_MESSAGE)
    await post(webhook, { embeds: chunk.map(toEmbed) }, o)
    chunk.forEach(done)
  }
  const rest = due.slice(MAX_EMBEDS)
  if (rest.length) {
    await post(webhook, `${rest.length} ${more}:\n${rest.slice(0, 15).map(line).join('\n')}`.slice(0, 1990), o)
    rest.forEach(done)
  }
}

/**
 * Posts deals of 5% or more under the next cheapest shop to their part type's channel, and those of 15% or more to
 * #big-deals too. A deal is posted once per price: again when that shop's price goes lower than the last post, or after
 * 72 hours at a different price. It is remembered once any of its channels took it. Returns how many deals were posted;
 * a channel that fails is logged and the others still get theirs.
 */
export async function sendAlerts(items: AlertItem[], o: Options): Promise<number> {
  const first = o.store.firstRunAt()
  if (!first || o.now - Date.parse(first) < QUIET_HOURS * HOUR) return 0
  const due = items.filter((a) => a.pct >= MIN_PCT).filter((a) => {
    const last = o.store.lastAlert(a.shop, a.sku)
    if (!last || last.price === null || a.to < last.price) return true
    return a.to !== last.price && o.now - Date.parse(last.at) > COOLDOWN_HOURS * HOUR
  }).sort((a, b) => b.pct - a.pct)
  const byHook = new Map<string, AlertItem[]>()
  for (const a of due) for (const h of targets(a, o.webhooks)) byHook.set(h, [...(byHook.get(h) ?? []), a])
  const sent = new Set<AlertItem>()
  const errors: string[] = []
  for (const [hook, list] of byHook) {
    try {
      await postEmbeds(hook, list, (a) => embed(a, o.now, hook === o.webhooks.big), (a) => `${a.fire ? '🔥 ' : ''}${safe(a.name)}: ${a.pct}% under the next shop at ${safe(a.shopName)}`,
        `more deals of ${MIN_PCT}% or more`, o, (a) => sent.add(a))
    } catch (e) {
      errors.push((e as Error).message)
    }
  }
  const at = new Date(o.now).toISOString()
  for (const a of sent) o.store.saveAlert(a.shop, a.sku, a.pct, at, a.to)
  if (errors.length) {
    // Nothing reached Discord: fail loudly, so the run says so. Otherwise the missed channel just waits for the next fall.
    if (!sent.size) throw new Error(errors[0])
    o.log?.(`some drop channels not sent: ${errors.join('; ')}`)
  }
  return sent.size
}
