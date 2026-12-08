import type { Currency } from '../shared/types.ts'

export type Point = { at: string; price: number | null; inStock: boolean | null }
export type Offer = {
  shop: string
  sku: string
  title: string
  url: string
  price: number | null
  currency: Currency
  inStock: boolean | null
  lastSeen: string
  history: Point[]
  /** The shop's picture of the part (a link to the shop's site). */
  image?: string
}
export const WINDOWS = { '24h': 1, '7d': 7, '30d': 30, '90d': 90 } as const
export type Window = keyof typeof WINDOWS
export type Drop = { from: number; to: number; pct: number }

const DAY = 86_400_000
const MIN_FALL = 500

export const isStale = (o: Pick<Offer, 'lastSeen'>, now: number): boolean => now - Date.parse(o.lastSeen) > DAY

/**
 * Shops read through the browser extension are read only when the owner browses them, so their prices can be days old.
 * The site greys a price after a day (isStale) and leaves it off after this many (owner, 04 Dec, T-081).
 */
export const CAPTURE_HIDE_DAYS = 7

/** Whether a price from a shop read through the extension is too old to show at all. */
export const isTooOld = (o: { lastSeen: string }, now: number): boolean => now - Date.parse(o.lastSeen) > CAPTURE_HIDE_DAYS * DAY

type Step = { t: number; price: number | null; inStock: boolean | null }
const steps = (o: Offer): Step[] =>
  o.history.map((p) => ({ t: Date.parse(p.at), price: p.price, inStock: p.inStock })).sort((a, b) => a.t - b.t)

/** The price that was in force for longest over the last 30 days, by time-weighted median. */
function median30(all: Step[], now: number): number | null {
  const from = now - 30 * DAY
  const spans: { price: number; ms: number }[] = []
  all.forEach((s, i) => {
    const ms = Math.min(all[i + 1]?.t ?? now, now) - Math.max(s.t, from)
    if (ms > 0 && s.price !== null && s.inStock !== false) spans.push({ price: s.price, ms })
  })
  spans.sort((a, b) => a.price - b.price)
  let left = spans.reduce((n, s) => n + s.ms, 0) / 2
  for (const s of spans) {
    left -= s.ms
    if (left <= 0) return s.price
  }
  return null
}

/** Falls on this listing, in its own currency, per window. */
export function drops(o: Offer, now: number): Record<Window, Drop | null> {
  const all = steps(o)
  const result: Record<Window, Drop | null> = { '24h': null, '7d': null, '30d': null, '90d': null }
  if (isStale(o, now) || o.price === null || o.inStock !== true) return result
  const usual = median30(all, now)
  for (const key of Object.keys(WINDOWS) as Window[]) result[key] = dropSince(all, now - WINDOWS[key] * DAY, usual, o.price)
  return result
}

/** The fall since `start`: from the price then (or the usual price, if lower) to `price`, when it changed since. */
function dropSince(all: Step[], start: number, usual: number | null, price: number): Drop | null {
  const before = all.findLast((s) => s.t <= start)
  if (!before || before.price === null || before.inStock !== true || usual === null) return null
  const from = Math.min(before.price, usual)
  // The last change must be inside the window, or nothing fell during it.
  const changed = all.some((s) => s.t > start && s.price === price) && before.price !== price
  if (!changed || from - price < MIN_FALL) return null
  return { from, to: price, pct: Math.round((1000 * (from - price)) / from) / 10 }
}

/** The fall since this listing was first recorded (the drops page's All Time, T-249), counted as the windows are. */
export function dropAllTime(o: Offer, now: number): Drop | null {
  const all = steps(o)
  if (isStale(o, now) || o.price === null || o.inStock !== true || !all.length) return null
  return dropSince(all, all[0]!.t, median30(all, now), o.price)
}

