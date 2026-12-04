import { WINDOWS, type Window } from '../derive/prices.ts'
import type { Row } from './rows.ts'

/** options: the fixed choices, in the order shown. Without them (shop, country), the choices are the values present. */
export type FilterDef = { key: string; label: string; kind: 'choice' | 'range'; unit?: string; options?: string[]; help?: string
  display?: 'tiles' | 'swatches' | 'slots'; tiles?: number; order?: 'popular'
}
export type Range = [min: number | null, max: number | null]
export type Query = {
  q: string
  choices: Record<string, string[]>
  ranges: Record<string, Range>
  stock: boolean
  low: boolean
  /** Show only the parts outside the chosen options, such as other makers; otherwise they are hidden. */
  misc: boolean
  drop: [Window, number] | null
  sort: string
  page: number
}
export const SORTS = ['price', 'name', 'perUnit', 'drop', 'shops'] as const
/** Most popular: carried by the most shops. */
export const DEFAULT_SORT = '-shops'
const COMMON_CHOICES = ['shop', 'country']

export const emptyQuery = (): Query =>
  ({ q: '', choices: {}, ranges: {}, stock: false, low: false, misc: false, drop: null, sort: DEFAULT_SORT, page: 1 })

/** The options the part was put in when the site was published; none if it could not be placed. */
function valuesOf(r: Row, key: string): string[] {
  if (key === 'shop') return r.shops
  if (key === 'country') return r.countries
  return r.product.filters?.[key] ?? []
}
export function numberOf(r: Row, key: string): number | null {
  if (key === 'price') return r.price === null ? null : r.price / 100
  if (key === 'perUnit') return r.perUnit === null ? null : r.perUnit / 100
  const v = r.product.specs[key]
  return typeof v === 'number' ? v : null
}

export const bestDrop = (r: Row, window: Window) =>
  r.current.reduce<{ from: number; to: number; pct: number; shop: string } | null>((top, o) => {
    const d = o.drops[window]
    return d && (!top || d.pct > top.pct) ? { ...d, shop: o.shop } : top
  }, null)

/** One test per active filter group, so a group can be left out when counting it. */
function tests(query: Query): Map<string, (r: Row) => boolean> {
  const all = new Map<string, (r: Row) => boolean>()
  const words = query.q.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length) all.set('q', (r) => words.every((w) => r.search.includes(w)))
  if (query.stock) all.set('stock', (r) => r.current.some((o) => o.inStock === true))
  if (query.low) all.set('low', (r) => r.low)
  all.set('misc', (r) => !r.product.filters?.misc !== query.misc)
  if (query.drop) {
    const [window, pct] = query.drop
    all.set('drop', (r) => (bestDrop(r, window)?.pct ?? -1) >= pct)
  }
  for (const [key, chosen] of Object.entries(query.choices)) {
    if (!chosen.length) continue
    const set = new Set(chosen)
    all.set(key, (r) => valuesOf(r, key).some((v) => set.has(v)))
  }
  for (const [key, [min, max]] of Object.entries(query.ranges)) {
    all.set(key, (r) => {
      const n = numberOf(r, key)
      return n !== null && (min === null || n >= min) && (max === null || n <= max)
    })
  }
  return all
}

export function applyFilters(rows: Row[], query: Query, _defs: FilterDef[]): Row[] {
  const checks = [...tests(query).values()]
  return rows.filter((r) => checks.every((check) => check(r)))
}

/** How many parts each choice would show, given every other group's filters. */
export function facetCounts(rows: Row[], query: Query, defs: FilterDef[]): Record<string, Map<string, number>> {
  const all = tests(query)
  const result: Record<string, Map<string, number>> = {}
  const keys = [...COMMON_CHOICES, 'misc', ...defs.filter((d) => d.kind === 'choice').map((d) => d.key)]
  for (const key of new Set(keys)) {
    const checks = [...all].filter(([k]) => k !== key).map(([, check]) => check)
    const counts = new Map<string, number>()
    for (const r of rows) {
      if (!checks.every((check) => check(r))) continue
      for (const v of valuesOf(r, key)) counts.set(v, (counts.get(v) ?? 0) + 1)
    }
    result[key] = counts
  }
  return result
}

