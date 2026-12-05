// Alerts for each person's tracked parts and watches (T-126), posted to their own Discord webhook.
// A tracked part is posted when a current, in-stock shop price is 5% or more under the cheapest current in-stock price at
// any other shop, with 🔥 when no shop has been lower in 90 days (owner, 05 Dec, T-194: the shared channels' rule), or
// when a shop's price goes to or below the item's target. A watch is posted only when a match goes under its target:
// a broad filter would otherwise post most of a category.
// Builds (T-142): their parts count as tracked parts for the deal alerts, and a build is posted when its total falls more
// than 5% below the total of the last post about it (or the total when it was first seen), naming the parts that got
// cheaper and where, and when its total goes to or below its target. Each fall or crossing is posted once.
// Each person sets their own 5%s, and may turn part alerts (tracked parts and watches) or build alerts off (T-198).
import { isStale } from '../derive/prices.ts'
import type { Product } from '../derive/products.ts'
import { toIndex, type Manifest } from '../publish/bundle.ts'
import type { Category } from '../shared/types.ts'
import { applyFilters, parseQuery } from '../web/facets.ts'
import { FILTERS } from '../web/filters/defs.ts'
import { priceOf, toRows } from '../web/rows.ts'
import { DEFAULT_PREFS, type AdminAccount, type Build, type BuildItem, type Item } from '../worker/api.ts'
import { dealsOf, postEmbeds, safe } from './alerts.ts'
import type { Store } from './store.ts'

const REPEAT_HOURS = 72
/** Personal alerts are one colour, apart from the shared channels' part colours. */
const COLOUR = 0xf43f5e
const HOUR = 3_600_000

export type ListAlert = { key: string; value: string; text: string; clear?: string[] }
type Prices = Pick<Manifest, 'shops' | 'rates'>
const euro = (cents: number) => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format(cents / 100)

