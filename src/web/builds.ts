// What a build holds, priced from the published parts (T-140, T-141, T-143).
import { isStale } from '../derive/prices.ts'
import type { IndexOffer, Manifest, OfferHistory } from '../publish/bundle.ts'
import type { Category } from '../shared/types.ts'
import { segments, valueAt, type Segment } from './chart.ts'
import type { Build, BuildItem } from '../worker/api.ts'
import { priceOf, type Row } from './rows.ts'

/** The slots of a build page, in the order a PC is put together, named as the wireframe names them (T-240). Memory and storage take several parts. */
export const SLOTS: readonly { category: Category; name: string; many?: true }[] = [
  { category: 'cpu', name: 'CPU' }, { category: 'cooler', name: 'CPU Cooler' }, { category: 'motherboard', name: 'Motherboard' },
  { category: 'ram', name: 'Memory', many: true }, { category: 'storage', name: 'Storage', many: true },
  { category: 'gpu', name: 'Video Card' }, { category: 'case', name: 'Case' }, { category: 'psu', name: 'Power Supply' },
]
export const slotName = (category: string) => SLOTS.find((s) => s.category === category)?.name ?? category
/** A slot's name in a sentence: "Choose a CPU Cooler", "Choose a Video Card" (wireframe, T-240), "Choose Memory". */
export const slotPhrase = (name: string) => (name === 'Memory' || name === 'Storage' ? name : `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`)

/**
 * One part in a build, priced. offer: where its price comes from: the cheapest current in-stock offer (the price its
 * card shows) or, when the part is pinned to a shop, that shop's. each: one of the part, in euro cents; price: each
 * times the quantity. Both are null when nothing current can be priced, and row is null when the part is no longer
 * listed.
 */
export type Line = { item: BuildItem; row: Row | null; offer: IndexOffer | null; each: number | null; price: number | null }

export function lineOf(item: BuildItem, rows: Row[], manifest: Manifest, now: number): Line {
  const row = rows.find((r) => r.id === item.partId) ?? null
  if (!row) return { item, row, offer: null, each: null, price: null }
  let offer = row.best
  let each = row.price
  if (item.shop) {
    offer = null
    each = null
    for (const o of row.product.offers) {
      if (o.shop !== item.shop || o.price === null || o.inStock !== true || isStale(o, now)) continue
      const eur = priceOf(o, manifest)
      if (eur !== null && (each === null || eur < each)) [offer, each] = [o, eur]
    }
  }
  return { item, row, offer, each, price: each === null ? null : each * item.quantity }
}

/** The build's total, and how many of its parts have no price (they are not counted as nothing). */
export function totalOf(lines: Line[]): { total: number; missing: number } {
  return {
    total: lines.reduce((sum, l) => sum + (l.price ?? 0), 0),
    missing: lines.filter((l) => l.price === null).length,
  }
}

export function linesOf(build: Build, rowsBy: Partial<Record<Category, Row[]>>, manifest: Manifest, now: number): Line[] {
  return build.items.map((item) => lineOf(item, rowsBy[item.category as Category] ?? [], manifest, now))
}

const DAY = 86_400_000

/** A part's price history: the in-stock stretches of each of its offers (only the pinned shop's, when pinned). */
export type PartHistory = { item: BuildItem; name: string; offers: Segment[][] }

export function partHistory(item: BuildItem, name: string, offers: IndexOffer[], history: OfferHistory[], manifest: Manifest): PartHistory {
  const lastSeen = new Map(offers.map((o) => [`${o.shop}|${o.sku}`, o]))
  return {
    item, name,
    offers: history.flatMap((h) => {
      const o = lastSeen.get(`${h.shop}|${h.sku}`)
      if (!o || (item.shop && h.shop !== item.shop)) return []
      return [segments(h.points, o.currency, manifest.rates, o.lastSeen)]
    }),
  }
}

/**
 * The build's price by day, from its parts' own published history, so a part added today still shows its earlier
 * prices. Each day is read at its end (or now, for today): each part at the cheapest of its offers then, times its
 * quantity. A day on which any part had no price has no total (null), so the chart shows a gap rather than a fall.
 */
export type Day = { at: number; parts: (number | null)[]; total: number | null }

export function buildHistory(parts: PartHistory[], now: number, days = 90): Day[] {
  const starts = parts.flatMap((p) => p.offers.flatMap((o) => o.map((s) => s.from)))
  if (!parts.length || !starts.length) return []
  const today = Math.floor(now / DAY) * DAY
  const first = Math.max(Math.floor(Math.min(...starts) / DAY) * DAY, today - (days - 1) * DAY)
  const out: Day[] = []
  for (let day = first; day <= today; day += DAY) {
    const at = Math.min(day + DAY - 1, now)
    const prices = parts.map((p) => {
      const values = p.offers.map((o) => valueAt(o, at)).filter((v): v is number => v !== null)
      return values.length ? Math.min(...values) * p.item.quantity : null
    })
    out.push({ at, parts: prices, total: prices.every((v) => v !== null) ? prices.reduce((a, b) => a + b!, 0) : null })
  }
  // The days before every part had been listed are left out; later gaps stay.
  const start = out.findIndex((d) => d.total !== null)
  return start < 0 ? [] : out.slice(start)
}

/** The change in the build's total over the last days, in euro cents (negative is cheaper), when both ends have one. */
export function changeOver(history: Day[], days: number): number | null {
  const last = history.at(-1)
  if (!last || last.total === null) return null
  const then = history.findLast((d) => d.at <= last.at - days * DAY + 1)
  return then && then.total !== null ? last.total - then.total : null
}
