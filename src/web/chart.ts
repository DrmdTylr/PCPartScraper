import type { Point } from '../derive/prices.ts'
import { toEur } from '../shared/landed.ts'
import type { Currency } from '../shared/types.ts'

export type Segment = { from: number; to: number; eur: number }
const MIN_LENGTH = 60_000

/** Stretches of time with one in-stock price, in euro at the rate of the day it was recorded. */
export function segments(points: Point[], currency: Currency, rates: Record<string, number>, lastSeen: string): Segment[] {
  const sorted = [...points].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  return sorted.flatMap((p, i) => {
    if (p.price === null || p.inStock === false) return []
    const eur = toEur(p.price, currency, p.at, rates)
    if (eur === null) return []
    const from = Date.parse(p.at)
    const to = Date.parse(sorted[i + 1]?.at ?? lastSeen)
    return [{ from, to: Math.max(to, from + MIN_LENGTH), eur }]
  })
}

const round = (n: number) => Math.round(n * 10) / 10

export function stepPath(list: Segment[], x: (t: number) => number, y: (eur: number) => number): string {
  let path = ''
  list.forEach((s, i) => {
    const before = list[i - 1]
    const joined = before && before.to >= s.from
    path += joined ? `V${round(y(s.eur))}` : `M${round(x(s.from))} ${round(y(s.eur))}`
    path += `H${round(x(s.to))}`
  })
  return path
}

/** Round euro ticks around the values. Values are in cents. */
export function axis(low: number, high: number): { min: number; max: number; ticks: number[] } {
  const pad = high > low ? (high - low) * 0.1 : Math.max(high * 0.05, 100)
  const lo = Math.max(0, low - pad)
  const hi = high + pad
  const rough = (hi - lo) / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough) ?? power * 10
  const min = Math.floor(lo / step) * step
  const max = Math.ceil(hi / step) * step
  const ticks: number[] = []
  for (let t = min; t <= max + step / 2; t += step) ticks.push(t)
  return { min, max, ticks }
}

export const valueAt = (list: Segment[], t: number): number | null => list.findLast((s) => s.from <= t && t <= s.to)?.eur ?? null

/** The small step line in lists. */
export function trendPath(trend: [string, number][], end: string, width: number, height: number): string {
  if (!trend.length) return ''
  const points = trend.map(([at, price]) => [Date.parse(at), price] as const).sort((a, b) => a[0] - b[0])
  const t0 = points[0]![0]
  const span = Math.max(Date.parse(end) - t0, MIN_LENGTH)
  const prices = points.map((p) => p[1])
  const low = Math.min(...prices)
  const range = Math.max(...prices) - low
  const x = (t: number) => round(Math.min(width, ((t - t0) / span) * width))
  const y = (p: number) => round(range ? 2 + (1 - (p - low) / range) * (height - 4) : height / 2)
  let path = `M0 ${y(points[0]![1])}`
  for (const [t, p] of points.slice(1)) path += `H${x(t)}V${y(p)}`
  return `${path}H${width}`
}

/** Small step lines for several shops on one shared scale: points are [time, euro cents]. */
export function sparkPaths(lines: { points: [number, number][]; end: number }[], width: number, height: number): string[] {
  const all = lines.flatMap((l) => l.points)
  if (!all.length) return lines.map(() => '')
  const t0 = Math.min(...all.map((p) => p[0]))
  const span = Math.max(Math.max(...lines.map((l) => l.end), ...all.map((p) => p[0])) - t0, MIN_LENGTH)
  const low = Math.min(...all.map((p) => p[1]))
  const range = Math.max(...all.map((p) => p[1])) - low
  const x = (t: number) => round(Math.min(width, ((t - t0) / span) * width))
  const y = (p: number) => round(range ? 2 + (1 - (p - low) / range) * (height - 4) : height / 2)
  return lines.map(({ points, end }) => {
    const sorted = [...points].sort((a, b) => a[0] - b[0])
    if (!sorted.length) return ''
    let path = `M${x(sorted[0]![0])} ${y(sorted[0]![1])}`
    for (const [t, p] of sorted.slice(1)) path += `H${x(t)}V${y(p)}`
    return `${path}H${x(end)}`
  })
}