/** What one person should be told now. Each alert has a key: the same key and value is not posted twice. */
export function listAlerts(products: Product[], account: AdminAccount, prices: Prices, site: string, now: number, store: Pick<Store, 'setting'>): ListAlert[] {
  const byId = new Map(products.map((p) => [p.id, p]))
  const names = new Map(prices.shops.map((s) => [s.id, s.name]))
  const prefs = account.alerts ?? DEFAULT_PREFS
  const items = prefs.parts.on ? account.lists.flatMap((l) => l.items) : []
  const builds = prefs.builds.on ? account.builds ?? [] : []
  const out: ListAlert[] = []
  const seen = new Set<string>()
  const link = (p: Product) => `${site}#/p/${p.category}/${p.id}`
  const last = (key: string) => {
    const [value = '', at = ''] = (store.setting(key) ?? '').split('|')
    return { value, at: Date.parse(at) || 0 }
  }
  /** once: the same value is never posted again, however long it lasts. */
  const add = (a: ListAlert, once = false) => {
    if (seen.has(a.key)) return
    seen.add(a.key)
    const was = last(a.key)
    if (was.value !== a.value || (!once && now - was.at > REPEAT_HOURS * HOUR)) out.push(a)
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

  // Parts in builds are tracked parts too; a part both tracked and in a build is posted once.
  const tracked = new Set([...items.flatMap((i) => (i.kind === 'part' ? [i.partId!] : [])), ...builds.flatMap((b) => b.items.map((i) => i.partId))])
  for (const id of tracked) {
    const p = byId.get(id)
    if (!p) continue
    for (const { o, d } of dealsOf(p, prices.rates, now)) {
      if (d.pct < prefs.parts.pct) continue
      const shop = (id: string) => safe(names.get(id) ?? id)
      add({ key: `list:d:${account.id}:${o.shop}:${o.sku}`, value: String(d.to), text: `${d.fire ? '🔥 ' : ''}**${safe(p.name)}** is ${euro(d.to)} at ${shop(o.shop)}, ${d.pct}% under the next cheapest shop (${euro(d.from)} at ${shop(d.next)})${d.fire ? ', the lowest at any shop in 90 days' : ''}\n<${o.url}> · [history](<${link(p)}>)` }, true)
    }
  }
  for (const item of items.filter((i) => i.kind === 'part')) {
    const p = byId.get(item.partId!)
    if (p) targetAlerts(item, p)
  }
  for (const build of builds) out.push(...buildAlerts(build, account.id, byId, prices, names, `${site}#/b/${build.id}`, now, last, prefs.builds.pct))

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

/** One part of a build, priced as the build page prices it: the cheapest current in-stock offer, or its pinned shop's. */
function partPrice(p: Product, item: BuildItem, prices: Prices, now: number): { each: number; shop: string } | null {
  let out: { each: number; shop: string } | null = null
  for (const o of p.offers) {
    if ((item.shop && o.shop !== item.shop) || o.price === null || o.inStock !== true || isStale(o, now)) continue
    const eur = priceOf(o, prices as Manifest)
    if (eur !== null && (!out || eur < out.each)) out = { each: eur, shop: o.shop }
  }
  return out
}

/**
 * A build's alerts. Its last posted state is kept as "total~parts~prices": a change of parts, quantities or pinned shops
 * (the parts signature) starts again from the new total without a post, so adding a part is never taken for a fall. A
 * build with a part that has no price has no total: nothing is posted or changed for it.
 */
export function buildAlerts(build: Build, accountId: number, byId: Map<string, Product>, prices: Prices, names: Map<string, string>,
  link: string, now: number, last: (key: string) => { value: string; at: number }, fallPct = DEFAULT_PREFS.builds.pct): ListAlert[] {
  if (!build.items.length) return []
  const priced = build.items.map((item) => {
    const p = byId.get(item.partId)
    return { item, p, price: p ? partPrice(p, item, prices, now) : null }
  })
  if (priced.some((x) => !x.price)) return []
  const total = priced.reduce((sum, x) => sum + x.price!.each * x.item.quantity, 0)
  const parts = build.items.map((i) => `${i.id}x${i.quantity}@${i.shop ?? ''}`).join(',')
  const value = `${total}~${parts}~${priced.map((x) => `${x.item.id}:${x.price!.each}`).join(',')}`
  const out: ListAlert[] = []
  const key = `build:f:${accountId}:${build.id}`
  const [was = '', wasParts = '', wasPrices = ''] = last(key).value.split('~')
  const before = Number(was)
  if (!was || wasParts !== parts) out.push({ key, value, text: '' })
  else if (total < before * (1 - fallPct / 100)) {
    const then = new Map(wasPrices.split(',').map((s) => s.split(':')).map(([id, each]) => [Number(id), Number(each)]))
    const cheaper = priced.filter((x) => x.price!.each < (then.get(x.item.id) ?? Infinity))
      .map((x) => `• ${safe(x.p!.name)}: ${euro(then.get(x.item.id)!)} → ${euro(x.price!.each)} at ${safe(names.get(x.price!.shop) ?? x.price!.shop)}`)
    const pct = Math.round(((before - total) / before) * 1000) / 10
    out.push({ key, value, text: [`**${safe(build.name)}** is down ${pct}%: ${euro(before)} → ${euro(total)}`, ...cheaper, `[open the build](<${link}>)`].join('\n') })
  }
  const targetKey = `build:t:${accountId}:${build.id}`
  const below = build.target !== null && total <= build.target
  if (below && last(targetKey).value !== 'below') {
    out.push({ key: targetKey, value: 'below', text: `**${safe(build.name)}** is ${euro(total)}, under your target of ${euro(build.target!)}\n[open the build](<${link}>)` })
  } else if (!below && last(targetKey).value === 'below') out.push({ key: targetKey, value: '', text: '' })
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
      await postEmbeds(account.webhook, due, (a) => ({ description: a.text, color: COLOUR }), (a) => a.text.split('\n')[0]!,
        'more alerts for your tracked parts', o, remember)
      told++
    } catch (e) {
      // One person's broken webhook does not stop the others.
      o.log?.(`list alerts for account ${account.id} not sent: ${(e as Error).message}`)
    }
  }
  return told
}
