import { normaliseMpn, toGtin14, type Part } from '../catalog/catalog.ts'
import { isExcluded } from '../shared/money.ts'
import type { Category, Listing } from '../shared/types.ts'

export type Match = {
  partId: string | null
  how: 'override' | 'shopId' | 'ean' | 'mpn' | 'model' | 'none' | 'conflict'
}

const num = (v: unknown): number | null => (typeof v === 'number' && v > 0 ? v : null)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const plain = (s: string) => s.replace(/[™®©]/g, '').replace(/\s+/g, ' ')
const ACCESSORY = /water ?block|backplate|riser|bracket|halterung|wasserkühl(er|block)|adapter/i

const CPU = /\b(ryzen (?:ai )?[3579]|ryzen threadripper|core (?:ultra )?i?[3579]|athlon|pentium|celeron)[ -]+((?:pro )?[a-z]?\d{3,5}(?:x3d|[a-z]{0,2})\b(?: plus\b)?)/i
function cpuKey(title: string): string | null {
  const m = plain(title).match(CPU)
  if (!m) return null
  return `${m[1]} ${m[2]}${/anniversary/i.test(title) ? ' anniversary' : ''}`.toLowerCase()
}
function cpuPackaging(title: string): 'mpk' | 'tray' | 'boxed' | null {
  if (/\bmpk\b|multipack/i.test(title)) return 'mpk'
  if (/\btray\b|\boem\b/i.test(title)) return 'tray'
  return /\bboxed\b|\bbox\b|\bretail\b|\bwof\b/i.test(title) ? 'boxed' : null
}
function partPackaging(part: Part): string | null {
  const p = str((part.specs.specifications as { packaging?: unknown } | undefined)?.packaging)
  return p === 'Boxed' ? 'boxed' : /tray/i.test(p) ? 'tray' : null
}

function gpuKey(s: string): string | null {
  const m = s.match(/\b(rtx|rx|arc)[ -]?([ab]?\d{3,4})[ -]?(ti[ -]?super|ti|super|xtx|xt|gre)?(?![a-z])/i)
  return m ? `${m[1]} ${m[2]} ${(m[3] ?? '').replace(/[ -]/g, '')}`.trim().toLowerCase() : null
}
function boardKey(s: string): string | null {
  return s.match(/\b([ABHQWXZ]\d{3}E?)(?![0-9])/)?.[1] ?? null
}
/** The largest "N GB", which is the total: "32GB (2x16GB)". */
function gigabytes(s: string): number | null {
  const all = [...s.matchAll(/(?<![\dx.])(\d{1,4})\s?GB?\b/gi)].map((m) => Number(m[1]))
  return all.length ? Math.max(...all) : null
}
function driveSize(s: string): number | null {
  const m = s.match(/\b(\d{1,4}(?:[.,]\d{1,2})?)\s?(TB|GB)\b/i)
  return m ? Number(m[1]!.replace(',', '.')) * (m[2]!.toUpperCase() === 'TB' ? 1000 : 1) : null
}

type Check = [found: number | string | null, expected: number | string | null, tolerance?: number]

function checks(category: Category, title: string, part: Part): Check[] {
  switch (category) {
    case 'cpu':
      return [[cpuKey(title), cpuKey(part.name)], [cpuPackaging(title), partPackaging(part)]]
    case 'gpu':
      return [[gpuKey(title), gpuKey(str(part.specs.chipset))], [gigabytes(title), num(part.specs.memory)]]
    case 'ram':
      return [
        [title.match(/DDR[45]/i)?.[0].toUpperCase() ?? null, str(part.specs.ram_type) || null],
        [gigabytes(title), num(part.specs.capacity)],
        [Number(title.match(/(?<!\d)([2-9]\d{3})(?!\d)/)?.[1]) || null, num(part.specs.speed)],
        [/rgb/i.test(title) ? 1 : 2, /rgb/i.test(part.name) ? 1 : 2],
      ]
    case 'storage':
      return [[driveSize(title), num(part.specs.capacity), 0.05]]
    case 'psu':
      return [[Number(title.match(/(?<!\d)(\d{3,4})\s?(?:W|Watt)\b/i)?.[1]) || null, num(part.specs.wattage)]]
    case 'motherboard':
      return [[boardKey(title), boardKey(str(part.specs.chipset))]]
  }
}

/** Shops and OpenDB both use White in names; OpenDB may also only list it as a colour. */
function whiteDiffers(title: string, part: Part): boolean {
  const named = (s: string) => /\bwhite\b/i.test(s)
  const partIsWhite = named(part.name) || (Array.isArray(part.specs.color) && part.specs.color.includes('WHITE'))
  return (named(title) && !partIsWhite) || (named(part.name) && !/\b(white|ice|snow|arctic)\b|weiß|\bwit\b/i.test(title))
}

