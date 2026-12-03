import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { scraped as shops } from './adapters/index.ts'
import { loadCatalog } from './catalog/catalog.ts'
import { inScope, titleSpecs } from './derive/specs.ts'
import { createMatcher } from './match/matcher.ts'
import { createFetcher } from './pipeline/fetcher.ts'
import { lock } from './pipeline/lock.ts'
import { lookup } from './pipeline/lookup.ts'
import { openStore } from './pipeline/store.ts'
import { isExcluded } from './shared/money.ts'

const { values } = parseArgs({ options: { limit: { type: 'string', default: '300' } } })
const limit = Number(values.limit)
if (!Number.isInteger(limit) || limit < 1) throw new Error('--limit needs a whole number')

const data = fileURLToPath(new URL('../data/', import.meta.url))
const release = lock(`${data}scrape.lock`)
if (!release) {
  console.error('a scrape or lookup is running')
  process.exit(1)
}
const store = openStore(`${data}prices.db`)
try {
  const match = createMatcher(loadCatalog(), JSON.parse(readFileSync(new URL('./match/overrides.json', import.meta.url), 'utf8')))
  await lookup(shops, {
    store, get: createFetcher(), now: () => new Date().toISOString(), limit, log: console.log,
    wanted: (l) => !match(l).partId && !isExcluded(l.title) && inScope(l.category, l.title, titleSpecs(l.category, l.title)),
  })
} finally {
  store.close()
  release()
}
