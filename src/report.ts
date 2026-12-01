// Match rates per shop and category, plus a sample for checking by hand.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { shops } from './adapters/index.ts'
import { loadCatalog } from './catalog/catalog.ts'
import { createMatcher } from './match/matcher.ts'
import { openStore } from './pipeline/store.ts'
import { CATEGORIES, type Listing } from './shared/types.ts'

const parts = loadCatalog()
const names = new Map(parts.map((p) => [p.id, p.name]))
const match = createMatcher(parts, JSON.parse(readFileSync(new URL('./match/overrides.json', import.meta.url), 'utf8')))
const store = openStore(fileURLToPath(new URL('../data/prices.db', import.meta.url)))

const rows = []
const matched: { l: Listing; how: string; name: string }[] = []
const conflicts: Listing[] = []
for (const shop of shops) {
  for (const category of CATEGORIES) {
    const listings = store.current(shop.id, category)
    const how: Record<string, number> = {}
    for (const l of listings) {
      const m = match(l)
      how[m.how] = (how[m.how] ?? 0) + 1
      if (m.partId) matched.push({ l, how: m.how, name: names.get(m.partId) ?? '' })
      if (m.how === 'conflict') conflicts.push(l)
    }
    const hits = listings.length - (how.none ?? 0) - (how.conflict ?? 0)
    rows.push({ shop: shop.id, category, listings: listings.length, matched: `${Math.round((100 * hits) / (listings.length || 1))}%`, ...how })
  }
}
console.table(rows)
const every = (n: number) => (_: unknown, i: number, a: unknown[]) => i % Math.max(1, Math.floor(a.length / n)) === 0
console.log('\nSample matches')
for (const m of matched.filter(every(45))) console.log(`${m.l.shop} ${m.how} | ${m.l.title}\n    -> ${m.name}`)
console.log('\nSample conflicts')
for (const l of conflicts.filter(every(12))) console.log(`${l.shop} ${l.category} | ${l.title} | ${l.mpn ?? ''}`)
store.close()
