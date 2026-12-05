import { CATEGORIES, type Listing, type Shop } from '../shared/types.ts'
import { Refused, type Get } from './fetcher.ts'
import type { Store } from './store.ts'

const RETRY_AFTER = 7 * 86_400_000

type Options = {
  store: Store
  get: Get
  now: () => string
  /** Most pages to read per shop in this run, the same for every shop or set per shop. */
  limit: number | ((shop: Shop) => number)
  wanted: (listing: Listing) => boolean
  log: (line: string) => void
}

/** Reads each wanted product page once, for its barcode, part number and specification rows. */
export async function lookup(shops: Shop[], o: Options): Promise<void> {
  await Promise.all(shops.filter((s) => s.parseProduct).map((s) => lookupShop(s, o)))
}

async function lookupShop(shop: Shop, o: Options): Promise<void> {
  const done = o.store.details(shop.id)
  const due = (l: Listing) => {
    const d = done.get(l.sku)
    // A page read before its specification rows were kept is read once more for them.
    return !d || (d.ok && !d.specs) || (!d.ok && Date.parse(o.now()) - Date.parse(d.at) > RETRY_AFTER)
  }
  const todo = CATEGORIES.flatMap((c) => o.store.current(shop.id, c)).filter((l) => due(l) && o.wanted(l))
    .slice(0, typeof o.limit === 'number' ? o.limit : o.limit(shop))
  let found = 0
  for (const l of todo) {
    try {
      const ids = shop.parseProduct!(await o.get(l.url, shop.host))
      if (ids.ean || ids.mpn || Object.keys(ids.specs ?? {}).length) found++
      o.store.saveDetail({ shop: shop.id, sku: l.sku, at: o.now(), ok: true, ...ids })
    } catch (e) {
      if (e instanceof Refused) {
        o.log(`${shop.id}: stopped, ${e.message}`)
        break
      }
      if (!/^HTTP 4/.test((e as Error).message)) {
        o.log(`${shop.id}: stopped, ${(e as Error).message}`)
        break
      }
      o.store.saveDetail({ shop: shop.id, sku: l.sku, at: o.now(), ok: false })
    }
  }
  o.log(`${shop.id}: ${todo.length} pages wanted, ${found} identified`)
}
