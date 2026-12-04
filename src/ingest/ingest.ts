// Pages read in the owner's browser by the extension, for shops that refuse the scraper (T-012).
// They go through the same adapters, guards and store as the scraper's pages.
import { CATEGORIES, type Category, type Shop } from '../shared/types.ts'
import { newCrawl } from '../pipeline/crawl.ts'
import { isChallenge } from '../pipeline/fetcher.ts'
import { storeCrawl } from '../pipeline/scrape.ts'
import type { Store } from '../pipeline/store.ts'
import { targetOf, targets, type Target } from './targets.ts'

type Options = {
  store: Store
  /** Adapters of the capture shops that have one. */
  shops: Shop[]
  now: () => string
  log: (line: string) => void
  /** Keeps a page for writing an adapter; returns where it went. */
  saveSample: (shop: string, url: string, html: string) => string
}

/** One category being read page by page in a "Visit my list" pass. */
type Walk = { shop: Shop; category: Category; crawl: ReturnType<typeof newCrawl>; start: number; n: number; url: string | null }

export class BadRequest extends Error {}

export type PageInput = { url: string; html: string; visit?: string; sample?: boolean }
export type PageReply =
  | { saved: string }
  | { stop: string; next: null }
  | { listings: number; next: string | null }
  | { product: boolean }
  | { ignored: string }

const clean = (url: URL) => `${url.origin}${url.pathname}`

export function createIngest(o: Options) {
  const adapter = (t: Target) => o.shops.find((s) => s.id === t.id && s.capture)
  const walks = new Map<string, Walk>()

  /** The category whose starting point this page is under (longest match), ignoring the query. */
  function categoryOf(shop: Shop, url: URL): Category | undefined {
    let best: { category: Category; length: number } | undefined
    for (const category of CATEGORIES) {
      for (const start of shop.start[category] ?? []) {
        const path = new URL(start).pathname
        if (url.pathname.startsWith(path) && path.length > (best?.length ?? -1)) best = { category, length: path.length }
      }
    }
    return best?.category
  }

  /** Moves a walk to its next page, or to the next starting point; null when the category is done. */
  function advance(w: Walk, next: string | null): string | null {
    w.n++
    if (next && w.crawl.allows(w.n)) return (w.url = next)
    const starts = w.shop.start[w.category] ?? []
    w.start++
    w.n = 1
    return (w.url = starts[w.start] ?? null)
  }

  function finish(key: string, w: Walk): void {
    walks.delete(key)
    try {
      storeCrawl(w.shop, w.category, w.crawl.result(), o)
    } catch (e) {
      o.store.recordFailure({ shop: w.shop.id, category: w.category, at: o.now(), status: `error: ${(e as Error).message}` })
      o.log(`${w.shop.id} ${w.category}: NOT STORED, ${(e as Error).message}`)
    }
  }

  return {
    /** What the extension can read: each shop, whether its adapter exists, and its categories. */
    plan() {
      return targets.map((t) => {
        const shop = adapter(t)
        return { id: t.id, name: t.name, host: t.host, ready: !!shop, categories: shop ? CATEGORIES.filter((c) => shop.start[c]?.length) : [] }
      })
    },

    /** Starts reading one category of one shop; returns the first page to open. */
    begin(visit: string, shopId: string, category: Category): { url: string | null } {
      const t = targets.find((x) => x.id === shopId)
      const shop = t && adapter(t)
      if (!shop) throw new BadRequest(`no adapter for ${shopId}`)
      const first = shop.start[category]?.[0] ?? null
      if (first) walks.set(`${visit}|${shop.id}|${category}`, { shop, category, crawl: newCrawl(shop), start: 0, n: 1, url: first })
      return { url: first }
    },

    page(p: PageInput): PageReply {
      let url: URL
      try {
        url = new URL(p.url)
      } catch {
        throw new BadRequest('not an address')
      }
      const t = url.protocol === 'https:' ? targetOf(url) : undefined
      if (!t) throw new BadRequest(`not a capture shop: ${url.origin}`)
      const shop = adapter(t)
      if (p.sample || !shop) return { saved: o.saveSample(t.id, url.href, p.html) }

      const walkKey = p.visit && [...walks.keys()].find((k) => k.startsWith(`${p.visit}|${shop.id}|`))
      const w = walkKey ? walks.get(walkKey) : undefined
      if (isChallenge(p.html)) {
        o.log(`${shop.id}: stopped, challenge page at ${url.pathname}`)
        if (w && walkKey) {
          try {
            w.crawl.fail(new Error('challenge page'))
            finish(walkKey, w)
          } catch {
            walks.delete(walkKey)
            o.store.recordFailure({ shop: shop.id, category: w.category, at: o.now(), status: 'refused: challenge page' })
          }
        }
        return { stop: 'challenge page', next: null }
      }

      if (w && walkKey) {
        const page = w.shop.parse(p.html, p.url, w.category)
        const next = advance(w, w.crawl.add(page, p.url, w.n))
        if (!next) finish(walkKey, w)
        return { listings: page.listings.length, next }
      }

      const category = categoryOf(shop, url)
      if (category) {
        const c = newCrawl(shop)
        const page = shop.parse(p.html, p.url, category)
        c.add({ ...page, next: null }, p.url, 1)
        if (page.seen.length) storeCrawl(shop, category, c.result(), { ...o, page: true })
        else o.log(`${shop.id} ${category}: no listings on ${url.pathname}`)
        return { listings: page.listings.length, next: null }
      }
      if (shop.parseProduct) {
        const sku = o.store.skuAt(shop.id, clean(url))
        if (!sku) return { ignored: 'not a listed product' }
        const ids = shop.parseProduct(p.html)
        o.store.saveDetail({ shop: shop.id, sku, at: o.now(), ok: true, ...ids })
        return { product: !!(ids.ean || ids.mpn || Object.keys(ids.specs ?? {}).length) }
      }
      return { ignored: 'not a category page' }
    },

    /** Stops a visit: what was read so far is stored as incomplete. */
    end(visit: string): void {
      for (const [key, w] of walks) {
        if (!key.startsWith(`${visit}|`)) continue
        try {
          w.crawl.fail(new Error('stopped by the owner'))
          finish(key, w)
        } catch {
          walks.delete(key)
        }
      }
    },
  }
}
