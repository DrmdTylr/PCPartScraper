import table from './spl-tiers.json' with { type: 'json' }

/**
 * A PSU's tier on the SPL PSU Tier List (Cultists Network, CC BY-NC-SA 4.0), from the table scripts/spl-tiers.mjs keeps.
 * A tier is given only when the maker, every naming part of a series and the wattage fit, and every row that fits
 * agrees; otherwise none. Never a guess.
 */
export type SplUnit = { brand: string; lineup: string; sub: string; sub2: string; watts: string; tier: string }
export const SPL = { revision: table.revision.split(' ')[0]!, units: table.units as SplUnit[] }
export const TIERS = ['A', 'B', 'C', 'D', 'E', 'F']

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Words that only tell versions apart: a year, a label colour, an efficiency grade. A title may leave them out. */
const OPTIONAL = /^((19|20)\d\d|v\d|black|white|gold|platinum|titanium|bronze|silver|80\+|-|–|\w+-label|grey label|gray label|label)$/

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
  return new RegExp(`(?<![a-z0-9])${words.map(wordPattern).join('[\\s-]*')}(?![a-z])`)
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

type Prepared = { unit: SplUnit; brand: string; must: RegExp[]; may: RegExp[]; grades: Set<string>; generations: Set<string> }
let prepared: Prepared[] | null = null
function prepare(): Prepared[] {
  return (prepared ??= SPL.units.map((unit) => {
    const must: RegExp[] = []
    const may: RegExp[] = []
    for (const part of [unit.lineup, unit.sub, unit.sub2]) {
      // A part like "2018 / v2" is optional as a whole; the lineup itself always counts.
      const words = part.toLowerCase().replace(/\([^)]*\)/g, ' ').split(/\s*\/\s*|\s+/).filter(Boolean)
      const re = partPattern(part)
      if (!re) continue
      if (part !== unit.lineup && words.every((w) => OPTIONAL.test(w))) may.push(re)
      else must.push(re)
    }
    const named = [unit.lineup, unit.sub, unit.sub2].join(' ').toLowerCase()
    return { unit, brand: unit.brand.toLowerCase(), must, may, grades: found(GRADES, named), generations: found(GENERATIONS, named) }
  }))
}

/** brand: the maker the PSU filters found; texts: lower-case name and titles; wattage in W. */
export function splTier(brand: string | null, texts: string[], wattage: number | null): string | null {
  if (!brand) return null
  const maker = brand.toLowerCase()
  const text = texts.join(' | ')
  const grades = found(GRADES, text)
  const generations = found(GENERATIONS, text)
  let best = -1
  let tiers = new Set<string>()
  for (const p of prepare()) {
    if (p.brand !== maker || !wattsFit(p.unit.watts, wattage) || !p.must.every((re) => re.test(text))) continue
    if (p.grades.size && grades.size && ![...p.grades].some((g) => grades.has(g))) continue
    if ([...generations].some((g) => !p.generations.has(g))) continue
    // More naming parts matched, and optional ones present, make a closer fit.
    const score = p.must.length * 2 + p.may.filter((re) => re.test(text)).length
    if (score > best) {
      best = score
      tiers = new Set([p.unit.tier])
    } else if (score === best) tiers.add(p.unit.tier)
  }
  return tiers.size === 1 ? [...tiers][0]! : null
}
