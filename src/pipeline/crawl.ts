import type { Category, Listing, Shop } from '../shared/types.ts'
import type { Get } from './fetcher.ts'

const MAX_PAGES = 100

export type Crawl = { listings: Listing[]; seen: string[]; invalid: number; complete: boolean; problem: string | null }

/** Walks a category's pages. Throws only if nothing at all could be read. */
export async function crawl(shop: Shop, category: Category, get: Get): Promise<Crawl> {
  const found = new Map<string, Listing>()
  const seen = new Set<string>()
  let invalid = 0
  let complete = true
  let problem: string | null = null
  const stop = (why: string) => {
    complete = false
    problem ??= why
  }

  for (const start of shop.start[category] ?? []) {
    let url: string | null = start
    try {
      for (let n = 1; url; n++) {
        if (shop.maxPages && n > shop.maxPages) {
          complete = false
          break
        }
        if (n > MAX_PAGES) {
          stop(`more than ${MAX_PAGES} pages`)
          break
        }
        const page = shop.parse(await get(url, shop.host, shop.headers), url, category)
        const fresh = page.seen.filter((sku) => !seen.has(sku))
        invalid += page.invalid
        if (!page.seen.length) {
          stop(`no listings on ${url}`)
          break
        }
        if (n > 1 && !fresh.length) {
          stop(`repeated page ${url}`)
          break
        }
        for (const sku of page.seen) seen.add(sku)
        for (const l of page.listings) if (!found.has(l.sku)) found.set(l.sku, l)
        if (page.partial) complete = false
        url = page.next
      }
    } catch (e) {
      if (!found.size) throw e
      stop((e as Error).message)
    }
  }
  return { listings: [...found.values()], seen: [...seen], invalid, complete, problem }
}
