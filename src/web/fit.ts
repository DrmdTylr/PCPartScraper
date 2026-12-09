// How a part would fit a build (T-309): used to sort a category while choosing a part for a build, fitting parts first.
import type { Bench } from '../bench/bench.ts'
import type { IndexProduct } from '../publish/bundle.ts'
import type { Category } from '../shared/types.ts'
import { checkBuild, type Check, type Parts } from './compat.ts'

export type Fit = { status: Check['status'] | null; fails: Check[] }

/**
 * The checks the candidate changes, against the build with the candidate in its slot (added beside the others in a slot
 * that holds several): 'fail' if one of them fails, else 'unknown' if one cannot be told, else 'pass'; null when no check
 * involves it. Problems the build has without it do not count against it.
 */
export function fitOf(parts: Parts, category: Category, candidate: IndexProduct, many: boolean, bench: Bench | null): Fit {
  const without: Parts = { ...parts, [category]: many ? parts[category] ?? [] : [] }
  const before = new Map(checkBuild(without, bench).map((c) => [c.id, c.status]))
  const changed = checkBuild({ ...without, [category]: [...(without[category] ?? []), candidate] }, bench)
    .filter((c) => before.get(c.id) !== c.status)
  const fails = changed.filter((c) => c.status === 'fail')
  return { status: fails.length ? 'fail' : changed.some((c) => c.status === 'unknown') ? 'unknown' : changed.length ? 'pass' : null, fails }
}

/** Sort order: parts that fit, then those that may (a fact is missing, or nothing to check), then those that do not. */
export const fitRank = (f: Fit): number => (f.status === 'pass' ? 0 : f.status === 'fail' ? 2 : 1)
