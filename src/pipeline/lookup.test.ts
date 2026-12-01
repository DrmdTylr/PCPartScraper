import test from 'node:test'
import assert from 'node:assert/strict'
import { alternate } from '../adapters/alternate.ts'
import { overclockers } from '../adapters/overclockers.ts'
import { Refused } from './fetcher.ts'
import { lookup } from './lookup.ts'
import { openStore } from './store.ts'
import type { Listing, Shop } from '../shared/types.ts'

test('overclockers: barcode only, its mpn field is its own SKU', () => {
  const html = '<script type="application/ld+json">{"@type":"Product","mpn":"CA-05Y-AS","sku":"CA-05Y-AS","gtin":"4711081722915"}</script>'
  assert.deepEqual(overclockers.parseProduct!(html), { ean: '04711081722915' })
})
test('alternate: maker part number and barcode from the specification table', () => {
  const html = `<table><tr><td class="c1">EAN</td><td class="c4">4711475643505</td></tr>
    <tr><td class="c1">Hersteller-Nr.</td><td class="c4"> PS-SFX-0850 </td></tr></table>`
  assert.deepEqual(alternate.parseProduct!(html), { ean: '04711475643505', mpn: 'PS-SFX-0850' })
})
test('an invalid barcode is dropped', () => {
  assert.deepEqual(alternate.parseProduct!('<td>EAN</td><td>1234567890123</td>'), {})
})

const item = (sku: string): Listing => ({
  shop: 's', sku, category: 'psu', title: `PSU ${sku} 850W`, url: `https://s.test/${sku}`, price: 100, currency: 'GBP', inStock: true,
})
const shop: Shop = {
  id: 's', name: 'S', country: 'GB', host: 's.test', currency: 'GBP', vat: 0.2, start: {},
  parse: () => ({ listings: [], seen: [], invalid: 0, next: null }),
  parseProduct: (html) => (html ? { ean: html } : {}),
}
function setup(skus: string[]) {
  const store = openStore(':memory:')
  store.commitRun({ shop: 's', category: 'psu', at: '2026-01-01T00:00:00Z', complete: true, short: false, listings: skus.map(item), hold: [], seen: skus })
  const seen: string[] = []
  const run = (now: string, o: { limit?: number; wanted?: (l: Listing) => boolean; fail?: Error } = {}) =>
    lookup([shop], {
      store, now: () => now, limit: o.limit ?? 99, wanted: o.wanted ?? (() => true), log: () => {},
      get: async (url) => {
        seen.push(url)
        if (o.fail) throw o.fail
        return '00730143315289'
      },
    })
  return { store, seen, run }
}

test('found barcodes appear on listings and are never fetched again', async () => {
  const { store, seen, run } = setup(['a'])
  await run('2026-01-01T00:00:00Z')
  assert.equal(store.current('s', 'psu')[0]?.ean, '00730143315289')
  await run('2026-03-01T00:00:00Z')
  assert.equal(seen.length, 1)
})
test('a later crawl without a barcode does not lose it', async () => {
  const { store, run } = setup(['a'])
  await run('2026-01-01T00:00:00Z')
  store.commitRun({ shop: 's', category: 'psu', at: '2026-01-02T00:00:00Z', complete: true, short: false, listings: [item('a')], hold: [], seen: ['a'] })
  assert.equal(store.current('s', 'psu')[0]?.ean, '00730143315289')
})
test('only wanted listings, up to the limit', async () => {
  const { seen, run } = setup(['a', 'b', 'c', 'd'])
  await run('2026-01-01T00:00:00Z', { wanted: (l) => l.sku !== 'a', limit: 2 })
  assert.deepEqual(seen, ['https://s.test/b', 'https://s.test/c'])
})
test('a failure is retried after 7 days, not before', async () => {
  const { seen, run } = setup(['a'])
  await run('2026-01-01T00:00:00Z', { fail: new Error('HTTP 404') })
  await run('2026-01-07T00:00:00Z')
  assert.equal(seen.length, 1)
  await run('2026-01-08T00:00:01Z')
  assert.equal(seen.length, 2)
})
test('being offline stops the shop and marks nothing', async () => {
  const { seen, run } = setup(['a', 'b'])
  await run('2026-01-01T00:00:00Z', { fail: new Error('fetch failed') })
  assert.equal(seen.length, 1)
  await run('2026-01-01T01:00:00Z')
  assert.equal(seen.length, 3)
})
test('a refusal stops the shop and is not held against the listing', async () => {
  const { seen, run } = setup(['a', 'b'])
  await run('2026-01-01T00:00:00Z', { fail: new Refused('HTTP 403') })
  assert.equal(seen.length, 1)
  await run('2026-01-02T00:00:00Z')
  assert.equal(seen.length, 3)
})
