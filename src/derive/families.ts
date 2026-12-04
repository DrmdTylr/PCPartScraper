import { createHash } from 'node:crypto'
import type { Category } from '../shared/types.ts'

type Member = {
  category: Category; brand: string; specs: Record<string, unknown>; filters: Record<string, string[]>; model?: string
  family?: string; familyCore?: string; version?: string; offers?: { shop: string }[]
}

/** How one category's versions are told apart. */
type Rule = {
  /** Facts that versions of one part share, besides the maker; a part missing one is in no family. */
  anchors: (p: Member) => unknown[]
  /** Where a model splits into words. */
  split: RegExp
  /** Words that tell versions apart (OC, White, V2, Heatsink) rather than name the part. */
  version: RegExp
  /** Version words a label leaves out, being what a version is when nothing is said (black, a year). */
  unsaid?: RegExp
  /** The order a label gives its words in, so one version reads one way (OC White, never White OC); else as named. */
  order?: RegExp[]
  /** Words that name neither the part nor a version (Ray-Tracing, NAS, a part number): left out of key and label. */
  filler?: (word: string, p: Member) => boolean
  /** Words that name the part only when nothing else does (Gigabyte GAMING OC; ASUS TUF Gaming OC is TUF). */
  weak?: RegExp
  /** A word with the wattage taken out (RM750x is RMx); PSUs only. */
  strip?: (word: string, p: Member) => string
  /** Filters whose differing options go in the label. */
  facts: string[]
  /** Version words read from the whole name, where naming cuts them off the model ("990 PRO with Heatsink" is 990 PRO). */
  marks?: [RegExp, string][]
  /** Wording taken out of a model before it is read, as naming neither the part nor a version (a graphene label). */
  clean?: RegExp
  /** Years in a name tell versions apart (CX 2023 and 2026). */
  years?: boolean
  /** An unmarked version next to a white one at the same shop is the black one. */
  blackBesideWhite?: boolean
}

const COLOUR_WORD = /^(?:black|white|snow|ice|pink|grey|gray|silver|schwarz|wei(?:ß|ss))$/i
/** A drive sold with a heatsink. Not a graphene label ("Graphen-Kühlkörper"), which every TEAMGROUP drive has. */
export const HEATSINK = /(?<!graphene?[\s-]?)(?:heat\s?-?sink|kühlkörper)/i
/** A part number (WD40EZZX, ST24000NM002H, CMK32GX5M2B6000C36): it names one listing, not the part. */
const PART_NUMBER = /^[a-z]{0,4}\d[a-z\d]{6,}$/i

const RULES: Partial<Record<Category, Rule>> = {
  psu: {
    anchors: (p) => [p.specs.wattage],
    split: /[\s-]+/,
    version: /^(?:(?:19|20)\d\d|black|white|snow|ice|pink|grey|gray|silver|schwarz|wei(?:ß|ss)|shift|side|interface|v\d|ii|iii|iv|atx|3\.\d|pcie|5\.\d|new|rev\.?)$/i,
    unsaid: /^(?:(?:19|20)\d\d|black|schwarz)$/i,
    strip: (word, p) => word.replace(new RegExp(`(?<!\\d)${p.specs.wattage}(?!\\d)`), ''),
    facts: ['efficiency', 'modular', 'colour'],
    years: true,
    blackBesideWhite: true,
  },
  gpu: {
    anchors: (p) => [p.specs.chipset, p.specs.vram],
    split: /[\s\-_/]+/,
    version: /^(?:oc|overclocked|white|black|ice|silver|spectral|rgb|argb|v\d|rev\.?|\d\.0|lhr)$/i,
    unsaid: /^black$/i,
    order: [/^(?:a?rgb)$/i, /^oc$/i, /^spectral$/i, COLOUR_WORD, /^(?:v\d|rev\.?|\d\.0|lhr)$/i],
    // The chip's own words (GeForce RTX 5070), what a title adds about any card (Ray-Tracing, Graphics Card, SFF-Ready,
    // Triple Fan) and bare numbers.
    filler: (w, p) => String(p.specs.chipset).toLowerCase().split(' ').includes(w)
      || /^(?:ray|tracing|graphics?|grapics|cards?|sff|ready|fans?|triple|edition|\d+mm|\d+gb|gddr\d\w*|\d+)$/.test(w),
    weak: /^gaming$/i,
    facts: ['cooling'],
    // Naming cuts a shop's "- White" off the end of a title, and a white card is another version.
    marks: [[/\b(?:white|weiss)\b|\bweiß/i, 'White']],
  },
  ram: {
    anchors: (p) => [p.specs.type, p.specs.capacity, p.specs.modules, p.specs.speed, p.specs.cl],
    split: /[\s\-_/]+/,
    version: /^(?:rgb|argb|black|white|silver|grey|gray|gold|red|matte|metallic)$/i,
    // Black and white kits are both everyday choices, so black is said.
    order: [/^(?:a?rgb)$/i, /^(?:matte|metallic)$/i],
    filler: (w) => PART_NUMBER.test(w) || /^(?:up|to|for|pc\d|\d+|\d+c\d+|cl\d+|kit|memory|ram|ddr\d|dimm|desktop|xmp|expo|intel|amd)$/.test(w),
    facts: ['colour'],
    blackBesideWhite: true,
  },
  storage: {
    anchors: (p) => [p.specs.type, p.specs.capacity],
    split: /[\s\-_/]+/,
    version: /^(?:heatsink|kühlkörper|ps5)$/i,
    marks: [[HEATSINK, 'Heatsink']],
    clean: /graphene?[\s-]?(?:kühlkörper|heat\s?-?sink)/gi,
    // WD Red Plus NAS, Red Plus and WD Red Plus WD40EFZZ are one drive.
    filler: (w) => PART_NUMBER.test(w)
      || /^(?:wd|w|with|mit|in|nas|cctv|surveillance|smart|video|hard|disk|drive|hdd|ssd|nvme|internal|series|class|serial|ata|sata|iii|cache|\d+mb|\d+(?:\.\d+)?k|rpm|pc)$/.test(w),
    // One drive made in two sizes (Crucial P310 in M.2 2230 and 2280).
    facts: ['formFactor'],
  },
}