const VARIANTS: Partial<Record<Category, RegExp>> = {
  motherboard: /(?<![a-z0-9])(plus|max|pro|elite|ice|evo|ii|neo|stealth|dark|hero|apex|extreme|edge|creator|ultra|d4|wifi|ax|eagle|aorus|tomahawk|mortar|carbon|ace|strix|tuf|prime|proart|steel|taichi|nova|riptide|lightning|master|force|duo)(?![a-z])/g,
  gpu: /(?<![a-z0-9])(ventus|trio|suprim|vanguard|shadow|inspire|windforce|eagle|aorus|aero|sff|master|elite|ice|tuf|strix|prime|dual|proart|astral|noctua|pulse|nitro|pure|hellhound|reaper|challenger|steel|taichi|swift|mercury|quicksilver|twin|solid|amp|trinity|infinity|phantom|[23]x|x3|slim|max|evo)(?![a-z])/g,
}
/** Words such as PLUS or VENTUS that make a board or card a different product. */
function variants(category: Category, s: string): string {
  const words = s.toLowerCase().replace(/wi-fi/g, 'wifi').match(VARIANTS[category] ?? /$^/g) ?? []
  return [...new Set(words)].sort().join(' ')
}

/** False if the listing's own title says it is a different product. */
function agrees(listing: Listing, part: Part): boolean {
  if (ACCESSORY.test(listing.title) && listing.category === 'gpu') return false
  if (whiteDiffers(listing.title, part)) return false
  if (variants(listing.category, listing.title) !== variants(listing.category, part.name)) return false
  // RAM kits differ only by part number, and OpenDB's shop ids are not always right.
  if (listing.category === 'ram' && listing.mpn && part.mpns.length && !part.mpns.includes(normaliseMpn(listing.mpn))) return false
  return checks(listing.category, listing.title, part).every(([found, expected, tolerance]) => {
    if (found === null || expected === null) return true
    if (typeof found === 'number' && typeof expected === 'number') {
      return Math.abs(found - expected) <= expected * (tolerance ?? 0)
    }
    return found === expected
  })
}

/** OpenDB sometimes holds one product twice: same part number, and each name fits the other's specs. */
function sameProduct(a: Part, b: Part): boolean {
  const asListing = (p: Part) => ({ category: p.category, title: p.name }) as Listing
  const oc = (p: Part) => /\boc\b/i.test(p.name)
  return a.mpns.some((m) => b.mpns.includes(m)) && oc(a) === oc(b) &&
    agrees(asListing(a), b) && agrees(asListing(b), a) && partPackaging(a) === partPackaging(b)
}

function single(parts: Part[]): Part | null {
  const [first, ...rest] = [...parts].sort((a, b) => (a.id < b.id ? -1 : 1))
  return first && rest.every((p) => sameProduct(first, p)) ? first : null
}

export function createMatcher(parts: Part[], overrides: Record<string, string>): (listing: Listing) => Match {
  const index = new Map<string, Part[]>()
  const add = (key: string, part: Part) => {
    const list = index.get(key)
    if (list) list.push(part)
    else index.set(key, [part])
  }
  for (const p of parts) {
    for (const [shop, ids] of Object.entries(p.shopIds)) for (const id of ids) add(`${p.category}|shopId|${shop}|${id}`, p)
    for (const ean of p.eans) add(`${p.category}|ean|${ean}`, p)
    for (const mpn of p.mpns) add(`${p.category}|mpn|${mpn}`, p)
    const key = p.category === 'cpu' ? cpuKey(p.name) : null
    if (key) add(`cpu|model|${key}|${partPackaging(p)}`, p)
  }
  const known = new Set(parts.map((p) => p.id))
  for (const id of Object.values(overrides)) if (!known.has(id)) throw new Error(`override to unknown part ${id}`)

  return (l) => {
    const forced = overrides[`${l.shop}:${l.sku}`]
    if (forced) return { partId: forced, how: 'override' }

    if (isExcluded(l.title)) return { partId: null, how: 'none' }

    const find = (key: string) => index.get(`${l.category}|${key}`) ?? []
    const ean = l.ean ? toGtin14(l.ean) : null
    const routes = [
      ['shopId', find(`shopId|${l.shop}|${l.sku}`)],
      ['ean', ean ? find(`ean|${ean}`) : []],
      ['mpn', l.mpn ? find(`mpn|${normaliseMpn(l.mpn)}`) : []],
    ] as const
    let how: Match['how'] = 'none'
    let candidates: Part[] = []
    for (const [route, found] of routes) {
      const good = found.filter((p) => agrees(l, p))
      if (found.length && !good.length) return { partId: null, how: 'conflict' }
      if (!good.length) continue
      if (how === 'none') {
        how = route
        candidates = good
      } else {
        candidates = candidates.filter((c) => good.some((g) => g === c || sameProduct(g, c)))
        if (!candidates.length) return { partId: null, how: 'conflict' }
      }
    }
    if (how === 'none' && l.category === 'cpu' && !/\b(rtx|rx ?\d{4}|gaming pc|desktop pc)\b/i.test(l.title)) {
      const key = cpuKey(l.title)
      const packaging = cpuPackaging(l.title)
      if (key && packaging) candidates = find(`model|${key}|${packaging}`)
      if (candidates.length) how = 'model'
    }
    if (how === 'none') return { partId: null, how }
    const part = single(candidates)
    return part ? { partId: part.id, how } : { partId: null, how: 'conflict' }
  }
}
