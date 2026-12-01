// Multi-run behaviour of the whole pipeline, from the foundation review.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createFetcher, Refused } from './fetcher.ts'
import { lock } from './lock.ts'
import { scrape } from './scrape.ts'
import { openStore, type Store } from './store.ts'
import type { Category, Listing, Page, Shop } from '../shared/types.ts'

type Stock = Partial<Record<Category, Record<string, number>>>

function harness(store: Store = openStore(':memory:')) {
  let hour = 0
  const state: { stock: Stock; page: Partial<Page> } = { stock: {}, page: {} }
  const shop: Shop = {
    id: 's', name: 'S', country: 'GB', host: 's.test', currency: 'GBP', vat: 0.2,
    start: { cpu: ['https://s.test/cpu'], gpu: ['https://s.test/gpu'] },
    parse: (_h, _u, category) => {
      const listings = Object.entries(state.stock[category] ?? {}).map(([sku, price]): Listing => ({
        shop: 's', sku, category, title: sku, url: `https://s.test/${sku}`, price, currency: 'GBP', inStock: true,
      }))
      return { listings, seen: listings.map((l) => l.sku), invalid: 0, next: null, ...state.page }
    },
  }
  const go = (stock: Stock, o: { accept?: boolean; page?: Partial<Page>; category?: Category; both?: boolean } = {}) => {
    state.stock = stock
    state.page = o.page ?? {}
    hour++
    return scrape([shop], {
      store, get: async () => '', log: () => {}, accept: o.accept ?? false, category: o.both ? undefined : o.category ?? 'cpu',
      now: () => new Date(Date.UTC(2026, 0, 1, hour)).toISOString(),
    })
  }
  const price = (sku: string, category: Category = 'cpu') => store.current('s', category).find((l) => l.sku === sku)?.price
  return { store, go, price }
}
const many = (n: number, price: (i: number) => number) =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, price(i)]))

test('a held price is stored only when a later run repeats it', async () => {
  const { go, price } = harness()
  await go({ cpu: { a: 10000 } })
  await go({ cpu: { a: 1000 } })
  assert.equal(price('a'), 10000)
  await go({ cpu: { a: 1000 } })
  assert.equal(price('a'), 1000)
})

test('a returning listing is compared with its last known price', async () => {
  const { go, price } = harness()
  await go({ cpu: { a: 10000, b: 100, c: 100, d: 100, e: 100 } })
  for (let i = 0; i < 3; i++) await go({ cpu: { b: 100, c: 100, d: 100, e: 100 } })
  assert.equal(price('a'), undefined)
  await go({ cpu: { a: 1000, b: 100, c: 100, d: 100, e: 100 } })
  assert.equal(price('a'), undefined)
  await go({ cpu: { a: 1000, b: 100, c: 100, d: 100, e: 100 } })
  assert.equal(price('a'), 1000)
})

test('a listing shown under a second category cannot bypass the hold', async () => {
  const { go, price } = harness()
  await go({ cpu: { a: 10000 } })
  await go({ gpu: { a: 3000, g: 100 } }, { category: 'gpu' })
  assert.equal(price('a'), 10000)
  assert.equal(price('g', 'gpu'), 100)
})

test('one run showing the same odd price in both categories does not confirm itself', async () => {
  const { go, price } = harness()
  await go({ cpu: { a: 10000 }, gpu: { g: 100 } }, { both: true })
  await go({ cpu: { a: 3000 }, gpu: { g: 100, a: 3000 } }, { both: true })
  assert.equal(price('a'), 10000)
})

test('a SKU in two categories in one run does not lose a category', async () => {
  const store = openStore(':memory:')
  const at = '2026-01-01T00:00:00Z'
  const l = (category: Category, price: number): Listing => ({
    shop: 's', sku: 'a', category, title: 'a', url: 'https://s.test/a', price, currency: 'GBP', inStock: true,
  })
  for (const [c, p] of [['cpu', 100], ['gpu', 110]] as const) {
    store.commitRun({ shop: 's', category: c, at, complete: true, short: false, listings: [l(c, p)], hold: [], seen: ['a'] })
  }
  assert.equal(store.current('s', 'cpu')[0]?.price, 110)
})

test('a short run removes nothing, but a lasting smaller range becomes the new normal', async () => {
  const { go, store } = harness()
  for (let i = 0; i < 3; i++) await go({ cpu: many(100, () => 100) })
  for (let i = 0; i < 3; i++) await go({ cpu: many(60, () => 100) })
  assert.equal(store.current('s', 'cpu').length, 100)
  for (let i = 0; i < 12; i++) await go({ cpu: many(60, () => 100) })
  assert.equal(store.current('s', 'cpu').length, 60)
})

test('a partial crawl never counts towards the normal size', async () => {
  const { go, store } = harness()
  await go({ cpu: many(100, () => 100) })
  for (let i = 0; i < 15; i++) await go({ cpu: many(20, () => 100) }, { page: { partial: true } })
  assert.equal(store.current('s', 'cpu').length, 100)
})

test('an unreadable card is not a missing listing', async () => {
  const { go, store } = harness()
  const all = many(50, () => 100)
  await go({ cpu: all })
  const { p0: _gone, ...rest } = all
  for (let i = 0; i < 4; i++) await go({ cpu: rest }, { page: { seen: Object.keys(all), invalid: 1 } })
  assert.equal(store.current('s', 'cpu').length, 50)
})

