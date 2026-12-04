import table from './spl-tiers.json' with { type: 'json' }

/**
 * A PSU's tier on SPL's PSU Tier List (psutierlist.org), from the table scripts/spl-tiers.mjs keeps.
 * A tier is given only when the maker, every naming part of a series and the wattage fit, and every row that fits
 * agrees; otherwise none. Never a guess.
 */
export type SplUnit = { brand: string; brands: string[]; lineup: string; sub: string; sub2: string; watts: string; tier: string; raw: string }
export const SPL = { revision: table.revision.split(' ')[0]!, units: table.units as SplUnit[] }
export const TIERS = ['A', 'B', 'C', 'D', 'E', 'F']
/** The sheet's own tier, sub-tier kept (A+, B-); the sheet's footnote star dropped. */
const subTier = (u: SplUnit) => (/^[A-F][+-]?/.exec(u.raw ?? '')?.[0] ?? u.tier)

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/**
 * Words that only tell versions apart: a year, a label colour, an efficiency grade, "Gen 2". A title may leave them out;
 * one that names a generation the row lacks is still turned away (GENERATIONS).
 */
const OPTIONAL = /^((19|20)\d\d|v\d|gen|[1-9]|black|white|gold|platinum|titanium|bronze|silver|80\+|-|–|\w+-label|grey label|gray label|label)$/

/**
 * A naming part as a pattern. "RM-x" is how the sheet writes a series whose models put the wattage in the middle
 * ("RM850x"), so a letters-dash-letters word becomes letters, wattage, letters.
 */
function wordPattern(word: string): string {
  const m = word.match(/^([a-z]+)-([a-z]+)$/)
  if (m) return `${m[1]}\\s?-?\\d{3,4}\\s?${m[2]}`
  return escape(word)
}
function partPattern(part: string): RegExp | null {
  const words = part.toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[\s/]+/).filter(Boolean)
  if (!words.length) return null
  // A wattage with letters after it belongs to another series: plain "RM" is RM850, not RM850x (that is "RM-x").
  // A part ending in a number is not the start of a longer one: "12" is not the 12 of 1200W.
  const end = /\d$/.test(words.at(-1)!) ? '(?!\\d)' : ''
  return new RegExp(`(?<![a-z0-9])${words.map(wordPattern).join('[\\s-]*')}(?![a-z])${end}(?!-?\\d{3,4}[a-z])`)
}
/** The sheet's wattage column: "650/750/850W", "550-850W", "<=550W", "X50W" (any size ending 50), or empty for all. */
function wattsFit(watts: string, w: number | null): boolean {
  const s = watts.replace(/\s|w|exc\..*/gi, '')
  if (!s || w === null) return true
  const below = s.match(/^<=(\d+)/)
  if (below) return w <= Number(below[1])
  const range = s.match(/^(\d+)-(\d+)$/)
  if (range) return w >= Number(range[1]) && w <= Number(range[2])
  const pattern = s.match(/^x(\d\d)/i)
  if (pattern) return w % 100 === Number(pattern[1])
  const list = s.split('/').map(Number).filter((n) => n > 0)
  return !list.length || list.includes(w)
}

/** Efficiency grades and generation marks: a title that names one the row lacks is a different unit. */
const GRADES = /(?<![a-z])(bronze|silver|gold|platinum|plat\.|titanium)(?![a-z])/g
const GENERATIONS = /(?<![a-z0-9])(ii|iii|iv|v[2-9]|gen ?[2-9]|mk ?[2-9])(?![a-z0-9])/g
const found = (re: RegExp, text: string) => new Set([...text.matchAll(re)].map((m) => m[1]!.replace('plat.', 'platinum').replace(' ', '')))

type Prepared = { unit: SplUnit; brands: string[][]; must: RegExp[]; near: boolean[]; may: RegExp[]; grades: Set<string>; generations: Set<string> }

/** How far past the series name its short naming parts may be ("Pure Power" then "13 M"). */
const NEAR = 30
/** A part this short ("12", "M", "13 M", "FM") is found all over titles, so it counts only next to the series name. */
const SHORT = /^(\d{1,2}|[a-z]{1,2}|\d{1,2} [a-z]{1,2})$/
/**
 * Every required part is in the text, and the short ones just after the series name in one title. Read anywhere, the
 * "12" of "1x 12-Pin" and the M of "13 M" would make a Pure Power 13 M a Pure Power 12 M.
 */
