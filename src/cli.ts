import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { scraped as shops } from './adapters/index.ts'
import { createFetcher } from './pipeline/fetcher.ts'
import { lock } from './pipeline/lock.ts'
import { scrape } from './pipeline/scrape.ts'
import { openStore } from './pipeline/store.ts'
import { CATEGORIES } from './shared/types.ts'

const { values } = parseArgs({
  options: { shop: { type: 'string' }, category: { type: 'string' }, accept: { type: 'boolean' } },
})
const chosen = values.shop ? shops.filter((s) => s.id === values.shop) : shops
const category = CATEGORIES.find((c) => c === values.category)
if (!chosen.length) throw new Error(`unknown shop, use one of: ${shops.map((s) => s.id).join(', ')}`)
if (values.category && !category) throw new Error(`unknown category, use one of: ${CATEGORIES.join(', ')}`)
if (values.accept && !(values.shop && category)) throw new Error('--accept needs --shop and --category')

const data = fileURLToPath(new URL('../data/', import.meta.url))
mkdirSync(data, { recursive: true })
const release = lock(`${data}scrape.lock`)
if (!release) {
  console.error('another scrape is running')
  process.exit(1)
}
const store = openStore(`${data}prices.db`)
try {
  const ok = await scrape(chosen, {
    store, get: createFetcher(), now: () => new Date().toISOString(), log: console.log, category, accept: values.accept ?? false,
  })
  process.exitCode = ok ? 0 : 1
} finally {
  store.close()
  release()
}
