import type { Category, Listing, Page, Shop } from '../shared/types.ts'
import type { Get } from './fetcher.ts'

const MAX_PAGES = 100

export type Crawl = { listings: Listing[]; seen: string[]; invalid: number; complete: boolean; problem: string | null }

/**
 * Collects a category's pages, whoever reads them: the scraper's fetcher or the browser extension.
 * Each starting point's pages are added in order, numbered from 1.
 */
export function newCrawl(shop: Shop) {
  const found = new Map<string, Listing>()
  const seen = new Set<string>()
  let invalid = 0
  let complete = true
  let problem: string | null = null
  const stop = (why: string) => {
    complete = false
    problem ??= why
  }
  return {
    /** Whether page n may be read at all. */
    allows(n: number): boolean {
      if (shop.maxPages && n > shop.maxPages) {
        complete = false
        return false
      }
      if (n > MAX_PAGES) {
        stop(`more than ${MAX_PAGES} pages`)
        return false
      }
      return true
    },
    /** Adds page n of a starting point; returns the next page to read, or null when this starting point is done. */
    add(page: Page, url: string, n: number): string | null {
      const fresh = page.seen.filter((sku) => !seen.has(sku))
      invalid += page.invalid
      if (!page.seen.length) {
        stop(`no listings on ${url}`)
        return null
      }
      if (n > 1 && !fresh.length) {
        stop(`repeated page ${url}`)
        return null
      }
      for (const sku of page.seen) seen.add(sku)
      for (const l of page.listings) if (!found.has(l.sku)) found.set(l.sku, l)
      if (page.partial) complete = false
      return page.next
    },
    /** A page could not be read; throws if nothing at all has been. */
    fail(e: Error): void {
      if (!found.size) throw e
      stop(e.message)
    },
    result(): Crawl {
      return { listings: [...found.values()], seen: [...seen], invalid, complete, problem }
    },
  }
}

/** Walks a category's pages. Throws only if nothing at all could be read. */
export async function crawl(shop: Shop, category: Category, get: Get): Promise<Crawl> {
  const c = newCrawl(shop)
  for (const start of shop.start[category] ?? []) {
    let url: string | null = start
    try {
      for (let n = 1; url && c.allows(n); n++) {
        url = c.add(shop.parse(await get(url, shop.host, shop.headers), url, category), url, n)
      }
    } catch (e) {
      c.fail(e as Error)
    }
  }
  return c.result()
}
