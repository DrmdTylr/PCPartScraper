import type { Product } from '../derive/products.ts'
import { CATEGORIES, type Category } from '../shared/types.ts'
import { post, safe } from './alerts.ts'
import type { Store } from './store.ts'

const NAMES: Record<Category, string> = { cpu: 'CPUs', motherboard: 'Motherboards', ram: 'RAM', storage: 'Storage', gpu: 'GPUs', psu: 'PSUs', cooler: 'CPU coolers', case: 'Cases' }
const TOP_REASONS = 8
/** The misc parts of the last run, to tell which are new. */
const LAST = 'misc-ids'

/**
 * A Discord message about the misc parts (outside a filter's options, so hidden unless Misc is ticked): how many per
 * category, the commonest reasons, and a link to the page listing them all. Null when there are none.
 */
export function miscSummary(products: Product[], site: string, before: Set<string>): string | null {
  const misc = products.filter((p) => p.miscWhy?.length)
  if (!misc.length) return null
  const fresh = misc.filter((p) => !before.has(p.id)).length
  const perCategory = CATEGORIES.flatMap((c) => {
    const n = misc.filter((p) => p.category === c).length
    return n ? [`${NAMES[c]} ${n}`] : []
  })
  const reasons = new Map<string, number>()
  for (const p of misc) for (const r of new Set(p.miscWhy)) reasons.set(r, (reasons.get(r) ?? 0) + 1)
  const top = [...reasons].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, TOP_REASONS)
  return [
    `**${misc.length} misc parts**, ${fresh} new since the last summary. They are hidden on the site unless Misc is ticked.`,
    perCategory.join(' · '),
    'Commonest reasons:',
    ...top.map(([r, n]) => `- ${n} × ${safe(r)}`),
    ...(reasons.size > TOP_REASONS ? [`- and ${reasons.size - TOP_REASONS} other reasons`] : []),
    `Every misc part, with its shops and reasons: <${site}#/misc>`,
  ].join('\n').slice(0, 1900)
}

/** Sends the summary when misc parts have appeared that the last run did not have. True if sent. */
export async function sendMiscSummary(
  products: Product[],
  o: { store: Store; webhook: string | undefined; site: string; fetch?: typeof fetch },
): Promise<boolean> {
  if (!o.webhook) return false
  const ids = products.filter((p) => p.miscWhy?.length).map((p) => p.id).sort()
  const last = o.store.setting(LAST)
  const before = new Set(last ? (JSON.parse(last) as string[]) : [])
  const text = ids.some((id) => !before.has(id)) ? miscSummary(products, o.site, before) : null
  if (text) await post(o.webhook, text, { fetch: o.fetch })
  o.store.saveSetting(LAST, JSON.stringify(ids))
  return text !== null
}
