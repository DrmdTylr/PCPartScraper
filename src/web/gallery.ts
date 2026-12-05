// The builds gallery (T-165): each build as a card, and its filters, counts and order.
import type { Range } from './facets.ts'
import type { Line } from './builds.ts'
import type { Build, SharedBuild } from '../worker/api.ts'

/** A build in the gallery: one of All Builds, or the reader's own (no owner, votes from others only). */
export type GalleryBuild = Build & Partial<Pick<SharedBuild, 'owner' | 'mine' | 'voted'>>

/**
 * total: euro cents of the parts that have a price; missing: how many have none. cpu and gpu: the names shown on the
 * card. facets: the filter options the build is in.
 */
export type Card = { build: GalleryBuild; total: number; missing: number; cpu: string | null; gpu: string | null; facets: Record<string, string[]>; search: string }

/** The filters beside the gallery, from the parts in each build, in the order shown. */
export const FACETS: readonly { key: string; label: string }[] = [
  { key: 'cooler', label: 'CPU cooler type' },
  { key: 'socket', label: 'CPU socket' },
  { key: 'gpu', label: 'Graphics chip' },
  { key: 'case', label: 'Case type' },
]

export const PUBLISHED = { all: 'All', day: 'Past day', week: 'Past week', month: 'Past month', year: 'Past year' } as const
export type Published = keyof typeof PUBLISHED
const DAYS: Record<Published, number> = { all: Infinity, day: 1, week: 7, month: 30, year: 365 }

export const SORTS = { new: 'Date shared (newest)', old: 'Date shared (oldest)', votes: 'Highest rated', price: 'Highest price' } as const
export type Sort = keyof typeof SORTS

/** price: the total's range in euro, either end open. */
export type GalleryQuery = { q: string; price: Range | null; published: Published; choices: Record<string, string[]>; sort: Sort }
export const emptyGalleryQuery = (): GalleryQuery => ({ q: '', price: null, published: 'all', choices: {}, sort: 'new' })

const first = (lines: Line[], category: string) => lines.find((l) => l.item.category === category)
const optionsOf = (line: Line | undefined, key: string) => line?.row?.product.filters?.[key] ?? []

export function cardOf(build: GalleryBuild, lines: Line[]): Card {
  const name = (category: string) => {
    const l = first(lines, category)
    return l ? l.row?.product.name ?? l.item.label : null
  }
  const cooler = first(lines, 'cooler')
  const type = optionsOf(cooler, 'type')[0]
  const radiator = optionsOf(cooler, 'radiator')[0]
  const total = lines.reduce((sum, l) => sum + (l.price ?? 0), 0)
  return {
    build, total, missing: lines.filter((l) => l.price === null).length,
    cpu: name('cpu'), gpu: name('gpu'),
    facets: {
      cooler: type === 'Air' ? ['Air cooler'] : type === 'Liquid' ? [radiator ? `Liquid cooler (${radiator})` : 'Liquid cooler'] : [],
      socket: optionsOf(first(lines, 'cpu'), 'socket'),
      gpu: optionsOf(first(lines, 'gpu'), 'chipset'),
      case: optionsOf(first(lines, 'case'), 'size'),
    },
    search: [build.name, build.owner ?? '', ...lines.map((l) => l.row?.product.name ?? l.item.label)].join(' ').toLowerCase(),
  }
}

/** One test per active filter, so a filter's own options can be counted without it. */
function tests(query: GalleryQuery, now: number): Map<string, (c: Card) => boolean> {
  const all = new Map<string, (c: Card) => boolean>()
  const words = query.q.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length) all.set('q', (c) => words.every((w) => c.search.includes(w)))
  if (query.price) {
    const [min, max] = query.price
    all.set('price', (c) => (min === null || c.total / 100 >= min) && (max === null || c.total / 100 <= max))
  }
  if (query.published !== 'all') {
    const since = now - DAYS[query.published] * 86_400_000
    all.set('published', (c) => c.build.shared !== null && Date.parse(c.build.shared) >= since)
  }
  for (const [key, chosen] of Object.entries(query.choices)) {
    if (chosen.length) all.set(key, (c) => (c.facets[key] ?? []).some((v) => chosen.includes(v)))
  }
  return all
}

export function filterCards(cards: Card[], query: GalleryQuery, now: number): Card[] {
  const checks = [...tests(query, now).values()]
  return cards.filter((c) => checks.every((check) => check(c)))
}

/** How many builds each option would show, given the other filters. */
export function galleryCounts(cards: Card[], query: GalleryQuery, now: number): Record<string, Map<string, number>> {
  const all = tests(query, now)
  return Object.fromEntries(FACETS.map(({ key }) => {
    const checks = [...all].filter(([k]) => k !== key).map(([, check]) => check)
    const counts = new Map<string, number>()
    for (const c of cards) {
      if (checks.every((check) => check(c))) for (const v of c.facets[key] ?? []) counts.set(v, (counts.get(v) ?? 0) + 1)
    }
    return [key, counts]
  }))
}

/** Newest first by when it was shared or, among the reader's own (byStart), by when it was started (its id). */
export function sortCards(cards: Card[], sort: Sort, byStart = false): Card[] {
  const at = (c: Card) => (c.build.shared && !byStart ? Date.parse(c.build.shared) : 0)
  const newest = (a: Card, b: Card) => at(b) - at(a) || b.build.id - a.build.id
  const by: Record<Sort, (a: Card, b: Card) => number> = {
    new: newest,
    old: (a, b) => -newest(a, b),
    votes: (a, b) => b.build.votes - a.build.votes || newest(a, b),
    price: (a, b) => b.total - a.total || newest(a, b),
  }
  return [...cards].sort(by[sort])
}

/** All Builds (T-186): the featured builds, cheapest first, and the rest in the order chosen. */
export function splitFeatured(cards: Card[]): { featured: Card[]; rest: Card[] } {
  return {
    featured: cards.filter((c) => c.build.featured).sort((a, b) => a.total - b.total || a.build.id - b.build.id),
    rest: cards.filter((c) => !c.build.featured),
  }
}