/** Removes choices that no part has, for example from an old link. */
export function cleanQuery(query: Query, rows: Row[], _defs: FilterDef[]): Query {
  const choices: Query['choices'] = {}
  for (const [key, chosen] of Object.entries(query.choices)) {
    const present = new Set(rows.flatMap((r) => valuesOf(r, key)))
    const kept = chosen.filter((v) => present.has(v))
    if (kept.length) choices[key] = kept
  }
  return { ...query, choices }
}

export function sortRows(rows: Row[], sort: string, window: Window = '30d'): Row[] {
  const down = sort.startsWith('-')
  const key = sort.replace('-', '')
  const byName = (a: Row, b: Row) => a.product.name.localeCompare(b.product.name)
  if (key === 'name') return [...rows].sort((a, b) => (down ? -byName(a, b) : byName(a, b)))
  const value = (r: Row): number | null =>
    key === 'perUnit' ? r.perUnit : key === 'drop' ? (bestDrop(r, window)?.pct ?? null) : key === 'shops' ? r.shops.length
      : SORTS.includes(key as never) ? r.price : numberOf(r, key)
  return rows.map((r) => [r, value(r)] as const).sort(([a, x], [b, y]) => {
    if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1
    // Parts in as many shops: the cheapest first.
    const cheaper = key === 'shops' ? (a.price ?? Infinity) - (b.price ?? Infinity) || 0 : 0
    return (down ? y - x : x - y) || cheaper || byName(a, b)
  }).map(([r]) => r)
}

export function toQuery(query: Query): string {
  const p = new URLSearchParams()
  if (query.q) p.set('q', query.q)
  for (const [k, vs] of Object.entries(query.choices)) for (const v of vs) p.append(k, v)
  for (const [k, [min, max]] of Object.entries(query.ranges)) p.set(k, `${min ?? ''}-${max ?? ''}`)
  if (query.stock) p.set('stock', '1')
  if (query.low) p.set('low', '1')
  if (query.misc) p.set('misc', '1')
  if (query.drop) p.set('drop', query.drop.join(':'))
  if (query.sort !== DEFAULT_SORT) p.set('sort', query.sort)
  if (query.page > 1) p.set('page', String(query.page))
  return p.toString()
}

export function parseQuery(text: string, defs: FilterDef[]): Query {
  const p = new URLSearchParams(text)
  const query = emptyQuery()
  query.q = (p.get('q') ?? '').slice(0, 100)
  for (const key of [...COMMON_CHOICES, ...defs.filter((d) => d.kind === 'choice').map((d) => d.key)]) {
    const values = p.getAll(key)
    if (values.length) query.choices[key] = values
  }
  for (const key of ['price', 'perUnit', ...defs.filter((d) => d.kind === 'range').map((d) => d.key)]) {
    const m = p.get(key)?.match(/^(\d+(?:\.\d+)?)?-(\d+(?:\.\d+)?)?$/)
    if (!m || (!m[1] && !m[2])) continue
    const min = m[1] ? Number(m[1]) : null
    const max = m[2] ? Number(m[2]) : null
    if (min === null || max === null || min <= max) query.ranges[key] = [min, max]
  }
  query.stock = p.get('stock') === '1'
  query.low = p.get('low') === '1'
  query.misc = p.get('misc') === '1'
  const drop = p.get('drop')?.match(/^(24h|7d|30d|90d):(\d{1,2})$/)
  if (drop && drop[1]! in WINDOWS) query.drop = [drop[1] as Window, Number(drop[2])]
  const sort = p.get('sort') ?? ''
  if (SORTS.includes(sort.replace(/^-/, '') as never)) query.sort = sort
  const page = Number(p.get('page'))
  if (Number.isInteger(page) && page > 1 && page < 1000) query.page = page
  return query
}

/** Lowest and highest value of each range across all parts, whole numbers outward, for the sliders. */
export function rangeBounds(rows: Row[], keys: string[]): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {}
  for (const key of keys) {
    let lo = Infinity
    let hi = -Infinity
    for (const r of rows) {
      const n = numberOf(r, key)
      if (n === null) continue
      if (n < lo) lo = n
      if (n > hi) hi = n
    }
    if (hi > lo) out[key] = [Math.floor(lo), Math.ceil(hi)]
  }
  return out
}