test('lastSeen moves only when the price was read', async () => {
  const { go, store } = harness()
  await go({ cpu: { a: 100, b: 100 } }, { page: { partial: true } })
  await go({ cpu: { b: 100 } }, { page: { partial: true } })
  const seen = Object.fromEntries(store.current('s', 'cpu').map((l) => [l.sku, l.lastSeen]))
  assert.equal(seen.a, '2026-01-01T01:00:00.000Z')
  assert.equal(seen.b, '2026-01-01T02:00:00.000Z')
})

test('accept lets a sale through but still holds single odd prices', async () => {
  const { go, price } = harness()
  await go({ cpu: many(30, () => 10000) })
  assert.equal(await go({ cpu: many(30, (i) => (i ? 8500 : 100)) }), false)
  assert.equal(await go({ cpu: many(30, (i) => (i ? 8500 : 100)) }, { accept: true }), true)
  assert.equal(price('p1'), 8500)
  assert.equal(price('p0'), 10000)
})

test('accept does not store a run full of unreadable rows', async () => {
  const { go } = harness()
  assert.equal(await go({ cpu: many(10, () => 100) }, { accept: true, page: { invalid: 10 } }), false)
})

test('a future-dated run does not freeze later prices', async () => {
  const { store, price, go } = harness()
  const l: Listing = { shop: 's', sku: 'a', category: 'cpu', title: 'a', url: 'https://s.test/a', price: 10000, currency: 'GBP', inStock: true }
  store.commitRun({ shop: 's', category: 'cpu', at: '2030-01-01T00:00:00Z', complete: true, short: false, listings: [l], hold: [], seen: ['a'] })
  await go({ cpu: { a: 9000 } })
  assert.equal(price('a'), 9000)
  await go({ cpu: { a: 9000 } })
  assert.equal(store.history('s', 'a').length, 2)
})

test('a database without last_seen is upgraded', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'db-')), 'p.db')
  const old = new DatabaseSync(file)
  old.exec(`CREATE TABLE listing (shop TEXT NOT NULL, sku TEXT NOT NULL, category TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL,
    currency TEXT NOT NULL, mpn TEXT, ean TEXT, first_seen TEXT NOT NULL, misses INTEGER NOT NULL DEFAULT 0, gone INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (shop, sku)) STRICT;
    CREATE TABLE price (shop TEXT NOT NULL, sku TEXT NOT NULL, at TEXT NOT NULL, price INTEGER, in_stock INTEGER, PRIMARY KEY (shop, sku, at)) STRICT;
    INSERT INTO listing (shop, sku, category, title, url, currency, first_seen) VALUES ('s','a','cpu','t','u','GBP','2026-01-01');
    INSERT INTO price VALUES ('s','a','2026-01-01',100,1);`)
  old.close()
  const store = openStore(file)
  assert.equal(store.current('s', 'cpu')[0]?.lastSeen, '2026-01-01')
  store.close()
})

test('lock: a reused pid expires, a fresh empty file does not', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'lock-')), 'x.lock')
  writeFileSync(file, String(process.pid))
  assert.equal(lock(file), null)
  const old = new Date(Date.now() - 4 * 3600_000)
  utimesSync(file, old, old)
  const release = lock(file)
  assert.ok(release)
  release()
  writeFileSync(file, '')
  assert.equal(lock(file), null)
})

function fetcher(routes: Record<string, [number, string, Record<string, string>?]>) {
  const seen: string[] = []
  const get = createFetcher({
    fetch: (async (u: string | URL | Request) => {
      seen.push(String(u))
      const r = routes[String(u)] ?? [404, '']
      return new Response(r[1], { status: r[0], headers: r[2] })
    }) as typeof fetch,
    sleep: async () => {}, now: () => 0,
  })
  return { get, seen }
}
for (const after of ['3600', new Date(3600_000).toUTCString()]) {
  test(`a long Retry-After (${after}) stops the shop`, async () => {
    const { get, seen } = fetcher({ 'https://x.test/a': [503, '', { 'retry-after': after }] })
    await assert.rejects(get('https://x.test/a', 'x.test'), Refused)
    const n = seen.length
    await assert.rejects(get('https://x.test/b', 'x.test'), Refused)
    assert.equal(seen.length, n)
  })
}

for (const robots of ['<!DOCTYPE html><title>Just a moment...</title>', '<html><body>hello</body></html>', 'User-agent: *\nCrawl-delay: 1000000000']) {
  test(`robots.txt that is ${robots.slice(0, 40)} refuses`, async () => {
    const { get } = fetcher({ 'https://x.test/robots.txt': [200, robots], 'https://x.test/a': [200, 'hi'] })
    await assert.rejects(get('https://x.test/a', 'x.test'), Refused)
  })
}

test('a challenge page stops later requests', async () => {
  const { get, seen } = fetcher({ 'https://x.test/a': [200, '<title>Just a moment...</title>'] })
  await assert.rejects(get('https://x.test/a', 'x.test'), Refused)
  const n = seen.length
  await assert.rejects(get('https://x.test/b', 'x.test'), Refused)
  assert.equal(seen.length, n)
})
