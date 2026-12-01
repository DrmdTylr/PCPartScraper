/** Reads a displayed price into integer minor units. Handles 1.299,00 and 1,299.00. */
export function parsePrice(text: string): number | null {
  const raw = text.match(/\d[\d.,\s]*/)?.[0].replace(/\s/g, '').replace(/[.,]+$/, '')
  if (!raw) return null
  const cents = raw.match(/[.,](\d{1,2})$/)
  const whole = (cents ? raw.slice(0, cents.index) : raw).replace(/[.,]/g, '')
  const minor = Number(whole) * 100 + Number((cents?.[1] ?? '0').padEnd(2, '0'))
  return minor > 0 ? minor : null
}

const EXCLUDED =
  /\bbundle|\bb[ -](ware|grade)\b|refurb|delidded|recondition|renewed|\bused\b|gebraucht|\bopen[ -]box\b|aufr(ü|ue)st|so-?dimm|\blaptop\b|\bnotebook\b/i

export const isExcluded = (title: string): boolean => EXCLUDED.test(title)
