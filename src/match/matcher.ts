import { normaliseMpn, toGtin14, type Part } from '../catalog/catalog.ts'
import { isExcluded } from '../shared/money.ts'
import { coolerType, radiatorSize } from '../derive/specs.ts'

/** A normalised part number without a region code after its digits: CP9020285UK and CP9020285EU are both CP9020285. */
export const baseMpn = (mpn: string): string => mpn.replace(/(?<=\d)(?:UK|EU|NA|US|AU|CN|JP|KR|WW|ROW|INT)$/, '')
import type { Category, Listing } from '../shared/types.ts'

export type Match = {
  partId: string | null
  how: 'override' | 'shopId' | 'ean' | 'mpn' | 'model' | 'none' | 'conflict'
}

const num = (v: unknown): number | null => (typeof v === 'number' && v > 0 ? v : null)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
/** Also joins Amazon's "9800X 3D". */
const plain = (s: string) => s.replace(/[™®©]/g, '').replace(/\s+/g, ' ').replace(/(\d{4}X) 3D\b/i, '$13D')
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
  const m = plain(s).match(/\b(rtx|rx|arc)[ -]?([ab]?\d{3,4})[ -]?(ti[ -]?super|ti|super|xtx|xt|gre)?(?![a-z])/i)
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

const NOT_JUST_A_CPU =
  /\+|\b(for|set|cooler|frame|pc|system|thinkpad|laptop|mainboard|motherboard|rtx|rx ?\d{4}|ddr\d|[abhxz]\d{3}e?m?)\b|für|kühler/i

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
    case 'cooler': {
      // A 240 and a 360 of one water cooler share a name otherwise; air and water versions of one line too.
      const type = coolerType(title)
      const liquid = typeof part.specs.water_cooled === 'boolean' ? (part.specs.water_cooled ? 'Liquid' : 'Air') : null
      return [[type, liquid], [type === 'Liquid' ? radiatorSize(title) : null, liquid === 'Liquid' ? num(part.specs.radiator_size) ?? radiatorSize(part.name) : null]]
    }
    case 'case':
      return []
  }
}

const WHITE = /\b(white|ice|snow|arctic|wit)\b/i
/** Shops and OpenDB both use White in names; OpenDB may also only list it as a colour. */
function whiteDiffers(title: string, part: Part): boolean {
  const colors = Array.isArray(part.specs.color) ? part.specs.color : []
  const partNamed = /\bwhite\b/i.test(part.name)
  // "schwarz/weiß" is two colours, not a white product.
  const titleWhite = /\bwhite\b/i.test(title) || /(?<![/\p{L}])weiß(?!\s?\/)/iu.test(title)
  const titleBlack = /schwarz|\bblack\b/i.test(title) && !/weiß|\bwhite\b/i.test(title)
  if (titleWhite && !WHITE.test(part.name) && !colors.includes('WHITE')) return true
  if (titleWhite && part.category === 'ram' && /\bblack\b/i.test(part.name) && !partNamed) return true
  if (partNamed && !titleWhite && !WHITE.test(title) && !/weiß/i.test(title)) return true
  return titleBlack && colors.length === 1 && colors[0] === 'WHITE'
}

/** Model codes such as SN5100, HC570, 990 or RM850x, ignoring sizes and wattages. */
function modelCodes(s: string, bareNumbers: boolean): string[] {
  return s.toLowerCase().replace(/\d+(?:[.,]\d+)?\s?(?:tb|gb|mb|w|watt|rpm)\b(?:\/s)?/g, ' ').split(/[^a-z0-9]+/)
    .filter((t) => (/^[a-z]{1,5}\d{2,5}[a-z]{0,2}$/.test(t) && !/^(pcie?|gen|nvme|sata|atx|usb|ddr)\d/.test(t)) ||
      (bareNumbers && /^\d{3}$/.test(t)))
}
function codesDiffer(category: Category, a: string, b: string): boolean {
  if (category !== 'storage' && category !== 'psu') return false
  const x = modelCodes(a, category === 'storage')
  const y = modelCodes(b, category === 'storage')
  return x.length > 0 && y.length > 0 && !x.some((code) => y.includes(code))
}

