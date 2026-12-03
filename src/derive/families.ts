import { createHash } from 'node:crypto'
import type { Category } from '../shared/types.ts'

/** Categories whose versions are grouped; the owner started with supplies (more once the grouping has been checked). */
const GROUPED = new Set<Category>(['psu'])

/** Words in a model that tell versions of one supply apart (RM750x SHIFT White, RM750x 2021) rather than name it. */
const VERSION_WORD = /^(?:(?:19|20)\d\d|black|white|snow|ice|pink|grey|gray|silver|schwarz|wei(?:ß|ss)|shift|side|interface|v\d|ii|iii|iv|atx|3\.\d|pcie|5\.\d|new|rev\.?)$/i

type Member = {
  category: Category; brand: string; specs: Record<string, unknown>; filters: Record<string, string[]>; model?: string
  family?: string; familyCore?: string; version?: string
}

/**
 * Ties the versions of one supply together: the same maker, wattage and core model (the model words left once version
 * words are taken out). Each version stays its own product with its own prices; it gains a family id, the core model to
 * name the family by, and a version label from its version words and any year in its catalogue name or shop title.
 * A family needs two or more versions.
 */
export function assignFamilies<T extends Member>(products: T[], sourceOf: (p: T) => string): void {
  const groups = new Map<string, { core: string; members: T[] }>()
  for (const p of products) {
    if (!GROUPED.has(p.category) || !p.model || typeof p.specs.wattage !== 'number') continue
    const core = p.model.split(' ').filter((w) => !VERSION_WORD.test(w)).join(' ')
    if (!core) continue
    const key = [p.category, p.brand.toLowerCase(), p.specs.wattage, core.toLowerCase()].join('|')
    const g = groups.get(key) ?? { core, members: [] }
    g.members.push(p)
    groups.set(key, g)
  }
  for (const [key, { core, members }] of groups) {
    if (members.length < 2) continue
    const id = createHash('sha256').update(key).digest('hex').slice(0, 12)
    // Facts that differ between the versions go in the label too (CX550 Bronze and CX550 Silver); not stated is no difference.
    const differ = ['efficiency', 'modular'].filter((k) => new Set(members.flatMap((m) => m.filters[k]?.join('/') ?? [])).size > 1)
    for (const p of members) {
      const words = p.model!.split(' ').filter((w) => VERSION_WORD.test(w) && !/^(?:(?:19|20)\d\d|black|schwarz)$/i.test(w))
      const year = sourceOf(p).match(/(?<![\d.])(?:19|20)\d\d(?![\d.,]|\s?w\b)/i)?.[0]
      p.family = id
      p.familyCore = core
      const facts = differ.map((k) => p.filters[k]?.join('/')).map((v) => (v === 'Full' ? 'Fully Modular' : v))
      p.version = [year, ...words.map((w) => (/^3\.\d$/.test(w) && !words.some((x) => /^atx$/i.test(x)) ? `ATX ${w}` : w)), ...facts].filter(Boolean).join(' ') || 'Standard'
    }
  }
}
