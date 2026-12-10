// Compare (T-349): on the part page and, behind More options, on part cards (T-388).
import type { Category } from '../../shared/types.ts'
import { lastComparison, withPart } from '../compare.ts'
import { compareLink } from '../route.ts'

/** Opens the Compare page with this part added to the last comparison of its kind, while it has room. */
export function CompareButton({ category, id, name }: { category: Category; id: string; name: string }) {
  const { comparison, added } = withPart(lastComparison(), category, id)
  const there = comparison.ids.includes(id)
  // Compared: already in the comparison; Compare (full): four others are, so it opens without this one.
  const label = there ? (added ? 'Compare' : 'Compared') : 'Compare (full)'
  return <a className="button track-button compare-button" href={compareLink(comparison.category, comparison.ids)} aria-label={`${label}: ${name}`}>{label}</a>
}
