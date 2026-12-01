export type Category = 'cpu' | 'motherboard' | 'ram' | 'storage' | 'gpu' | 'psu'
export const CATEGORIES: readonly Category[] = ['cpu', 'motherboard', 'ram', 'storage', 'gpu', 'psu']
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
}

export type Page = { listings: Listing[]; invalid: number; next: string | null }

export type Shop = {
  id: string
  name: string
  country: 'GB' | 'IE' | 'DE'
  host: string
  currency: Currency
  vat: number
  start: Partial<Record<Category, string[]>>
  parse(html: string, url: string, category: Category): Page
}
