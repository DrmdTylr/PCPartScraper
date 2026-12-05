import type { Category } from '../shared/types.ts'
import type { Product } from './products.ts'

/**
 * Versions of one family that read alike but are different parts (T-090): Corsair's B and E revisions of a kit differ in
 * voltage, its Z kits are AMD EXPO, a WD Blue spins at 5400 or 7200 RPM. Each reader gives the fact one way for a
 * product (or null), from what most of its shop titles say.
 */
type Reader = { categories: Category[]; read: (p: Product, titles: string[]) => string | null }

/** The value most titles that state one give, or null when none does. */
function mostSaid(titles: string[], pattern: RegExp, write: (m: RegExpMatchArray) => string): string | null {
  const counts = new Map<string, number>()
  for (const t of titles) {
    const m = t.match(pattern)
    if (m) counts.set(write(m), (counts.get(write(m)) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}
/** The word when at least half the titles say it. */
const halfSay = (titles: string[], pattern: RegExp, word: string) =>
  titles.filter((t) => pattern.test(t)).length * 2 >= titles.length ? word : null

/** Corsair writes an AMD kit with Z before the latency (CMK32GX5M2E6000Z36) or as its revision (CMH32GX4M2Z3200C16). */
const CORSAIR = /\bCM[A-Z]\d+GX[45]M\d([A-Z])\d{4}([A-Z])\d{2}/
/** G.Skill's DDR4 Trident Z RGB for AMD ends in X (F4-3200C16D-32GTZRX). */
const GSKILL = /\bF4\d+C\d+D\d+(GTZRX?)\b/

const READERS: Reader[] = [
  {
    categories: ['ram'],
    read: (p, titles) => {
      const word = /ddr4/i.test(p.name) ? 'AMD' : 'EXPO'
      const codes = titles.map((t) => t.toUpperCase().replace(/-/g, '')).flatMap((t) => {
        const c = t.match(CORSAIR)
        if (c) return [c[1] === 'Z' || c[2] === 'Z']
        const g = t.match(GSKILL)
        return g ? [g[1] === 'GTZRX'] : []
      })
      if (codes.length) return codes.filter(Boolean).length * 2 > codes.length ? word : null
      return halfSay(titles, /\bexpo\b|\bamd ryzen\b/i, word)
    },
  },
  { categories: ['ram'], read: (_, titles) => halfSay(titles, /\brgb\b/i, 'RGB') },
  { categories: ['gpu'], read: (_, titles) => halfSay(titles, /\boc\b|\bO\d{1,2}G\b/i, 'OC') },
  { categories: ['gpu'], read: (_, titles) => mostSaid(titles, /\bedition (\d+)\b/i, (m) => `Edition ${m[1]}`) },
  { categories: ['gpu'], read: (_, titles) => mostSaid(titles, /\b(\d{2,3}) ?mm fans?\b/i, (m) => `${m[1]}mm Fans`) },
  { categories: ['storage'], read: (_, titles) => mostSaid(titles, /\b([23])[.,]5 ?(?:"|”|''|-?inch\b|in\b|zoll\b)/i, (m) => `${m[1]}.5"`) },
  {
    categories: ['storage'],
    read: (p, titles) => (typeof p.specs.rpm === 'number' ? `${p.specs.rpm} RPM` : mostSaid(titles, /\b(\d{4,5}) ?rpm\b/i, (m) => `${m[1]} RPM`)),
  },
  { categories: ['ram'], read: (_, titles) => mostSaid(titles, /\b(1\.\d{1,3}) ?v\b/i, (m) => `${Number(m[1])}V`) },
  { categories: ['ram'], read: (_, titles) => mostSaid(titles, /\bCL?(\d{2}-\d{2}-\d{2}-\d{2,3})\b/i, (m) => `CL${m[1]}`) },
]

/**
 * Gives each version in a group of same-label versions the first fact that tells it from the others, and the next for
 * those still alike. Versions nothing tells apart keep one label: one part listed twice, for the caller to join.
 */
export function tellApart(group: Product[]): void {
  const titles = new Map(group.map((p) => [p, p.offers.map((o) => o.title)]))
  const withWord = (label: string, v: string | null) => !v || label.toLowerCase().split(' ').includes(v.toLowerCase()) ? label
    : label === 'Standard' ? v : v === 'RGB' ? `RGB ${label}` : `${label} ${v}`
  const split = (ps: Product[], from: number): void => {
    for (let i = from; i < READERS.length; i++) {
      const r = READERS[i]!
      if (!r.categories.includes(ps[0]!.category)) continue
      const next = new Map(ps.map((p) => [p, withWord(p.version!, r.read(p, titles.get(p)!))]))
      // A reader counts only where it makes the labels differ: a word one label already has tells nothing.
      if (new Set(next.values()).size < 2) continue
      const same = new Map<string, Product[]>()
      for (const p of ps) {
        p.version = next.get(p)!
        same.set(p.version, [...(same.get(p.version) ?? []), p])
      }
      for (const alike of same.values()) if (alike.length > 1) split(alike, i + 1)
      return
    }
  }
  if (group.length > 1) split(group, 0)
}
