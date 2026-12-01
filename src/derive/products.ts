import { createHash } from 'node:crypto'
import { toGtin14, type Part } from '../catalog/catalog.ts'
import type { Match } from '../match/matcher.ts'
import type { StoredListing } from '../pipeline/store.ts'
import { isExcluded } from '../shared/money.ts'
import type { Category, Listing } from '../shared/types.ts'
import type { Offer, Point } from './prices.ts'
import { brandOf, flattenSpecs, inScope, titleSpecs, type Specs } from './specs.ts'

export type Product = { id: string; category: Category; name: string; brand: string; specs: Specs; offers: Offer[] }

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16)

/** Two titles may share a barcode only if nothing read from them disagrees. */
function contradicts(a: Specs, b: Specs): boolean {
  return Object.entries(a).some(([k, v]) => v !== null && b[k] !== null && b[k] !== undefined && b[k] !== v)
}

/**
 * Listings the catalogue knows are grouped by part; the rest by barcode; the rest stand alone.
 * shortcut: an unmatched product's id changes if it is matched later, which breaks saved links.
 */
export function buildProducts(
  listings: StoredListing[],
  match: (l: Listing) => Match,
  parts: Part[],
  history: (l: Listing) => Point[],
): Product[] {
  const byId = new Map(parts.map((p) => [p.id, p]))
  const products = new Map<string, Product>()
  const byBarcode = new Map<string, Product>()
  const toOffer = (l: StoredListing): Offer => ({
    shop: l.shop, sku: l.sku, title: l.title, url: l.url, price: l.price, currency: l.currency,
    inStock: l.inStock, lastSeen: l.lastSeen, history: history(l),
  })
  const barcode = (l: Listing) => {
    const gtin = l.ean ? toGtin14(l.ean) : null
    return gtin ? `${l.category}|${gtin}` : null
  }
  const sorted = listings.filter((l) => !isExcluded(l.title))
    .sort((a, b) => (`${a.shop}:${a.sku}` < `${b.shop}:${b.sku}` ? -1 : 1))

  const unmatched: StoredListing[] = []
  for (const l of sorted) {
    const part = byId.get(match(l).partId ?? '')
    if (!part) {
      unmatched.push(l)
      continue
    }
    let p = products.get(part.id)
    if (!p) {
      p = { id: part.id, category: part.category, name: part.name, brand: brandOf(part.brand || part.name), specs: flattenSpecs(part), offers: [] }
      products.set(p.id, p)
    }
    p.offers.push(toOffer(l))
    const code = barcode(l)
    if (code) byBarcode.set(code, p)
  }

  for (const l of unmatched) {
    const specs = titleSpecs(l.category, l.title)
    if (!inScope(l.category, l.title, specs)) continue
    const code = barcode(l)
    const known = code ? byBarcode.get(code) : undefined
    if (known && !contradicts(specs, known.specs)) {
      known.offers.push(toOffer(l))
      continue
    }
    const id = `x-${hash(code && !known ? code : `${l.shop}:${l.sku}`)}`
    const p: Product = { id, category: l.category, name: l.title, brand: brandOf(l.title), specs, offers: [toOffer(l)] }
    products.set(id, p)
    if (code && !known) byBarcode.set(code, p)
  }
  return [...products.values()]
}
