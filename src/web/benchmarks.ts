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
