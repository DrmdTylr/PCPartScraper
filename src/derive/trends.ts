// Price trends (T-232): for every group of comparable parts, a year of daily figures per region, published for the
// Trends page. A part's price on a day is the cheapest in-stock price its region's shops had at the end of that day.
import { toEur } from '../shared/euro.ts'
import type { Category } from '../shared/types.ts'
import type { Offer } from './prices.ts'
import type { Product } from './products.ts'

/** The regions a chart is drawn for; UK in pounds, Germany and Ireland in euro. "All" (T-321) merges them in euro. */
export const REGIONS = {
  uk: { country: 'GB', currency: 'GBP', name: 'UK' },
  de: { country: 'DE', currency: 'EUR', name: 'Germany' },
  ie: { country: 'IE', currency: 'EUR', name: 'Ireland' },
} as const
export type Region = keyof typeof REGIONS
export const TREND_CATEGORIES = ['cpu', 'gpu', 'ram', 'storage'] as const satisfies readonly Category[]
export type TrendCategory = (typeof TREND_CATEGORIES)[number]

/** A group: its name, and the parts page query that shows its parts ("View Products"). */
export type TrendGroup = { id: string; category: TrendCategory; name: string; query: string }
/**
 * One group in one region. Each array has one value per day from the file's start: the average, lowest and highest of
 * the parts' prices that day (minor units of the region's currency), or null on a day no part had a price. Each part
 * is its price changes, [day, price or null], to keep the file small; the site reads its price on any day from them.
 */
export type TrendSeries = { avg: (number | null)[]; low: (number | null)[]; high: (number | null)[]; parts: { id: string; name: string; steps: [number, number | null][] }[] }
/** A region's trends for one part type: day 0 is `start` (YYYY-MM-DD, UTC). */
export type TrendFile = { start: string; days: number; through: string; series: Record<string, TrendSeries> }

const DAY = 86_400_000
/** Twelve months of days (owner, T-231). */
export const TREND_DAYS = 365

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const first = (p: Product, key: string) => p.filters[key]?.[0] ?? null
const number = (p: Product, key: string) => (typeof p.specs[key] === 'number' ? p.specs[key] as number : null)
const size = (gb: number) => (gb >= 1000 && gb % 1000 === 0 ? `${gb / 1000} TB` : `${gb} GB`)

/** The group a part is in, or null when its facts do not place it. */
export function groupOf(p: Product): TrendGroup | null {
  const q = (pairs: [string, string][]) => pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')
  const make = (category: TrendCategory, name: string, query: string): TrendGroup => ({ id: `${category}-${slug(name)}`, category, name, query })
  if (p.category === 'cpu') {
    const series = first(p, 'series')
    const socket = first(p, 'socket')
    return series && socket ? make('cpu', `${series} (${socket})`, q([['series', series], ['socket', socket]])) : null
  }
  if (p.category === 'gpu') {
    const chipset = first(p, 'chipset')
    return chipset ? make('gpu', chipset, q([['chipset', chipset]])) : null
  }
  if (p.category === 'ram') {
    const type = first(p, 'type')
    const capacity = first(p, 'capacity')
    const speed = number(p, 'speed')
    return type && capacity && speed ? make('ram', `${type}-${speed} ${capacity}`, q([['type', type], ['capacity', capacity], ['speed', `${speed}-${speed}`]])) : null
  }
  if (p.category === 'storage') {
    const type = first(p, 'type')
    const nvme = first(p, 'nvme')
    const gb = number(p, 'capacity')
    if (!gb) return null
    const range: [string, string] = ['capacity', `${gb}-${gb}`]
    if (type === 'HDD') return make('storage', `Hard drive ${size(gb)}`, q([['type', 'HDD'], range]))
    if (type === 'SSD' && nvme === 'Yes') return make('storage', `NVMe SSD ${size(gb)}`, q([['type', 'SSD'], ['nvme', 'Yes'], range]))
    if (type === 'SSD' && nvme === 'No') return make('storage', `SATA SSD ${size(gb)}`, q([['type', 'SSD'], ['nvme', 'No'], range]))
  }
  return null
}

/** The in-stock price an offer had at time t, or null: each recorded price stands until the next, the last until it was last seen. */
export function priceAt(o: Offer, t: number): number | null {
  let price: number | null = null
  let found = false
  for (const p of o.history) {
    if (Date.parse(p.at) > t) break
    found = true
    price = p.price !== null && p.inStock === true ? p.price : null
  }
  return found && t <= Date.parse(o.lastSeen) + DAY ? price : null
}

const dayOf = (t: number) => new Date(Math.floor(t / DAY) * DAY).toISOString().slice(0, 10)

/**
 * Every group's figures in one region, for one part type. Days run from 12 months before `now` (or the first recorded
 * price, if later) to today; each day is read at its end, today at `now`.
 */
