import type { Currency } from './types.ts'

const IRISH_VAT = 0.23
const DAY = 86_400_000

/** What is known about buying from a shop and having it delivered to Ireland. */
export type Delivery = {
  shopVat: number
  /** In the shop's currency, minor units. null: not known, so no estimate. */
  shipping: number | null
  /** The listed price carries the shop's own VAT, to be swapped for Irish VAT. */
  adjustVat: boolean
  shippingHasVat: boolean
  note: string
  source: string
  checked: string
}

/** Converts with the European Central Bank rate for that day, or the last one within 5 days, which covers Easter. */
export function toEur(minor: number, currency: Currency, date: string, rates: Record<string, number>): number | null {
  if (currency === 'EUR') return minor
  const day = date.slice(0, 10)
  const known = Object.keys(rates).filter((d) => d <= day).sort().at(-1)
  if (!known || Date.parse(day) - Date.parse(known) > 5 * DAY) return null
  return Math.round(minor * rates[known]!)
}

export function landed(
  price: number, currency: Currency, date: string, d: Delivery | undefined, rates: Record<string, number>,
): { total: number; lines: [label: string, amount: number][] } | null {
  if (!d || d.shipping === null) return null
  const swap = (n: number) => (n / (1 + d.shopVat)) * (1 + IRISH_VAT)
  const goods = d.adjustVat ? swap(price) : price
  const ship = d.adjustVat && d.shippingHasVat ? swap(d.shipping) : d.shipping
  const listed = toEur(price, currency, date, rates)
  const total = toEur(Math.round(goods + ship), currency, date, rates)
  const shipping = toEur(Math.round(ship), currency, date, rates)
  if (listed === null || total === null || shipping === null) return null
  const lines: [string, number][] = [['Shop price', listed], ['Delivery to Ireland', shipping]]
  const vat = total - listed - shipping
  if (vat) lines.push(['Change to Irish VAT', vat])
  return { total, lines }
}
