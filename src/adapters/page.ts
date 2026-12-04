import type { CheerioAPI } from 'cheerio'
import { toGtin14 } from '../catalog/catalog.ts'
import { isExcluded, parsePrice } from '../shared/money.ts'
import type { Category, Listing, Page, Shop } from '../shared/types.ts'

type Card = {
  sku: string | undefined
  title: string
  href: string | undefined
  price: string | undefined
  inStock: boolean | null
  mpn?: string | undefined
  /** A barcode the category page shows; kept only when its check digit is right. */
  ean?: string | undefined
  image?: string | undefined
}

const tidy = (s: string) => s.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 300)

/** One token with digits, 8+ long, that is not a speed or size such as DDR5-6000. */
const isPartNumber = (s: string) =>
  /^(?=.*\d)[A-Z0-9][A-Z0-9./_#-]{7,39}$/.test(s) && !/^(DDR\d|PC\d|PCIE)/.test(s)

/** Validates the cards an adapter found and turns them into listings. */
export function toPage(
  shop: Pick<Shop, 'id' | 'host' | 'currency' | 'imageHosts'>,
  category: Category,
  pageUrl: string,
  cards: Card[],
  rest: Omit<Page, 'listings' | 'seen' | 'invalid'>,
): Page {
  const listings: Listing[] = []
  let invalid = 0
  for (const c of cards) {
    const title = tidy(c.title)
    if (isExcluded(title)) continue
    const url = c.href && URL.canParse(c.href, pageUrl) ? new URL(c.href, pageUrl) : null
    const price = parsePrice(c.price ?? '')
    const ok = title && url?.protocol === 'https:' && url.host === shop.host &&
      c.sku && /^[\w.-]{1,64}$/.test(c.sku) && (price !== null || !c.inStock)
    if (!ok) {
      invalid++
      continue
    }
    const mpn = [c.mpn, ...title.split(/[,()]/)].map((s) => s?.trim()).find((s) => s && isPartNumber(s))
    const ean = c.ean ? toGtin14(c.ean) : null
    const image = c.image && URL.canParse(c.image, pageUrl) ? new URL(c.image, pageUrl) : null
    const imageOk = image?.protocol === 'https:' && (image.host === shop.host || !!shop.imageHosts?.includes(image.host)) && image.href.length <= 500
    listings.push({
      shop: shop.id, sku: c.sku!, category, title, url: url.origin + url.pathname, price,
      currency: shop.currency, inStock: c.inStock, ...(mpn ? { mpn } : {}), ...(ean ? { ean } : {}), ...(imageOk ? { image: image!.href } : {}),
    })
  }
  return { listings, seen: cards.flatMap((c) => c.sku ?? []), invalid, ...rest }
}

const MAX_ROWS = 120

/**
 * The label and value of each two-cell row (th/td or td/td) in a product page's specification table, and of dt/dd pairs.
 * pair: for pages that lay rows out as elements, a label selector and the selector of its sibling holding the value.
 * Labels lose a trailing colon; empty values, "N/A" and repeated labels are left out; long values are cut short.
 */
export function specRows($: CheerioAPI, scope: string, pair?: { label: string; value: string }): Record<string, string> {
  const out: Record<string, string> = {}
  const text = (e: Parameters<CheerioAPI>[0]) => tidy($(e).text()).replace(/^‎|‎$/g, '').trim()
  const add = (label: string, value: string) => {
    const k = label.replace(/\s*:$/, '').trim()
    if (!k || k.length > 80 || !value || /^(n\/a|-|–|none stated)$/i.test(value) || k in out) return
    if (Object.keys(out).length < MAX_ROWS) out[k] = value.slice(0, 200)
  }
  $(scope).find('tr').each((_, r) => {
    const cells = $(r).children('th,td').toArray()
    if (cells.length === 2) add(text(cells[0]!), text(cells[1]!))
  })
  $(scope).find('dt').each((_, d) => add(text(d), text($(d).next('dd').get(0)!)))
  if (pair) {
    $(scope).find(pair.label).each((_, l) => {
      const v = $(l).siblings(pair.value).get(0)
      if (v) add(text(l), text(v))
    })
  }
  return out
}

/** The specs field of a parseProduct result: left out when the page had no specification rows. */
export const withSpecs = (specs: Record<string, string>): { specs?: Record<string, string> } => (Object.keys(specs).length ? { specs } : {})

/** The link to the page after this one, for shops that use ?page=N (or another name for page). */
export function nextPage(hrefs: (string | undefined)[], pageUrl: string, param = 'page'): string | null {
  const here = new URL(pageUrl)
  const want = String(Number(here.searchParams.get(param) ?? '1') + 1)
  for (const href of hrefs) {
    if (!href || !URL.canParse(href, pageUrl)) continue
    const u = new URL(href, pageUrl)
    if (u.pathname !== here.pathname || u.host !== here.host || u.searchParams.get(param) !== want) continue
    here.search = `?${param}=${want}`
    return here.href
  }
  return null
}
