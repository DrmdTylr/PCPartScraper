import { CATEGORIES, type Category, type Shop } from '../shared/types.ts'
import { crawl } from './crawl.ts'
import { Refused, type Get } from './fetcher.ts'
import { checkRun } from './guards.ts'
import type { Store } from './store.ts'

type Options = {
  store: Store
  get: Get
  at: string
  log: (line: string) => void
  category?: Category | undefined
  /** Store runs the guards would reject, after a person has checked them. */
  accept?: boolean
}

/** Returns true if every shop and category was stored. */
export async function scrape(shops: Shop[], o: Options): Promise<boolean> {
  const results = await Promise.all(shops.map((s) => scrapeShop(s, o)))
  return results.every(Boolean)
}

async function scrapeShop(shop: Shop, o: Options): Promise<boolean> {
  let ok = true
  for (const category of CATEGORIES) {
    if (!shop.start[category] || (o.category && o.category !== category)) continue
    const fail = (status: string) => {
      ok = false
      o.store.recordFailure({ shop: shop.id, category, at: o.at, status })
      o.log(`${shop.id} ${category}: NOT STORED, ${status}`)
    }
    try {
      const { listings, invalid, complete, problem } = await crawl(shop, category, o.get)
      const checked = checkRun({
        previous: o.store.current(shop.id, category),
        counts: o.store.recentCounts(shop.id, category, 8),
        pending: o.store.pendingOf(shop.id, category),
        listings, invalid, complete,
      })
      const forced = checked.reject && o.accept && listings.length > 0
      if (checked.reject && !forced) {
        fail(`rejected: ${checked.reject}`)
        continue
      }
      const run = forced ? { accept: listings, hold: [], complete: false } : checked
      o.store.commitRun({
        shop: shop.id, category, at: o.at, complete: run.complete, listings: run.accept, hold: run.hold,
      })
      o.log(`${shop.id} ${category}: ${run.accept.length} stored, ${run.hold.length} held, ${invalid} invalid` +
        `${run.complete ? '' : ', incomplete'}${problem ? ` (${problem})` : ''}`)
      if (problem) ok = false
    } catch (e) {
      fail(`${e instanceof Refused ? 'refused' : 'error'}: ${(e as Error).message}`)
      if (e instanceof Refused) return false
    }
  }
  return ok
}
