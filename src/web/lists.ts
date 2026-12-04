// What a person's lists hold, worked out from the published parts (T-124, T-125, T-127).
import type { Category } from '../shared/types.ts'
import type { Build, Item, List } from './data/account.ts'
import { applyFilters, parseQuery, sortRows, type Query } from './facets.ts'
import { FILTERS } from './filters/defs.ts'
import { CATEGORY_NAMES } from './route.ts'
import type { Row } from './rows.ts'

/** A watch's matches, cheapest first. */
export function watchMatches(item: Item, rows: Row[]): Row[] {
  const defs = FILTERS[item.category as Category]
  if (!defs) return []
  return sortRows(applyFilters(rows, parseQuery(item.query ?? '', defs), defs), 'price')
}

/** The ids of every tracked part, every part a watch matches now, and every part in a build (T-143). */
export function trackedIds(lists: List[], rowsBy: Partial<Record<Category, Row[]>>, builds: Build[] = []): Set<string> {
  const ids = new Set<string>(builds.flatMap((b) => b.items.map((i) => i.partId)))
  for (const item of lists.flatMap((l) => l.items)) {
    if (item.kind === 'part' && item.partId) ids.add(item.partId)
    else for (const r of watchMatches(item, rowsBy[item.category as Category] ?? [])) ids.add(r.id)
  }
  return ids
}

/** A watch's default name: the category, the search and the chosen filters. */
export function describeQuery(category: Category, query: Query, names: Record<string, string>): string {
  const defs = FILTERS[category]
  const parts: string[] = []
  if (query.q) parts.push(`"${query.q}"`)
  for (const [key, values] of Object.entries(query.choices)) {
    const def = defs.find((d) => d.key === key)
    const shown = values.map((v) => names[`${key}:${v}`] ?? `${v}${def?.unit ? ` ${def.unit}` : ''}`)
    parts.push(`${def?.label ?? (key === 'shop' ? 'Shop' : key === 'country' ? 'Country' : key)} ${shown.join(' or ')}`)
  }
  for (const [key, [min, max]] of Object.entries(query.ranges)) {
    const def = defs.find((d) => d.key === key)
    const unit = key === 'price' || key === 'perUnit' ? '€' : def?.unit ?? ''
    const label = key === 'price' ? 'Price' : key === 'perUnit' ? 'Per unit' : def?.label ?? key
    parts.push(`${label} ${min ?? '…'}–${max ?? '…'}${unit ? ` ${unit}` : ''}`)
  }
  if (query.stock) parts.push('in stock')
  if (query.low) parts.push('at lowest')
  if (query.drop) parts.push(`down ${query.drop[1]}% in ${query.drop[0]}`)
  return `${CATEGORY_NAMES[category]}${parts.length ? `: ${parts.join(', ')}` : ''}`.slice(0, 200)
}
