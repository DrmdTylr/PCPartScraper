export type Category = 'cpu' | 'motherboard' | 'ram' | 'storage' | 'gpu' | 'psu' | 'cooler' | 'case'
/** CPU coolers and cases came last (T-144), so they follow the first six. */
export const CATEGORIES: readonly Category[] = ['cpu', 'motherboard', 'ram', 'storage', 'gpu', 'psu', 'cooler', 'case']
export type Currency = 'GBP' | 'EUR'

/** price is in integer pence/cents including the shop's VAT; null means no price shown. */
export type Listing = {
  shop: string
  sku: string
  category: Category
  title: string
  url: string
  price: number | null
  currency: Currency
  inStock: boolean | null
  mpn?: string
  ean?: string
  /** The shop's picture of the part, linked, not copied. */
  image?: string
}

/** partial: the shop offers more listings than this page can reach. */
/** seen: every sku shown, including unreadable and excluded ones. */
export type Page = { listings: Listing[]; seen: string[]; invalid: number; next: string | null; partial?: boolean }

export type Shop = {
  id: string
  name: string
  country: 'GB' | 'IE' | 'DE'
  host: string
  /** Other hosts the shop serves its pictures from. */
  imageHosts?: string[]
  currency: Currency
  vat: number
  start: Partial<Record<Category, string[]>>
  /** Pages to read per starting point, for shops whose lists run on far past the useful parts. */
  maxPages?: number
  /** Sent with page requests, for example a currency preference. */
  headers?: Record<string, string>
  /** Read only through the browser extension (the shop refuses the scraper): the scheduled run skips it. */
  capture?: true
  /** Read and stored, but left out of the published site until the owner has checked what a visit read. */
  held?: true
  parse(html: string, url: string, category: Category): Page
  /** Identifiers from one product page, and its specification table as the shop words it. */
  parseProduct?(html: string): ProductDetail
}

/** specs: the page's specification rows, label to value, as the shop words them (derive/shop-specs.ts reads them). */
export type ProductDetail = { mpn?: string; ean?: string; specs?: Record<string, string> }
