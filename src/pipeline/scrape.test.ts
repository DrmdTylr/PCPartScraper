import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Refused } from './fetcher.ts'
import { lock } from './lock.ts'
import { scrape } from './scrape.ts'
import { openStore } from './store.ts'
import type { Shop } from '../shared/types.ts'

const shop = (id: string, prices: number[]): Shop => ({
  id, name: id, country: 'GB', host: `${id}.test`, currency: 'GBP', vat: 0.2,
  start: { cpu: [`https://${id}.test/cpu`], gpu: [`https://${id}.test/gpu`] },
  parse: (_h, _u, category) => ({
    invalid: 0, next: null,
    listings: prices.map((price, i) => ({
      shop: id, sku: `${category}${i}`, category, title: 't', url: `https://${id}.test/${i}`, price, currency: 'GBP' as const, inStock: true,
    })),
    seen: prices.map((_, i) => `${category}${i}`),
  }),
})
const opts = (store: ReturnType<typeof openStore>, at: string) => ({ store, now: () => at, log: () => {} })

test('one shop refusing leaves the others stored and reports failure', async () => {
  const store = openStore(':memory:')
  const seen: string[] = []
  const ok = await scrape([shop('bad', [1]), shop('good', [100])], {
    ...opts(store, '2026-12-01T00:00:00Z'),
    get: async (url) => {
      seen.push(url)
      if (url.includes('bad')) throw new Refused('HTTP 403')
      return ''
    },
  })
  assert.equal(ok, false)
  assert.equal(store.current('good', 'cpu').length, 1)
  assert.equal(store.current('good', 'gpu').length, 1)
  assert.equal(seen.filter((u) => u.includes('bad')).length, 1, 'a refusal stops the shop')
  assert.match(store.runs().find((r) => r.shop === 'bad')?.status ?? '', /refused: HTTP 403/)
})

test('an ordinary error skips one category only', async () => {
  const store = openStore(':memory:')
  const ok = await scrape([shop('s', [100])], {
    ...opts(store, '2026-12-01T00:00:00Z'),
    get: async (url) => {
      if (url.endsWith('cpu')) throw new Error('timeout')
      return ''
    },
  })
  assert.equal(ok, false)
  assert.equal(store.current('s', 'gpu').length, 1)
})

test('a guarded run is not stored unless accepted', async () => {
  const store = openStore(':memory:')
  const get = async () => ''
  const many = Array.from({ length: 30 }, () => 10000)
  const sale = many.map(() => 8000)
  assert.equal(await scrape([shop('s', many)], { ...opts(store, '2026-12-01T00:00:00Z'), get }), true)
  assert.equal(await scrape([shop('s', sale)], { ...opts(store, '2026-12-01T06:00:00Z'), get }), false)
  assert.equal(store.current('s', 'cpu')[0]?.price, 10000)
  assert.equal(await scrape([shop('s', sale)], { ...opts(store, '2026-12-01T12:00:00Z'), get, accept: true }), true)
  assert.equal(store.current('s', 'cpu')[0]?.price, 8000)
})

test('only the requested category is read', async () => {
  const store = openStore(':memory:')
  await scrape([shop('s', [100])], { ...opts(store, '2026-12-01T00:00:00Z'), get: async () => '', category: 'gpu' })
  assert.equal(store.current('s', 'cpu').length, 0)
  assert.equal(store.current('s', 'gpu').length, 1)
})

test('lock refuses a live process and replaces a dead one', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'lock-')), 'x.lock')
  const release = lock(file)
  assert.ok(release)
  assert.equal(lock(file), null)
  release()
  assert.equal(existsSync(file), false)
  writeFileSync(file, '999999999')
  const again = lock(file)
  assert.ok(again)
  assert.equal(readFileSync(file, 'utf8'), String(process.pid))
  again()
})
