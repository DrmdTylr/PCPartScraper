// A part's specs as the part page shows them, shared with the Compare page (T-349) so both read the same.
import type { IndexProduct } from '../publish/bundle.ts'
import type { Category } from '../shared/types.ts'
import { formatDay } from './components/bits.tsx'
import { SPECS } from './filters/defs.ts'
import { CATEGORY_NAMES } from './route.ts'

/** One spec as text: Yes or No for flags, with its unit for numbers; null when unknown. */
export function specText(p: IndexProduct, key: string, unit?: string): string | null {
  const v = p.specs[key] ?? p.filters[key]?.join(', ') ?? null
  return v === null || v === undefined || v === '' ? null : v === true ? 'Yes' : v === false ? 'No' : `${v}${unit && typeof v === 'number' ? ` ${unit}` : ''}`
}

/** The General specifications rows of a category: label, and the spec as text. */
export const generalSpecs = (category: Category) => SPECS[category].filter((d) => d.key !== 'perUnit')

/** The Product information rows: label, and the value as text or null when unknown. */
export function productInfo(p: IndexProduct, category: Category): [string, string | null][] {
  const since = p.offers.map((o) => o.since).sort()[0]
  return [
    ['Manufacturer', p.brand || null], ['Model', p.model ?? p.modelNumber ?? null],
    // The maker's variant name; else the version this part is among its family's versions.
    ['Variant', p.variant ?? p.version ?? null],
    // One code a line (white-space: pre-line).
    ['EAN', p.ean?.join('\n') || null], ['UPC', p.upc?.join('\n') || null], ['Category', CATEGORY_NAMES[category]],
    ['Shops', String(new Set(p.offers.map((o) => o.shop)).size)], ['Tracked since', since ? formatDay(since) : null],
  ]
}