function namedIn(p: Prepared, texts: string[], text: string): boolean {
  if (!p.must.every((re) => re.test(text))) return false
  if (!p.near.some(Boolean)) return true
  const all = new RegExp(p.must[0]!.source, 'g')
  return texts.some((t) => [...t.matchAll(all)].some((m) => {
    const after = t.slice(m.index, m.index + m[0].length + NEAR)
    return p.must.every((re, i) => !p.near[i] || re.test(after))
  }))
}
let prepared: Prepared[] | null = null
function prepare(): Prepared[] {
  return (prepared ??= SPL.units.map((unit) => {
    const must: RegExp[] = []
    const near: boolean[] = []
    const may: RegExp[] = []
    for (const part of [unit.lineup, unit.sub, unit.sub2]) {
      // A part like "2018 / v2" is optional as a whole; the lineup itself always counts.
      const words = part.toLowerCase().replace(/\([^)]*\)/g, ' ').split(/\s*\/\s*|\s+/).filter(Boolean)
      const re = partPattern(part)
      if (!re) continue
      if (part !== unit.lineup && words.every((w) => OPTIONAL.test(w))) may.push(re)
      else {
        must.push(re)
        near.push(part !== unit.lineup && SHORT.test(part.trim().toLowerCase()))
      }
    }
    const named = [unit.lineup, unit.sub, unit.sub2].join(' ').toLowerCase()
    return { unit, brands: unit.brands.map(words), must, near, may, grades: found(GRADES, named), generations: found(GENERATIONS, named) }
  }))
}

/** A maker name as words, without case or punctuation: "be quiet!" is be, quiet. */
const words = (name: string) => name.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean)
/**
 * The filters and the sheet name some makers differently: 1STPLAYER and "1st Player", FSP Group and "FSP", ADATA and
 * "ADATA XPG". Names fit when they are the same letters, or one is the other's first words.
 */
function makerFits(sheet: string[], maker: string[]): boolean {
  if (sheet.join('') === maker.join('')) return true
  const [short, long] = sheet.length < maker.length ? [sheet, maker] : [maker, sheet]
  return short.every((w, i) => w === long[i])
}

/**
 * The series of the maker's (as the sheet names them: Focus, Core, Pure Power) that the texts name. Two products that
 * each name one, but not the same one, are different supplies, though they share a code such as GX-850.
 */
export function seriesNamed(brand: string | null, texts: string[]): Set<string> {
  const out = new Set<string>()
  if (!brand) return out
  const maker = words(brand)
  const text = texts.join(' | ')
  for (const p of prepare()) {
    if (p.brands.some((b) => makerFits(b, maker)) && p.must[0]?.test(text)) out.add(p.unit.lineup.toLowerCase())
  }
  return out
}

/**
 * The tier with its sub-tier (A+, B-), for the part's badge; the filter uses its letter. Rows that fit but differ only
 * in sub-tier give the plain letter.
 * brand: the maker the PSU filters found; texts: lower-case name and titles; wattage in W.
 */
export function splTier(brand: string | null, texts: string[], wattage: number | null): string | null {
  if (!brand) return null
  const maker = words(brand)
  const text = texts.join(' | ')
  const grades = found(GRADES, text)
  const generations = found(GENERATIONS, text)
  let best = -1
  let tiers = new Set<string>()
  for (const p of prepare()) {
    if (!p.brands.some((b) => makerFits(b, maker)) || !wattsFit(p.unit.watts, wattage) || !namedIn(p, texts, text)) continue
    if (p.grades.size && grades.size && ![...p.grades].some((g) => grades.has(g))) continue
    if ([...generations].some((g) => !p.generations.has(g))) continue
    // More naming parts matched, and optional ones present, make a closer fit.
    const score = p.must.length * 2 + p.may.filter((re) => re.test(text)).length
    if (score > best) {
      best = score
      tiers = new Set([subTier(p.unit)])
    } else if (score === best) tiers.add(subTier(p.unit))
  }
  if (tiers.size === 1) return [...tiers][0]!
  const letters = new Set([...tiers].map((t) => t[0]!))
  return letters.size === 1 ? [...letters][0]! : null
}
