// Alerts for each person's tracked parts and watches (T-126), posted to their own Discord webhook.
// A tracked part is posted when a current, in-stock shop price falls more than 5% in 24 hours (the Drops page's rule),
// or when a shop's price goes to or below the item's target. A watch is posted only when a match goes under its target:
// a broad filter would otherwise post most of a category.
import { drops, isStale } from '../derive/prices.ts'
import type { Product } from '../derive/products.ts'
import { toIndex, type Manifest } from '../publish/bundle.ts'
import type { Category } from '../shared/types.ts'
import { applyFilters, parseQuery } from '../web/facets.ts'
import { FILTERS } from '../web/filters/defs.ts'
import { priceOf, toRows } from '../web/rows.ts'
import type { AdminAccount, Item } from '../worker/api.ts'
import { post, safe } from './alerts.ts'
import type { Store } from './store.ts'

const MIN_PCT = 5
const REPEAT_HOURS = 72
const MAX_SINGLE = 10
const HOUR = 3_600_000

export type ListAlert = { key: string; value: string; text: string; clear?: string[] }
type Prices = Pick<Manifest, 'shops' | 'rates'>
const euro = (cents: number) => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format(cents / 100)

/** What one person should be told now. Each alert has a key: the same key and value is not posted twice. */
export function listAlerts(products: Product[], account: AdminAccount, prices: Prices, site: string, now: number, store: Pick<Store, 'setting'>): ListAlert[] {
  const byId = new Map(products.map((p) => [p.id, p]))
  const names = new Map(prices.shops.map((s) => [s.id, s.name]))
  const items = account.lists.flatMap((l) => l.items)
  const out: ListAlert[] = []
  const seen = new Set<string>()
  const link = (p: Product) => `${site}#/p/${p.category}/${p.id}`
  const last = (key: string) => {
    const [value = '', at = ''] = (store.setting(key) ?? '').split('|')
    return { value, at: Date.parse(at) || 0 }
  }
  const add = (a: ListAlert) => {
    if (seen.has(a.key)) return
    seen.add(a.key)
    const was = last(a.key)
    if (was.value !== a.value || now - was.at > REPEAT_HOURS * HOUR) out.push(a)
  }
  const clearBelow = (key: string) => {
    if (last(key).value === 'below') out.push({ key, value: '', text: '' })
  }

  const targetAlerts = (item: Item, p: Product) => {
    for (const o of p.offers) {
      const key = `list:t:${account.id}:${item.id}:${o.shop}:${o.sku}`
      const eur = priceOf(o, prices as Manifest)
      const below = item.target !== null && eur !== null && !isStale(o, now) && o.inStock !== false && eur <= item.target
      if (below) {
        const what = item.kind === 'watch' ? `matches your watch "${safe(item.label)}" and is` : 'is'
        add({ key, value: 'below', text: `**${safe(p.name)}** ${what} ${euro(eur)} at ${safe(names.get(o.shop) ?? o.shop)}, under your target of ${euro(item.target!)}\n<${o.url}> · [history](<${link(p)}>)` })
      } else clearBelow(key)
    }
  }

  for (const item of items.filter((i) => i.kind === 'part')) {
    const p = byId.get(item.partId!)
    if (!p) continue
    for (const o of p.offers) {
      const d = isStale(o, now) || o.inStock === false ? null : drops(o, now)['24h']
      if (d && d.pct > MIN_PCT) {
        add({ key: `list:d:${account.id}:${o.shop}:${o.sku}`, value: String(d.to), text: `**${safe(p.name)}** is down ${d.pct}% at ${safe(names.get(o.shop) ?? o.shop)}: ${new Intl.NumberFormat('en-IE', { style: 'currency', currency: o.currency }).format(d.from / 100)} → ${new Intl.NumberFormat('en-IE', { style: 'currency', currency: o.currency }).format(d.to / 100)}\n<${o.url}> · [history](<${link(p)}>)` })
      }
    }
    targetAlerts(item, p)
  }

  const watches = items.filter((i) => i.kind === 'watch' && i.target !== null)
  const rowsBy = new Map<Category, ReturnType<typeof toRows>>()
  for (const item of watches) {
    const category = item.category as Category
    if (!FILTERS[category]) continue
    let rows = rowsBy.get(category)
    if (!rows) {
      rows = toRows(products.filter((p) => p.category === category).map((p) => toIndex(p, now)), prices as Manifest, now)
      rowsBy.set(category, rows)
    }
    for (const r of applyFilters(rows, parseQuery(item.query ?? '', FILTERS[category]), FILTERS[category])) {
      const p = byId.get(r.id)
      if (p) targetAlerts(item, p)
    }
  }
  return out
}

/** Posts each person's alerts and remembers them. Returns how many people were told something. */
export async function sendListAlerts(products: Product[], accounts: AdminAccount[], prices: Prices, site: string,
  o: { store: Store; now: number; fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; log?: (line: string) => void }): Promise<number> {
  let told = 0
  for (const account of accounts) {
    const all = listAlerts(products, account, prices, site, o.now, o.store)
    const at = new Date(o.now).toISOString()
    const remember = (a: ListAlert) => o.store.saveSetting(a.key, a.value ? `${a.value}|${at}` : '')
    // Prices back above a target are forgotten, so going under again is posted again.
    for (const a of all.filter((x) => !x.text)) remember(a)
    const due = all.filter((x) => x.text)
    if (!due.length) continue
    if (!account.webhook) {
      // Nowhere to post: kept for when a webhook is set, so the backlog is not posted all at once.
      for (const a of due) remember(a)
      continue
    }
    try {
      for (const a of due.slice(0, MAX_SINGLE)) {
        await post(account.webhook, a.text, o)
        remember(a)
      }
      const rest = due.slice(MAX_SINGLE)
      if (rest.length) {
        await post(account.webhook, `${rest.length} more alerts for your tracked parts:\n${rest.slice(0, 15).map((a) => a.text.split('\n')[0]).join('\n')}`, o)
        for (const a of rest) remember(a)
      }
      told++
    } catch (e) {
      // One person's broken webhook does not stop the others.
      o.log?.(`list alerts for account ${account.id} not sent: ${(e as Error).message}`)
    }
  }
  return told
}
