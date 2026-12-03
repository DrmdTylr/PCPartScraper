import { drops, isStale } from '../derive/prices.ts'
import type { Product } from '../derive/products.ts'
import type { Currency } from '../shared/types.ts'
import type { Store } from './store.ts'

const HOUR = 3_600_000
const MIN_PCT = 10
const QUIET_HOURS = 72
const COOLDOWN_HOURS = 72
const FURTHER_PCT = 5
const MAX_SINGLE = 10

export type AlertItem = {
  shop: string; shopName: string; sku: string; name: string; from: number; to: number; pct: number
  currency: Currency; url: string; link: string
}
type Options = { store: Store; webhook: string | undefined; now: number; fetch?: typeof fetch; sleep?: (ms: number) => Promise<void> }

const money = (minor: number, currency: Currency) =>
  new Intl.NumberFormat('en-IE', { style: 'currency', currency }).format(minor / 100)
/** Shop text cannot ping anyone or change the formatting. */
export const safe = (s: string) => s.replace(/[\\*_~`|>#[\]()]/g, (c) => `\\${c}`).replace(/@/g, '@​').slice(0, 200)

function message(a: AlertItem): string {
  return `**${safe(a.name)}** is down ${a.pct}% at ${safe(a.shopName)}: ${money(a.from, a.currency)} → ${money(a.to, a.currency)}\n<${a.url}> · [history](<${a.link}>)`
}

export async function post(webhook: string, content: string, o: Pick<Options, 'fetch' | 'sleep'>): Promise<void> {
  const doFetch = o.fetch ?? fetch
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response
    try {
      res = await doFetch(`${webhook}?wait=true`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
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

/** In-stock falls over the last 24 hours on prices checked within the last day. */
export function alertItems(products: Product[], shops: { id: string; name: string }[], site: string, now: number): AlertItem[] {
  const names = new Map(shops.map((s) => [s.id, s.name]))
  return products.flatMap((p) => p.offers.flatMap((o) => {
    const d = isStale(o, now) ? null : drops(o, now)['24h']
    return d ? [{
      shop: o.shop, shopName: names.get(o.shop) ?? o.shop, sku: o.sku, name: p.name, from: d.from, to: d.to, pct: d.pct,
      currency: o.currency, url: o.url, link: `${site}#/p/${p.category}/${p.id}`,
    }] : []
  }))
}

/** Posts new drops of 10% or more. Returns how many alerts were sent. */
export async function sendAlerts(items: AlertItem[], o: Options): Promise<number> {
  if (!o.webhook) return 0
  const first = o.store.firstRunAt()
  if (!first || o.now - Date.parse(first) < QUIET_HOURS * HOUR) return 0
  const due = items.filter((a) => a.pct >= MIN_PCT).filter((a) => {
    const last = o.store.lastAlert(a.shop, a.sku)
    return !last || o.now - Date.parse(last.at) > COOLDOWN_HOURS * HOUR || a.pct >= last.pct + FURTHER_PCT
  }).sort((a, b) => b.pct - a.pct)
  let sent = 0
  for (const a of due.slice(0, MAX_SINGLE)) {
    await post(o.webhook, message(a), o)
    o.store.saveAlert(a.shop, a.sku, a.pct, new Date(o.now).toISOString())
    sent++
  }
  const rest = due.slice(MAX_SINGLE)
  if (rest.length) {
    const lines = rest.slice(0, 15).map((a) => `${safe(a.name)}: down ${a.pct}% at ${safe(a.shopName)}`)
    await post(o.webhook, `${rest.length} more drops of ${MIN_PCT}% or more:\n${lines.join('\n')}`, o)
    for (const a of rest) o.store.saveAlert(a.shop, a.sku, a.pct, new Date(o.now).toISOString())
  }
  return sent
}
