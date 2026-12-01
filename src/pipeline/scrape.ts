import { CATEGORIES, type Category, type Shop } from '../shared/types.ts'
import { crawl } from './crawl.ts'
import { Refused, type Get } from './fetcher.ts'
import { checkRun } from './guards.ts'
import type { Store } from './store.ts'

type Options = {
  store: Store
  get: Get
  now: () => string
  log: (line: string) => void
  category?: Category | undefined
  /** Store a mass price change the guards would reject, after a person has checked it. */
  accept?: boolean
}

/** Returns true if every shop and category was stored. */
export async function scrape(shops: Shop[], o: Options): Promise<boolean> {
  const results = await Promise.all(shops.map((s) => scrapeShop(s, o)))
  return results.every(Boolean)
}

async function scrapeShop(shop: Shop, o: Options): Promise<boolean> {
  let ok = true
  // Read once: a price held by one category must not be confirmed by the next in the same run.
  const pending = o.store.pendingOf(shop.id)
  for (const category of CATEGORIES) {
    if (!shop.start[category] || (o.category && o.category !== category)) continue
    const fail = (status: string) => {
      ok = false
      o.store.recordFailure({ shop: shop.id, category, at: o.now(), status })
      o.log(`${shop.id} ${category}: NOT STORED, ${status}`)
    }
    try {
      const { listings, seen, invalid, complete, problem } = await crawl(shop, category, o.get)
      const checked = checkRun({
        previous: o.store.lastKnown(shop.id),
        counts: o.store.recentCounts(shop.id, category, 8),
        pending, listings, invalid, complete, accept: o.accept ?? false,
      })
      if (checked.reject) {
        fail(`rejected: ${checked.reject}`)
        continue
      }
      o.store.commitRun({
        shop: shop.id, category, at: o.now(), complete: checked.complete, short: checked.short,
        listings: checked.accept, hold: checked.hold, seen,
      })
      o.log(`${shop.id} ${category}: ${checked.accept.length} stored, ${checked.hold.length} held, ${invalid} invalid` +
        `${checked.complete ? '' : checked.short ? ', fewer than usual' : ', incomplete'}${problem ? ` (${problem})` : ''}`)
      if (problem) ok = false
    } catch (e) {
      fail(`${e instanceof Refused ? 'refused' : 'error'}: ${(e as Error).message}`)
      if (e instanceof Refused) return false
    }
  }
  return ok
}
