import { best, isStale } from '../derive/prices.ts'
import type { IndexOffer, IndexProduct, Manifest } from '../publish/bundle.ts'
import { landed, toEur } from '../shared/landed.ts'

export type Basis = 'shop' | 'landed'
export type Row = {
  id: string
  product: IndexProduct
  best: IndexOffer | null
  /** Euro cents on the chosen basis; null when nothing current can be priced. */
  price: number | null
  /** Euro cents per GB of RAM or per TB of storage. */
  perUnit: number | null
  /** Offers seen in the last 24 hours. Only these have drops and lows. */
  current: IndexOffer[]
  /** Shops with a current price, in stock or not. */
  shops: string[]
  countries: string[]
  low: boolean
  search: string
}

export function priceOf(o: Pick<IndexOffer, 'price' | 'currency' | 'shop' | 'lastSeen'>, m: Manifest, basis: Basis): number | null {
  if (o.price === null) return null
  if (basis === 'shop') return toEur(o.price, o.currency, o.lastSeen, m.rates)
  return landed(o.price, o.currency, o.lastSeen, m.delivery[o.shop], m.rates)?.total ?? null
}

export function toRows(products: IndexProduct[], m: Manifest, basis: Basis, now: number): Row[] {
  const country = new Map(m.shops.map((s) => [s.id, s.country]))
  return products.map((p) => {
    const win = best(
      p.offers.map((o) => ({ ...o, title: '', history: [] })), (_price, _currency, o) => priceOf(o, m, basis), now,
    )
    const offer = win ? (p.offers.find((o) => o.shop === win.shop && o.sku === win.sku) ?? null) : null
    const price = offer ? priceOf(offer, m, basis) : null
    const capacity = p.specs.capacity
    const unit = typeof capacity === 'number' && capacity > 0 ? (p.category === 'storage' ? capacity / 1000 : p.category === 'ram' ? capacity : null) : null
    const current = p.offers.filter((o) => !isStale(o, now))
    const shops = [...new Set(current.map((o) => o.shop))]
    return {
      id: p.id, product: p, best: offer, price, current,
      perUnit: price !== null && unit ? Math.round(price / unit) : null,
      shops, countries: [...new Set(shops.flatMap((s) => country.get(s) ?? []))],
      low: current.some((o) => o.low !== null),
      search: `${p.name} ${p.brand}`.toLowerCase(),
    }
  })
}