/** Set when today's price is the lowest in-stock price ever recorded for this listing. */
export function lowest(o: Offer, now: number): { price: number; since: string; matches: boolean } | null {
  if (isStale(o, now) || o.price === null || o.inStock !== true) return null
  const priced = steps(o).filter((s) => s.price !== null && s.inStock === true)
  const first = priced[0]
  if (!first || now - first.t < 30 * DAY) return null
  const others = priced.filter((s) => s.price !== o.price).map((s) => s.price!)
  if (!others.length || Math.min(...others) < o.price) return null
  const firstAt = priced.findIndex((s) => s.price === o.price)
  const lastOther = priced.findLastIndex((s) => s.price !== o.price)
  return { price: o.price, since: new Date(first.t).toISOString(), matches: firstAt < lastOther }
}

/** A shop's price under the cheapest other shop's, in euro (T-194). `next` is that other shop. */
export type Deal = { from: number; to: number; pct: number; next: string; fire: boolean }
/** 🔥 looks back this far (owner, 06 Dec, T-204; was 90). */
export const FIRE_DAYS = 30

/**
 * How far this current, in-stock offer is under the cheapest current in-stock price at any other shop, in euro, or null
 * when it is not cheaper. `fire` is set when no shop has had a lower in-stock price over the last 30 days (owner, 06 Dec).
 * `eur` converts a price at an offer's latest rate, so old prices are compared at today's rate.
 */
export function deal(offers: Offer[], o: Offer, eur: (price: number, currency: Currency) => number | null, now: number): Deal | null {
  if (o.price === null || o.inStock !== true || isStale(o, now)) return null
  const to = eur(o.price, o.currency)
  const rival = best(offers.filter((x) => x.shop !== o.shop), (price, currency) => eur(price, currency), now)
  const from = rival ? eur(rival.price!, rival.currency) : null
  if (to === null || from === null || to >= from) return null
  const start = now - FIRE_DAYS * DAY
  const fire = offers.every((x) => steps(x).every((s, i, all) =>
    s.price === null || s.inStock !== true || (all[i + 1]?.t ?? now) <= start || (eur(s.price, x.currency) ?? Infinity) >= to))
  return { from, to, pct: Math.round((1000 * (from - to)) / from) / 10, next: rival!.shop, fire }
}

/** A part's cheapest price is compared with the cheapest any shop had over this many days before the last day (owner, 08 Dec, T-254). */
export const LOW_DAYS = 7

/**
 * Whether the part's cheapest current in-stock price at any shop (`to`, in euro at today's rate) fell within the last day
 * below the cheapest in-stock price any shop had for it over the LOW_DAYS before (`from`), or null (T-254). A shop that
 * has sat under the others all week is not new, nor is a fall at one shop while another is still cheaper.
 */
export function partLow(offers: Offer[], eur: (price: number, currency: Currency) => number | null, now: number): { from: number; to: number } | null {
  const cheapest = best(offers, eur, now)
  const to = cheapest ? eur(cheapest.price!, cheapest.currency) : null
  if (to === null) return null
  const start = now - (LOW_DAYS + 1) * DAY
  const end = now - DAY
  let from = Infinity
  for (const o of offers) {
    const all = steps(o)
    all.forEach((s, i) => {
      if (s.price === null || s.inStock !== true || s.t >= end || (all[i + 1]?.t ?? now) <= start) return
      const value = eur(s.price, o.currency)
      if (value !== null && value < from) from = value
    })
  }
  return from !== Infinity && to < from ? { from, to } : null
}

/** Cheapest current in-stock offer, after converting each price. */
export function best(offers: Offer[], convert: (price: number, currency: Currency, o: Offer) => number | null, now: number): Offer | null {
  let winner: Offer | null = null
  let low = Infinity
  for (const o of offers) {
    if (o.price === null || o.inStock !== true || isStale(o, now)) continue
    const value = convert(o.price, o.currency, o)
    if (value !== null && value < low) {
      low = value
      winner = o
    }
  }
  return winner
}