/** How a version word is written in a label: one way, whatever the shop wrote (WHITE, w/Heatsink, Overclocked). */
function said(word: string): string {
  const w = word.toLowerCase()
  if (w === 'kühlkörper') return 'Heatsink'
  if (COLOUR_WORD.test(w) || /^(?:matte|metallic|spectral|gold|red|heatsink)$/.test(w)) return w[0]!.toUpperCase() + w.slice(1)
  if (w === 'overclocked') return 'OC'
  if (/^(?:oc|rgb|argb|lhr|ps5|v\d)$/.test(w)) return w.toUpperCase()
  return word
}

const cleaned = (rule: Rule, p: Member) => (rule.clean ? p.model!.replace(rule.clean, ' ').trim() : p.model!)

/**
 * A model as the words that name the part, written one way: split at hyphens (GX-850-V2), without the wattage
 * (GX-750 is GX, RM750x is RMx, "X Mighty 2000" is X Mighty), without stray marks left by naming (".1" of "ATX 3.1-"),
 * without filler, and each word once (TUF Gaming Gaming). A lone letter left from a wattage ("1000G") goes when other
 * words remain.
 */
function modelWords(rule: Rule, p: Member): string[] {
  const out: string[] = []
  const words = cleaned(rule, p).split(rule.split).filter(Boolean)
  for (const word of words) {
    const left = rule.strip ? rule.strip(word, p) : word
    if (!left || /^\W/.test(left) || (left !== word && /^[a-z]$/i.test(left) && words.length > 1)) continue
    if (rule.filler?.(left.toLowerCase(), p)) continue
    if (!out.some((w) => w.toLowerCase() === left.toLowerCase())) out.push(left)
  }
  return out
}

/** The words a family is keyed by: the model words less version words (and weak words, when others remain). */
function keyWords(rule: Rule, p: Member): string[] {
  const words = modelWords(rule, p).filter((w) => !rule.version.test(w))
  const strong = rule.weak ? words.filter((w) => !rule.weak!.test(w)) : words
  return (strong.length ? strong : words).map((w) => w.toLowerCase())
}

/**
 * Ties the versions of one part together: the same maker, the category's anchor facts (wattage; chip and memory; kit
 * size, speed and latency; drive type and capacity) and core model (the model words left once version and filler words
 * are taken out). Each version stays its own product with its own prices; it gains a family id, the core model to name
 * the family by, and a version label from its version words, facts that differ between versions and, for supplies,
 * any year in its catalogue name or shop title. A family needs two or more versions.
 */
