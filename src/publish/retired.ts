// Sold-out products stay on the site (T-337): a listing the shop no longer shows is published out of stock, with a last
// history point just after it was last seen, so its product and price history stay. When the same shop still lists the
// product under another number, the retired offer is dropped instead of showing the shop twice.
import type { Product } from '../derive/products.ts'

/** `retired` holds `shop|sku` keys of the retired listings among the products' offers. */
export function keepRetired(products: Product[], retired: Set<string>): Product[] {
  if (!retired.size) return products
  return products.map((p) => {
    const gone = (o: Product['offers'][number]) => retired.has(`${o.shop}|${o.sku}`)
    if (!p.offers.some(gone)) return p
    const liveShops = new Set(p.offers.filter((o) => !gone(o)).map((o) => o.shop))
    const offers = p.offers.filter((o) => !gone(o) || !liveShops.has(o.shop)).map((o) => {
      if (!gone(o)) return o
      const after = new Date(Date.parse(o.lastSeen) + 1).toISOString()
      return { ...o, inStock: false, history: [...o.history, { at: after, price: o.price, inStock: false }] }
    })
    return { ...p, offers }
  })
}
