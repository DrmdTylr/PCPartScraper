import test from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { alternate } from '../adapters/alternate.ts'
import { overclockers } from '../adapters/overclockers.ts'
import { scan } from '../adapters/scan.ts'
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
  const run = (now: string, o: { limit?: number | ((s: Shop) => number); wanted?: (l: Listing) => boolean; fail?: Error } = {}) =>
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
test('the limit can be set per shop', async () => {
  const { seen, run } = setup(['a', 'b', 'c', 'd'])
  await run('2026-01-01T00:00:00Z', { limit: (s) => (s.id === 's' ? 3 : 1) })
  assert.equal(seen.length, 3)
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

test('overclockers and scan: the specification table, without group headings; scan has its barcode only there', () => {
  const oc = `<div id="product-detail-content-accordion-body-id-specification"><table class="table"><tbody>
    <tr class="spec-lvl-0"><td colspan="2"><div class="fw-bold">Graphics Card</div></td></tr>
    <tr class="spec-lvl-1"><td><div class="small">GPU Model</div></td><td><div class="small">NVIDIA GeForce RTX 9999</div></td></tr>
    <tr class="spec-lvl-1"><td><div class="small">Length / Depth</div></td><td><div class="small"> 300 mm </div></td></tr>
    <tr class="spec-lvl-1"><td><div class="small">Empty</div></td><td><div class="small"></div></td></tr>
  </tbody></table></div><table><tr><td>Outside</td><td>not read</td></tr></table>`
  assert.deepEqual(overclockers.parseProduct!(oc), { specs: { 'GPU Model': 'NVIDIA GeForce RTX 9999', 'Length / Depth': '300 mm' } })
  const sc = `<div class="specifications hide"><table><tr><td>Socket</td><td>AM5</td></tr><tr><td>L3 Cache</td><td>N/A</td></tr>
    <tr><td>GTIN</td><td>730143315289</td></tr></table></div>`
  assert.deepEqual(scan.parseProduct!(sc), { ean: '00730143315289', specs: { Socket: 'AM5', GTIN: '730143315289' } })
})

test('a page read before specs were kept is read once more, then never again', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lookup-'))
  try {
    const path = join(dir, 'prices.db')
    const first = openStore(path)
    first.commitRun({ shop: 's', category: 'psu', at: '2026-01-01T00:00:00Z', complete: true, short: false, listings: [item('a')], hold: [], seen: ['a'] })
    first.close()
    // As a database from before T-099 holds it: a read page with no specs column.
    const old = new DatabaseSync(path)
    old.exec(`ALTER TABLE detail DROP COLUMN specs; INSERT INTO detail (shop, sku, at, ok, ean) VALUES ('s', 'a', '2026-01-01T00:00:00Z', 1, '00730143315289')`)
    old.close()
    const store = openStore(path)
    const seen: string[] = []
    const run = (now: string) => lookup([shop], { store, now: () => now, limit: 99, wanted: () => true, log: () => {}, get: async (url) => (seen.push(url), '00730143315289') })
    await run('2026-01-02T00:00:00Z')
    await run('2026-01-03T00:00:00Z')
    assert.equal(seen.length, 1)
    store.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
test('a failed read keeps what an earlier read found', () => {
  const { store } = setup(['a'])
  store.saveDetail({ shop: 's', sku: 'a', at: '2026-01-03T00:00:00Z', ok: true, ean: '00730143315289', specs: { Wattage: '850 W' } })
  store.saveDetail({ shop: 's', sku: 'a', at: '2026-01-04T00:00:00Z', ok: false })
  assert.deepEqual(store.current('s', 'psu')[0]?.specs, { Wattage: '850 W' })
  assert.equal(store.current('s', 'psu')[0]?.ean, '00730143315289')
})
