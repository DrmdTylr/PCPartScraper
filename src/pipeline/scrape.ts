import { CATEGORIES, type Category, type Shop } from '../shared/types.ts'
import { crawl, type Crawl } from './crawl.ts'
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

type StoreOptions = {
  store: Store
  now: () => string
  log: (line: string) => void
  accept?: boolean
  /** Prices held by earlier runs, read once per shop and run. */
  pending?: Map<string, number>
  /** Pages the owner opened in the browser: never complete, and they remove nothing. */
  page?: boolean
}

/** Checks a crawl against the guards and stores it. Returns false if it was rejected or had a problem. */
export function storeCrawl(shop: Shop, category: Category, result: Crawl, o: StoreOptions): boolean {
  const { listings, seen, invalid, complete, problem } = result
  const checked = checkRun({
    previous: o.store.lastKnown(shop.id),
    counts: o.store.recentCounts(shop.id, category, 8),
    pending: o.pending ?? o.store.pendingOf(shop.id),
    listings, invalid, complete: complete && !o.page, accept: o.accept ?? false,
  })
  if (checked.reject) {
    const status = `rejected: ${checked.reject}`
    o.store.recordFailure({ shop: shop.id, category, at: o.now(), status, hold: checked.hold })
    o.log(`${shop.id} ${category}: NOT STORED, ${status}${checked.hold.length ? `; ${checked.hold.length} held for the next run to confirm` : ''}`)
    return false
  }
  o.store.commitRun({
    shop: shop.id, category, at: o.now(), complete: checked.complete, short: checked.short, page: o.page ?? false,
    listings: checked.accept, hold: checked.hold, seen,
  })
  o.log(`${shop.id} ${category}: ${checked.accept.length} stored, ${checked.hold.length} held, ${invalid} invalid` +
    `${o.page ? ', one page' : checked.complete ? '' : checked.short ? ', fewer than usual' : ', incomplete'}${problem ? ` (${problem})` : ''}`)
  return !problem
}

async function scrapeShop(shop: Shop, o: Options): Promise<boolean> {
  let ok = true
  // Read once: a price held by one category must not be confirmed by the next in the same run.
  const pending = o.store.pendingOf(shop.id)
  for (const category of CATEGORIES) {
    if (!shop.start[category] || (o.category && o.category !== category)) continue
    try {
      if (!storeCrawl(shop, category, await crawl(shop, category, o.get), { ...o, pending })) ok = false
    } catch (e) {
      ok = false
      const status = `${e instanceof Refused ? 'refused' : 'error'}: ${(e as Error).message}`
      o.store.recordFailure({ shop: shop.id, category, at: o.now(), status })
      o.log(`${shop.id} ${category}: NOT STORED, ${status}`)
      if (e instanceof Refused) return false
    }
  }
  return ok
}
