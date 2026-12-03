import { createHash } from 'node:crypto'
import type { Category } from '../shared/types.ts'

/** Categories whose versions are grouped; the owner started with supplies (more once the grouping has been checked). */
const GROUPED = new Set<Category>(['psu'])

/** Words in a model that tell versions of one supply apart (RM750x SHIFT White, RM750x 2021) rather than name it. */
const VERSION_WORD = /^(?:(?:19|20)\d\d|black|white|snow|ice|pink|grey|gray|silver|schwarz|wei(?:ß|ss)|shift|side|interface|v\d|ii|iii|iv|atx|3\.\d|pcie|5\.\d|new|rev\.?)$/i
const COLOUR_WORD = /^(?:black|white|snow|ice|pink|grey|gray|silver|schwarz|wei(?:ß|ss))$/i

type Member = {
  category: Category; brand: string; specs: Record<string, unknown>; filters: Record<string, string[]>; model?: string
  family?: string; familyCore?: string; version?: string; offers?: { shop: string }[]
}

/**
 * A model as the words that name the supply, written one way: split at hyphens (GX-850-V2), without the wattage
 * (GX-750 is GX, RM750x is RMx, "X Mighty 2000" is X Mighty), without stray marks left by naming (".1" of "ATX 3.1-"),
 * and each word once (TUF Gaming Gaming). A lone letter left from a wattage ("1000G") goes when other words remain.
 */
function modelWords(model: string, wattage: number): string[] {
  const watts = new RegExp(`(?<!\\d)${wattage}(?!\\d)`)
  const out: string[] = []
  const words = model.split(/[\s-]+/).filter(Boolean)
  for (const word of words) {
    const left = word.replace(watts, '')
    if (!left || /^\W/.test(left) || (left !== word && /^[a-z]$/i.test(left) && words.length > 1)) continue
    if (!out.some((w) => w.toLowerCase() === left.toLowerCase())) out.push(left)
  }
  return out
}

/**
 * Ties the versions of one supply together: the same maker, wattage and core model (the model words left once version
 * words are taken out). Each version stays its own product with its own prices; it gains a family id, the core model to
 * name the family by, and a version label from its version words and any year in its catalogue name or shop title.
 * A family needs two or more versions.
 */
export function assignFamilies<T extends Member>(products: T[], sourceOf: (p: T) => string): void {
  const groups = new Map<string, T[]>()
  for (const p of products) {
    const wattage = p.specs.wattage
    if (!GROUPED.has(p.category) || !p.model || typeof wattage !== 'number') continue
    const key = modelWords(p.model, wattage).filter((w) => !VERSION_WORD.test(w)).join(' ').toLowerCase()
    if (!key) continue
    const id = [p.category, p.brand.toLowerCase(), wattage, key].join('|')
    groups.set(id, [...(groups.get(id) ?? []), p])
  }
  /** A model less its version words, as the shop wrote it (with the wattage: RM750x). */
  const named = (p: T) => p.model!.split(' ').filter((w) => !VERSION_WORD.test(w))
  for (const [key, members] of groups) {
    if (members.length < 2) continue
    // A version that only says 80+ ("80 Plus White") has the grade the family's other versions share.
    const grades = new Set(members.flatMap((m) => m.filters.efficiency ?? []).filter((g) => g !== '80+'))
    if (grades.size === 1) {
      for (const m of members) if (m.filters.efficiency?.join() === '80+') m.filters.efficiency = [...grades]
    }
    // A shop that sells a supply black and white often marks only the white one ("- White"): the other is black.
    const plain = (m: T) => !m.filters.colour?.some((c) => c !== 'RGB')
    const whiteAt = new Set(members.filter((m) => m.filters.colour?.includes('White')).flatMap((m) => m.offers?.map((o) => o.shop) ?? []))
    for (const m of members) if (plain(m) && m.offers?.some((o) => whiteAt.has(o.shop))) m.filters.colour = ['Black', ...(m.filters.colour ?? [])]
    const id = createHash('sha256').update(key).digest('hex').slice(0, 12)
    // Facts that differ between the versions go in the label too (CX550 Bronze and CX550 Silver); not stated is no difference.
    // Colour is the plain colour only: lighting (RGB) is not what tells a black supply from a white one.
    const fact = (p: T, k: string) => (k === 'colour' ? p.filters[k]?.filter((c) => c !== 'RGB') : p.filters[k])?.join('/') || undefined
    const differ = ['efficiency', 'modular', 'colour'].filter((k) => new Set(members.flatMap((m) => fact(m, k) ?? [])).size > 1)
    // The family is named by its plainest version: "TUF Gaming", not "TUF Gaming Gaming" or "TUF Gaming 1000G".
    const core = members.map(named).reduce((a, b) => (b.length < a.length ? b : a)).join(' ')
    // A year tells versions apart only when the family has several (CX 2023 and 2026); one alone (a catalogue's
    // "(2024)") would split it from the same supply written without it.
    const yearOf = (p: T) => [...sourceOf(p).matchAll(/(?<![\d.])(?:19|20)\d\d(?![\d.,]|\s?w\b)/gi)].map((m) => m[0]).find((y) => Number(y) !== p.specs.wattage)
    const years = new Set(members.flatMap((m) => yearOf(m) ?? []))
    for (const p of members) {
      const wattage = p.specs.wattage as number
      const words = modelWords(p.model!, wattage).filter((w) => VERSION_WORD.test(w) && !/^(?:(?:19|20)\d\d|black|schwarz)$/i.test(w))
      const year = years.size > 1 ? yearOf(p) : undefined
      p.family = id
      p.familyCore = core
      // A colour the name already gives (White, Snow) is not said twice.
      const facts = differ.filter((k) => k !== 'colour' || !words.some((w) => COLOUR_WORD.test(w)))
        .map((k) => fact(p, k)).map((v) => (v === 'Full' ? 'Fully Modular' : v))
      // Colour words read one way (WHITE and white are White).
      p.version = [year, ...words.map((w) => (COLOUR_WORD.test(w) ? w[0]!.toUpperCase() + w.slice(1).toLowerCase() : w)).map((w) => (/^3\.\d$/.test(w) && !words.some((x) => /^atx$/i.test(x)) ? `ATX ${w}` : w)), ...facts].filter(Boolean).join(' ') || 'Standard'
    }
  }
}
