/** Reads a displayed price into integer minor units. Handles 1.299,00 and 1,299.00. */
export function parsePrice(text: string): number | null {
  if ((text.match(/[€£]/g) ?? []).length > 1) return null
  const raw = text.match(/(?<![\d.,])(?:\d{1,3}(?:[\s.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?![.,]?\d)/)?.[0].replace(/\s/g, '')
  if (!raw) return null
  const cents = raw.match(/[.,](\d{1,2})$/)
  const whole = (cents ? raw.slice(0, cents.index) : raw).replace(/[.,]/g, '')
  const minor = Number(whole) * 100 + Number((cents?.[1] ?? '0').padEnd(2, '0'))
  return minor > 0 ? minor : null
}

const EXCLUDED =
  /\bbundle|\bb[ -](ware|grade)\b|refurb|delidded|generalüberholt|pre-?owned|ex-?display|rückläufer|\bwie neu\b|\bgrade [a-c]\b|\bsecond[ -]hand\b|recondition|renewed|\bused\b|gebraucht|\bopen[ -]box\b|aufr(ü|ue)st|so-?dimm|\blaptop\b|\bnotebook\b|\b(?:graphics card|processor)\b.*\bwith\b.*\bmotherboard\b/i

export const isExcluded = (title: string): boolean => EXCLUDED.test(title)