export function trendFile(products: Product[], category: TrendCategory, region: Region, shopCountry: Map<string, string>, now: number): TrendFile {
  const { country } = REGIONS[region]
  const here = (o: Offer) => shopCountry.get(o.shop) === country
  const placed = products.filter((p) => p.category === category).flatMap((p) => {
    const g = groupOf(p)
    const offers = p.offers.filter(here)
    return g && offers.length ? [{ p, g, offers }] : []
  })
  const today = Math.floor(now / DAY) * DAY
  const earliest = Math.min(...placed.flatMap(({ offers }) => offers.flatMap((o) => o.history.map((h) => Date.parse(h.at)))))
  const startDay = Math.max(today - (TREND_DAYS - 1) * DAY, Number.isFinite(earliest) ? Math.floor(earliest / DAY) * DAY : today)
  const days = Math.round((today - startDay) / DAY) + 1
  const series: Record<string, TrendSeries> = {}
  for (const { p, g, offers } of placed) {
    const prices: (number | null)[] = []
    for (let d = 0; d < days; d++) {
      const at = Math.min(startDay + (d + 1) * DAY - 1, now)
      const values = offers.map((o) => priceAt(o, at)).filter((v): v is number => v !== null)
      prices.push(values.length ? Math.min(...values) : null)
    }
    if (prices.every((v) => v === null)) continue
    const s = (series[g.id] ??= { avg: [], low: [], high: [], parts: [] })
    s.parts.push({ id: p.id, name: p.name, steps: stepsOf(prices) })
  }
  for (const s of Object.values(series)) daily(s, days)
  return { start: dayOf(startDay), days, through: new Date(now).toISOString(), series }
}

/** A part's daily prices as its price changes. */
const stepsOf = (prices: (number | null)[]) => prices.flatMap((v, d): [number, number | null][] => (d === 0 || v !== prices[d - 1] ? [[d, v]] : []))

/** A group's daily average, low and high, from its parts. */
function daily(s: TrendSeries, days: number) {
  for (let d = 0; d < days; d++) {
    const values = s.parts.map((part) => priceOn(part.steps, d)).filter((v): v is number => v !== null)
    s.avg.push(values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null)
    s.low.push(values.length ? Math.min(...values) : null)
    s.high.push(values.length ? Math.max(...values) : null)
  }
}

/**
 * Every region as one, in euro (T-321): a part's price on a day is its cheapest in any region, pounds converted at
 * the rate on the files' last day, so exchange rates do not move the line.
 */
export function mergeTrends(files: Partial<Record<Region, TrendFile>>, rates: Record<string, number>): TrendFile {
  const present = (Object.keys(files) as Region[]).filter((r) => files[r]).map((r) => ({ region: r, file: files[r]! }))
  const start = Math.min(...present.map(({ file }) => Date.parse(file.start)))
  const through = present.map(({ file }) => file.through).sort().at(-1)!
  const days = Math.max(...present.map(({ file }) => Math.round((Date.parse(file.start) - start) / DAY) + file.days))
  const parts = new Map<string, Map<string, { name: string; prices: (number | null)[] }>>()
  for (const { region, file } of present) {
    const offset = Math.round((Date.parse(file.start) - start) / DAY)
    for (const [id, s] of Object.entries(file.series)) {
      const group = parts.get(id) ?? parts.set(id, new Map()).get(id)!
      for (const p of s.parts) {
        const entry = group.get(p.id) ?? group.set(p.id, { name: p.name, prices: Array<number | null>(days).fill(null) }).get(p.id)!
        for (let d = 0; d < file.days; d++) {
          const v = priceOn(p.steps, d)
          const euro = v === null ? null : toEur(v, REGIONS[region].currency, through, rates)
          const cur = entry.prices[d + offset]!
          if (euro !== null && (cur === null || euro < cur)) entry.prices[d + offset] = euro
        }
      }
    }
  }
  const series: Record<string, TrendSeries> = {}
  for (const [id, group] of parts) {
    const s: TrendSeries = { avg: [], low: [], high: [], parts: [] }
    for (const [pid, { name, prices }] of group) if (prices.some((v) => v !== null)) s.parts.push({ id: pid, name, steps: stepsOf(prices) })
    if (!s.parts.length) continue
    daily(s, days)
    series[id] = s
  }
  return { start: dayOf(start), days, through, series }
}

/** A part's price on a day, from its price changes. */
export function priceOn(steps: [number, number | null][], day: number): number | null {
  let v: number | null = null
  for (const [d, price] of steps) {
    if (d > day) break
    v = price
  }
  return v
}

/** Every group any part is in, by part type and then name. */
export function trendGroups(products: Product[]): TrendGroup[] {
  const groups = new Map<string, TrendGroup>()
  for (const p of products) {
    const g = groupOf(p)
    if (g && !groups.has(g.id)) groups.set(g.id, g)
  }
  return [...groups.values()].sort((a, b) => TREND_CATEGORIES.indexOf(a.category) - TREND_CATEGORIES.indexOf(b.category) || a.name.localeCompare(b.name, 'en', { numeric: true }))
}
