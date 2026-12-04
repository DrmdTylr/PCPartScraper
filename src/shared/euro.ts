import type { Currency } from './types.ts'

const DAY = 86_400_000

/** Converts with the European Central Bank rate for that day, or the last one within 5 days, which covers Easter. */
export function toEur(minor: number, currency: Currency, date: string, rates: Record<string, number>): number | null {
  if (currency === 'EUR') return minor
  const day = date.slice(0, 10)
  const known = Object.keys(rates).filter((d) => d <= day).sort().at(-1)
  if (!known || Date.parse(day) - Date.parse(known) > 5 * DAY) return null
  return Math.round(minor * rates[known]!)
}
