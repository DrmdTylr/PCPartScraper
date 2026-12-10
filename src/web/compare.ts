// The Compare page's state (T-349): which parts are compared lives in the link; the last comparison is also kept in the
// browser so the menu link and a part's Compare button return to it.
import type { Category } from '../shared/types.ts'
import { COMPARE_MAX } from './route.ts'
import { saved } from './saved.ts'

export type Comparison = { category: Category; ids: string[] }
const KEY = 'compare'

export function lastComparison(): Comparison | null {
  try {
    const v = JSON.parse(saved.get(KEY) ?? 'null') as Comparison | null
    return v && typeof v.category === 'string' && Array.isArray(v.ids) ? v : null
  } catch {
    return null
  }
}
export const keepComparison = (c: Comparison) => saved.set(KEY, JSON.stringify(c))

/**
 * The comparison a part's Compare button opens: the last one with this part added when it is the same category and has
 * room; a new one with only this part when the category differs. A full comparison is opened as it is.
 */
export function withPart(last: Comparison | null, category: Category, id: string): { comparison: Comparison; added: boolean } {
  if (!last || last.category !== category) return { comparison: { category, ids: [id] }, added: true }
  if (last.ids.includes(id)) return { comparison: last, added: false }
  if (last.ids.length >= COMPARE_MAX) return { comparison: last, added: false }
  return { comparison: { category, ids: [...last.ids, id] }, added: true }
}

/** Whether a row's values differ across the compared parts (Highlight differences): unknowns count as values. */
export const differs = (values: (string | null)[]) => values.length > 1 && new Set(values.map((v) => v ?? '')).size > 1