/** B650M against B650, and B650E-I against B650E-F. */
function boardShapeDiffers(a: string, b: string): boolean {
  const micro = (s: string) => /\b[ABHQWXZ]\d{3}E?\s?M\b/i.test(s)
  const suffix = (s: string) => s.match(/\b[ABHQWXZ]\d{3}E?M?-([A-Z])\b/i)?.[1]?.toUpperCase()
  if (!boardKey(a) || !boardKey(b)) return false
  return micro(a) !== micro(b) || (!!suffix(a) && !!suffix(b) && suffix(a) !== suffix(b))
}
const isOverclocked = (s: string) => /\boc\b|overclocked/i.test(s)

const VARIANTS: Partial<Record<Category, RegExp>> = {
  motherboard: /(?<![a-z0-9])(plus|max|pro|elite|ice|evo|ii|neo|stealth|dark|hero|apex|extreme|edge|creator|ultra|d4|wifi|ax|eagle|aorus|tomahawk|mortar|carbon|ace|strix|tuf|prime|proart|steel|taichi|nova|riptide|lightning|master|force|duo)(?![a-z])/g,
  gpu: /(?<![a-z0-9])(ventus|trio|suprim|vanguard|shadow|inspire|windforce|eagle|aorus|aero|sff|master|elite|ice|tuf|strix|prime|dual|proart|astral|noctua|pulse|nitro|pure|hellhound|reaper|challenger|steel|taichi|swift|mercury|quicksilver|twin|solid|amp|trinity|infinity|phantom|[23]x|x3|slim|max|evo)(?![a-z])/g,
}
/** Words such as PLUS or VENTUS that make a board or card a different product. */
function variants(category: Category, s: string): string {
  const words = s.toLowerCase().replace(/wi-fi/g, 'wifi').replace(/([a-z]{4,})([23]x)/g, '$1 $2').match(VARIANTS[category] ?? /$^/g) ?? []
  return [...new Set(words)].sort().join(' ')
}

/** False if the listing's own title says it is a different product. */
function agrees(listing: Listing, part: Part): boolean {
  if (ACCESSORY.test(listing.title) && listing.category === 'gpu') return false
  if (whiteDiffers(listing.title, part)) return false
  if (variants(listing.category, listing.title) !== variants(listing.category, part.name)) return false
  if (codesDiffer(listing.category, listing.title, part.name)) return false
  if (listing.category === 'motherboard' && boardShapeDiffers(listing.title, part.name)) return false
  if (listing.category === 'gpu' && isOverclocked(listing.title) !== isOverclocked(part.name)) return false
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
    for (const mpn of new Set(p.mpns.map(baseMpn))) add(`${p.category}|mpnBase|${mpn}`, p)
    const key = p.category === 'cpu' ? cpuKey(p.name) : null
    if (key) add(`cpu|model|${key}|${partPackaging(p)}`, p)
  }
  const known = new Set(parts.map((p) => p.id))
  // "none" keeps a listing unmatched where the catalogue gives it to the wrong part.
  for (const id of Object.values(overrides)) if (id !== 'none' && !known.has(id)) throw new Error(`override to unknown part ${id}`)

  return (l) => {
    const forced = overrides[`${l.shop}:${l.sku}`]
    if (forced) return { partId: forced === 'none' ? null : forced, how: 'override' }

    if (isExcluded(l.title)) return { partId: null, how: 'none' }

    const find = (key: string) => index.get(`${l.category}|${key}`) ?? []
    const ean = l.ean ? toGtin14(l.ean) : null
    const routes = [
      ['shopId', find(`shopId|${l.shop}|${l.sku}`)],
      ['ean', ean ? find(`ean|${ean}`) : []],
      // A part number with a region code (CP-9020285-UK) is the same part as the one without it, or with another region.
      ['mpn', l.mpn ? (find(`mpn|${normaliseMpn(l.mpn)}`).length ? find(`mpn|${normaliseMpn(l.mpn)}`) : find(`mpnBase|${baseMpn(normaliseMpn(l.mpn))}`)) : []],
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
    if (how === 'none' && l.category === 'cpu' && /^(amd|intel|ryzen|core)\b/i.test(l.title) && !NOT_JUST_A_CPU.test(l.title)) {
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
