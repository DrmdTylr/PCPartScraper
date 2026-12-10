import type { Listing } from '../shared/types.ts'

type Input = {
  /** Last known price of every listing the shop has ever shown, by sku. */
  previous: Map<string, number>
  listings: Listing[]
  /** Listing counts of recent complete runs. */
  counts: number[]
  /** Prices held by an earlier run, by sku. */
  pending: Map<string, number>
  complete: boolean
  invalid: number
  /** A person has checked the run: skip the whole-run price checks. */
  accept?: boolean
}
/** On reject, hold has the moved prices, for the next run to confirm. */
type Result = { accept: Listing[]; hold: Listing[]; complete: boolean; short: boolean; reject: string | null }

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

/** A single price change too big to store on one run's word. */
const odd = (r: number): boolean => r < 0.6 || r > 1.8

export function checkRun(input: Input): Result {
  const reject = (reason: string, hold: Listing[] = []): Result => ({ accept: [], hold, complete: false, short: false, reject: reason })
  const listings = [...new Map(input.listings.map((l) => [l.sku, l])).values()]
  if (!listings.length) return reject('no listings found')
  if (input.invalid / (input.listings.length + input.invalid) > 0.05) return reject(`${input.invalid} invalid rows`)

  const ratio = (l: Listing): number | null => {
    const old = input.previous.get(l.sku)
    return old && l.price ? l.price / old : null
  }
  /** A held price that the shop shows again, within 2%. */
  const confirmed = (l: Listing): boolean => {
    const held = input.pending.get(l.sku)
    return !!held && !!l.price && Math.abs(l.price - held) * 50 <= held
  }
  const ratios = listings.map(ratio).filter((r) => r !== null)
  if (ratios.length >= 5 && !input.accept) {
    const mid = median(ratios)
    const vat = [1.19, 1.2, 1.21, 1.23].find((v) => Math.abs(mid - v) < 0.005 || Math.abs(1 / mid - v) < 0.005)
    if (vat) return reject(`prices shifted by a VAT-like ${vat}`)
  }
  if (ratios.length >= 20 && !input.accept) {
    // A real change (a sale ending) shows the same price again next run; a misread rarely does (T-364).
    const moved = listings.filter((l) => {
      const r = ratio(l)
      return r !== null && Math.abs(r - 1) > 0.1
    })
    const unconfirmed = moved.filter((l) => !confirmed(l)).length
    // Odd single prices are not held here: they are held one by one once a run is stored.
    const plausible = moved.filter((l) => !odd(ratio(l)!))
    if (unconfirmed / ratios.length > 0.25) return reject(`${unconfirmed} of ${ratios.length} prices moved over 10%`, plausible)
  }

  const accept: Listing[] = []
  const hold: Listing[] = []
  for (const l of listings) {
    const r = ratio(l)
    if (r !== null && odd(r) && !confirmed(l)) hold.push(l)
    else accept.push(l)
  }
  const short = input.counts.length > 0 && listings.length < 0.7 * median(input.counts)
  return { accept, hold, complete: input.complete && !short, short: input.complete && short, reject: null }
}