export function assignFamilies<T extends Member>(products: T[], sourceOf: (p: T) => string): void {
  const groups = new Map<string, T[]>()
  for (const p of products) {
    const rule = RULES[p.category]
    if (!rule || !p.model) continue
    const anchors = rule.anchors(p)
    if (anchors.some((a) => a === null || a === undefined || a === '')) continue
    const key = keyWords(rule, p).join(' ')
    if (!key) continue
    const id = [p.category, p.brand.toLowerCase(), ...anchors, key].join('|')
    groups.set(id, [...(groups.get(id) ?? []), p])
  }
  for (const [key, members] of groups) {
    if (members.length < 2) continue
    const rule = RULES[members[0]!.category]!
    /** A model less its version and filler words, as the shop wrote it (with the wattage: RM750x). */
    const named = (p: T) => cleaned(rule, p).split(' ').filter(Boolean).filter((w, i, all) => {
      const parts = w.split(rule.split).filter(Boolean)
      return parts.some((x) => !rule.version.test(x) && !rule.filler?.(x.toLowerCase(), p))
        && all.findIndex((y) => y.toLowerCase() === w.toLowerCase()) === i
    })
    // A version that only says 80+ ("80 Plus White") has the grade the family's other versions share.
    const grades = new Set(members.flatMap((m) => m.filters.efficiency ?? []).filter((g) => g !== '80+'))
    if (grades.size === 1) {
      for (const m of members) if (m.filters.efficiency?.join() === '80+') m.filters.efficiency = [...grades]
    }
    // A shop that sells a part black and white often marks only the white one ("- White"): the other is black.
    if (rule.blackBesideWhite) {
      const plain = (m: T) => !m.filters.colour?.some((c) => c !== 'RGB')
      const whiteAt = new Set(members.filter((m) => m.filters.colour?.includes('White')).flatMap((m) => m.offers?.map((o) => o.shop) ?? []))
      for (const m of members) if (plain(m) && m.offers?.some((o) => whiteAt.has(o.shop))) m.filters.colour = ['Black', ...(m.filters.colour ?? [])]
    }
    const id = createHash('sha256').update(key).digest('hex').slice(0, 12)
    // Facts that differ between the versions go in the label too (CX550 Bronze and CX550 Silver); not stated is no difference.
    // Colour is the plain colour only: lighting (RGB) is not what tells a black supply from a white one.
    const fact = (p: T, k: string) => (k === 'colour' ? p.filters[k]?.filter((c) => c !== 'RGB') : p.filters[k])?.join('/') || undefined
    const differ = rule.facts.filter((k) => new Set(members.flatMap((m) => fact(m, k) ?? [])).size > 1)
    // The family is named by its plainest version: "TUF Gaming", not "TUF Gaming Gaming" or "TUF Gaming 1000G".
    const core = members.map(named).reduce((a, b) => (b.length < a.length ? b : a)).join(' ')
    // A year tells versions apart only when the family has several (CX 2023 and 2026); one alone (a catalogue's
    // "(2024)") would split it from the same supply written without it.
    const yearOf = (p: T) => [...sourceOf(p).matchAll(/(?<![\d.])(?:19|20)\d\d(?![\d.,]|\s?w\b)/gi)].map((m) => m[0]).find((y) => Number(y) !== p.specs.wattage)
    const years = new Set(rule.years ? members.flatMap((m) => yearOf(m) ?? []) : [])
    for (const p of members) {
      const words = modelWords(rule, p).filter((w) => rule.version.test(w) && !rule.unsaid?.test(w))
      const rank = (w: string) => rule.order ? (rule.order.findIndex((r) => r.test(w)) + 1 || rule.order.length + 1) : 0
      words.sort((a, b) => rank(a) - rank(b))
      const year = years.size > 1 ? yearOf(p) : undefined
      p.family = id
      p.familyCore = core
      // A colour the label already gives (White, Snow) is not said twice.
      const facts = differ.filter((k) => k !== 'colour' || !words.some((w) => COLOUR_WORD.test(w)))
        .map((k) => fact(p, k)).map((v) => (v === 'Full' ? 'Fully Modular' : v))
      // A colour read from the title is not added to one the label already has (GAMING OC ICE is the white card).
      const marked = (rule.marks ?? []).filter(([re]) => re.test(sourceOf(p))).map(([, w]) => w)
        .filter((w) => !COLOUR_WORD.test(w) || !words.some((x) => COLOUR_WORD.test(x)))
      const label = [...words.map(said), ...marked].map((w) => (/^3\.\d$/.test(w) && !words.some((x) => /^atx$/i.test(x)) ? `ATX ${w}` : w))
      p.version = [...new Set([year, ...label, ...facts].filter(Boolean))].join(' ') || 'Standard'
    }
    // The same words in another order are one version ("White 80+ Gold" is "80+ Gold White"): each takes the wording
    // most of its family uses, so they read alike and join as one part.
    const words = (v: string) => v.toLowerCase().split(' ').sort().join(' ')
    const count = new Map<string, number>()
    for (const p of members) count.set(p.version!, (count.get(p.version!) ?? 0) + 1)
    const pick = new Map<string, string>()
    for (const [label, n] of count) {
      const best = pick.get(words(label))
      if (!best || n > count.get(best)!) pick.set(words(label), label)
    }
    for (const p of members) p.version = pick.get(words(p.version!))!
  }
}
