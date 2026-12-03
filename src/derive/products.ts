import { createHash } from 'node:crypto'
import { toGtin14, type Part } from '../catalog/catalog.ts'
import type { Match } from '../match/matcher.ts'
import type { StoredListing } from '../pipeline/store.ts'
import { classify, plainText } from '../shared/filters.ts'
import { splTier } from '../shared/spl.ts'
import { isExcluded } from '../shared/money.ts'
import type { Category, Listing } from '../shared/types.ts'
import type { Offer, Point } from './prices.ts'
import { partName } from './naming.ts'
import { brandOf, flattenSpecs, inScope, titleSpecs, type Specs } from './specs.ts'

export type Product = {
  id: string; category: Category; name: string; brand: string; specs: Specs
  /** The options each of the site's filters puts this part in (see shared/filters.ts). */
  filters: Record<string, string[]>
  offers: Offer[]
}

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16)

/** Two titles may share a barcode only if nothing read from them disagrees. */
function contradicts(a: Specs, b: Specs): boolean {
  return Object.entries(a).some(([k, v]) => v !== null && b[k] !== null && b[k] !== undefined && b[k] !== v)
}

/**
 * Listings the catalogue knows are grouped by part; the rest by barcode; the rest stand alone.
 * shortcut: an unmatched product's id changes if it is matched later, which breaks saved links.
 */
const MAKER_LIST_ONLY = new Set<Category>(['psu', 'ram', 'storage'])
const SCOPED = new Set<Category>(['cpu', 'gpu', 'ram', 'motherboard', 'storage'])
const scopeOf = new Map<string, boolean>()
function inCurrentScope(part: Part): boolean {
  if (!SCOPED.has(part.category)) return true
  let ok = scopeOf.get(part.id)
  if (ok === undefined) scopeOf.set(part.id, (ok = inScope(part.category, part.name, flattenSpecs(part))))
  return ok
}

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
    // The owner tracks only current generations, so catalogue parts face the same scope as shop titles.
    if (!inCurrentScope(part)) continue
    let p = products.get(part.id)
    if (!p) {
      p = { id: part.id, category: part.category, name: part.name, brand: brandOf(part.brand || part.name), specs: flattenSpecs(part), filters: {}, offers: [] }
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
    const p: Product = { id, category: l.category, name: l.title, brand: brandOf(l.title), specs, filters: {}, offers: [toOffer(l)] }
    products.set(id, p)
    if (code && !known) byBarcode.set(code, p)
  }
  for (const p of products.values()) {
    const texts = [p.name, ...p.offers.map((o) => o.title)].map(plainText)
    const { choices, numbers } = classify(p.category, { specs: p.specs, texts })
    // The owner tracks supplies, memory and drives from the makers on the list only; the rest (budget brands, NAS memory,
    // UPS units, server and OEM spares) are left out.
    if (MAKER_LIST_ONLY.has(p.category) && !choices.brand) {
      products.delete(p.id)
      continue
    }
    if (p.category === 'psu') {
      const tier = splTier(choices.brand?.[0] ?? null, texts, typeof p.specs.wattage === 'number' ? p.specs.wattage : null)
      if (tier) {
        choices.tier = [tier]
        p.specs.splTier = tier
      }
    }
    p.filters = choices
    // Numbers read from titles fill only what the catalogue left blank.
    for (const [key, n] of Object.entries(numbers)) if (typeof p.specs[key] !== 'number') p.specs[key] = n
    const brand = choices.brand?.[0]
    if (brand && brand !== 'Other') p.brand = brand
    p.name = partName(p.category, p.brand, p.name, p.specs, choices)
  }
  fillGpuTdp([...products.values()])
  return [...products.values()]
}

/** Cards without a TDP take the middle figure of the catalogue's cards with the same chip, so the TDP slider finds them. */
export function fillGpuTdp(products: Product[]): void {
  const gpus = products.filter((p) => p.category === 'gpu')
  const byChip = new Map<string, number[]>()
  for (const p of gpus) {
    const { chipset, tdp } = p.specs
    if (typeof chipset === 'string' && typeof tdp === 'number') byChip.set(chipset, [...(byChip.get(chipset) ?? []), tdp])
  }
  for (const p of gpus) {
    const known = typeof p.specs.chipset === 'string' ? byChip.get(p.specs.chipset)?.sort((a, b) => a - b) : undefined
    if (typeof p.specs.tdp !== 'number' && known?.length) p.specs.tdp = known[Math.floor(known.length / 2)]!
  }
}
