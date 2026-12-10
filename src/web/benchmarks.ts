// The Benchmarks page's rows (T-175): one per chip, with its scores and the cheapest in-stock part that carries it.
import { benchFor, type Bench, type Source } from '../bench/bench.ts'
import type { Row } from './rows.ts'

export type ChipRow = {
  key: string; name: string; brand: string
  gaming: number | null; work: number | null; gamingFrom: Source | null; workFrom: Source | null
  /** Euro cents: the cheapest in-stock part with this chip, or null when none is. */
  price: number | null
  /** Gaming score per €100 at that price. */
  per100: number | null
  /** Parts with this chip, priced or not. */
  listings: number
  socket: string | null; vram: number | null
}

const brandOf = (tab: 'cpu' | 'gpu', name: string) =>
  tab === 'cpu' ? (/ryzen|athlon/i.test(name) ? 'AMD' : 'Intel') : /geforce|rtx|gtx/i.test(name) ? 'NVIDIA' : /radeon|\brx\b/i.test(name) ? 'AMD' : 'Intel'

export function chipRows(bench: Bench, tab: 'cpu' | 'gpu', rows: Row[]): ChipRow[] {
  const byKey = new Map<string, Row[]>()
  for (const row of rows) {
    const key = benchFor(bench, row.product)?.key
    if (key) byKey.set(key, [...(byKey.get(key) ?? []), row])
  }
  return bench[tab].map((c) => {
    const mine = byKey.get(c.key) ?? []
    const priced = mine.filter((r) => r.price !== null).sort((a, b) => a.price! - b.price!)
    const price = priced[0]?.price ?? null
    const first = mine[0]?.product.specs
    return {
      key: c.key, name: c.name, brand: brandOf(tab, c.name), gaming: c.gaming, work: c.work, gamingFrom: c.gamingFrom, workFrom: c.workFrom,
      price, per100: price !== null && c.gaming !== null ? Math.round((c.gaming / (price / 10_000)) * 10) / 10 : null,
      listings: mine.length,
      socket: typeof first?.socket === 'string' ? first.socket : null,
      vram: typeof first?.vram === 'number' ? first.vram : null,
    }
  })
}

/** A row with its scores indexed to the reference chip (T-248), its Overall and its rank by Overall. */
export type RankedRow = ChipRow & { overall: number | null; rank: number | null; perHundred: number | null }

/** To one decimal, halves up (94.65 is 94.7, as in the wireframe), whatever floating point makes of them. */
const one = (n: number) => Math.round(n * 10 + 1e-6) / 10

/**
 * The wireframe's scores (T-248, 07 Dec): Overall is 75% Gaming and 25% Work; every score is indexed to the chip with
 * the best Overall, which reads 100.0 in all three; ranks follow Overall. Gaming Per 100 is the indexed gaming score per
 * €100 of the lowest shop price. A chip without both scores has no Overall and no rank.
 */
export function ranked(rows: ChipRow[]): { rows: RankedRow[]; reference: string | null } {
  const both = rows.filter((r) => r.gaming !== null && r.work !== null && r.gaming > 0 && r.work > 0)
  const g = Math.max(...both.map((r) => r.gaming!))
  const w = Math.max(...both.map((r) => r.work!))
  const ref = both.reduce<ChipRow | null>((best, r) => (!best || 0.75 * r.gaming! / g + 0.25 * r.work! / w > 0.75 * best.gaming! / g + 0.25 * best.work! / w ? r : best), null)
  if (!ref) return { rows: rows.map((r) => ({ ...r, overall: null, rank: null, perHundred: null })), reference: null }
  const out = rows.map((r): RankedRow => {
    const gaming = r.gaming === null ? null : one((100 * r.gaming) / ref.gaming!)
    const work = r.work === null ? null : one((100 * r.work) / ref.work!)
    const overall = gaming !== null && work !== null ? one(0.75 * gaming + 0.25 * work) : null
    return { ...r, gaming, work, overall, rank: null, perHundred: gaming !== null && r.price !== null ? one(gaming / (r.price / 10_000)) : null }
  })
  ;[...out].filter((r) => r.overall !== null).sort((a, b) => b.overall! - a.overall!).forEach((r, i) => { r.rank = i + 1 })
  return { rows: out, reference: ref.name }
}

/** A dot's name to place on a chart: where the dot is, and how wide the name is in pixels. */
export type Label = { key: string; x: number; y: number; width: number }
/** Where a placed name starts and which side of its dot it reads on. */
export type Placed = { key: string; x: number; y: number; anchor: 'start' | 'end' }

/**
 * Names for a chart's dots that do not run into each other (T-339): taken in the order given (the most wanted first), each
 * goes right of its dot, or left when the right would leave the chart or overlap, and is left out when both would.
 */
export function placeLabels(labels: Label[], right: number, height = 12, gap = 8): Placed[] {
  const boxes: { l: number; r: number; t: number; b: number }[] = []
  const out: Placed[] = []
  for (const label of labels) {
    const t = label.y - height / 2, b = label.y + height / 2
    const tries: [number, number, Placed['anchor']][] = [[label.x + gap, label.x + gap + label.width, 'start'], [label.x - gap - label.width, label.x - gap, 'end']]
    const free = tries.find(([l, r]) => r <= right && l >= 0 && !boxes.some((o) => l < o.r && r > o.l && t < o.b && b > o.t))
    if (!free) continue
    boxes.push({ l: free[0], r: free[1], t, b })
    out.push({ key: label.key, x: free[2] === 'start' ? free[0] : free[1], y: label.y, anchor: free[2] })
  }
  return out
}
