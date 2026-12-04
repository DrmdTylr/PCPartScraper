import test from 'node:test'
import assert from 'node:assert/strict'
import type { IndexOffer, IndexProduct, Manifest } from '../publish/bundle.ts'
import { buildHistory, changeOver, lineOf, partHistory, totalOf, type PartHistory } from './builds.ts'
import type { BuildItem } from '../worker/api.ts'
import { toRows } from './rows.ts'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-04T12:00:00Z')
const ago = (days: number) => new Date(NOW - days * DAY).toISOString()
const manifest = { rates: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [ago(i).slice(0, 10), 1.2])), shops: [] } as unknown as Manifest
const offer = (shop: string, price: number | null, o: Partial<IndexOffer> = {}): IndexOffer =>
  ({ shop, sku: `${shop}1`, url: 'https://x.test/', price, currency: 'EUR', inStock: true, lastSeen: ago(0.1), trend: [], low: null, ...o }) as IndexOffer
const product = (id: string, offers: IndexOffer[]) => ({ id, category: 'storage', name: id, brand: 'X', specs: {}, filters: {}, offers }) as unknown as IndexProduct
const item = (partId: string, o: Partial<BuildItem> = {}): BuildItem => ({ id: 1, category: 'storage', partId, label: partId, quantity: 1, shop: null, ...o })

test('a part is priced as its card is, or at its pinned shop; two of it count twice', () => {
  const rows = toRows([product('d1', [offer('elm', 10000), offer('oak', 9000), offer('ash', 8000, { inStock: false })])], manifest, NOW)
  assert.deepEqual([lineOf(item('d1'), rows, manifest, NOW).each, lineOf(item('d1'), rows, manifest, NOW).offer?.shop], [9000, 'oak'])
  const pinned = lineOf(item('d1', { shop: 'elm', quantity: 2 }), rows, manifest, NOW)
  assert.deepEqual([pinned.each, pinned.price, pinned.offer?.shop], [10000, 20000, 'elm'])
  // Pinned to a shop that has it out of stock: no price, rather than another shop's.
  assert.equal(lineOf(item('d1', { shop: 'ash' }), rows, manifest, NOW).price, null)
  assert.deepEqual(lineOf(item('gone'), rows, manifest, NOW), { item: item('gone'), row: null, offer: null, each: null, price: null })
})

test('the total counts what has a price and says how many parts have none', () => {
  const rows = toRows([product('a', [offer('elm', 5000)]), product('b', [offer('elm', null, { inStock: false })])], manifest, NOW)
  const lines = [lineOf(item('a', { quantity: 2 }), rows, manifest, NOW), lineOf(item('b'), rows, manifest, NOW), lineOf(item('c'), rows, manifest, NOW)]
  assert.deepEqual(totalOf(lines), { total: 10000, missing: 2 })
})

const seg = (fromDays: number, toDays: number, eur: number) => ({ from: NOW - fromDays * DAY, to: NOW - toDays * DAY, eur })

test('the history adds each part\'s cheapest price per day, times its quantity', () => {
  const parts: PartHistory[] = [
    { item: item('a'), name: 'A', offers: [[seg(5, 2, 1000), seg(2, 0, 800)], [seg(5, 0, 900)]] },
    { item: item('b', { quantity: 2 }), name: 'B', offers: [[seg(5, 0, 500)]] },
  ]
  const days = buildHistory(parts, NOW)
  assert.equal(days.length, 6)
  assert.deepEqual(days.at(-1), { at: NOW, parts: [800, 1000], total: 1800 })
  assert.deepEqual(days[1]!.parts, [900, 1000])
  assert.equal(changeOver(days, 3), -100)
})

test('a day on which a part has no price has no total: a gap, not a fall', () => {
  const parts: PartHistory[] = [
    { item: item('a'), name: 'A', offers: [[seg(5, 0, 1000)]] },
    // Out of stock from three days ago to one day ago.
    { item: item('b'), name: 'B', offers: [[seg(5, 3.2, 500), seg(0.9, 0, 400)]] },
  ]
  const days = buildHistory(parts, NOW)
  assert.deepEqual(days.map((d) => d.total), [1500, 1500, null, null, 1400, 1400])
  assert.deepEqual(days[2]!.parts, [1000, null])
  assert.equal(changeOver(days, 2), null)
})

test('a part added today brings its earlier prices; only the pinned shop\'s when pinned', () => {
  const p = product('a', [offer('elm', 1000, { lastSeen: ago(0.1) }), offer('oak', 900, { sku: 'oak1' })])
  const history = [
    { shop: 'elm', sku: 'elm1', title: '', points: [{ at: ago(10), price: 1000, inStock: true }] },
    { shop: 'oak', sku: 'oak1', title: '', points: [{ at: ago(10), price: 900, inStock: true }] },
  ]
  assert.equal(partHistory(item('a'), 'A', p.offers, history, manifest).offers.length, 2)
  const pinned = partHistory(item('a', { shop: 'elm' }), 'A', p.offers, history, manifest)
  assert.equal(buildHistory([pinned], NOW)[0]!.total, 1000)
  assert.equal(buildHistory([pinned], NOW).length, 11)
})

test('the days before every part had a price are left out', () => {
  const parts: PartHistory[] = [
    { item: item('a'), name: 'A', offers: [[seg(20, 0, 1000)]] },
    { item: item('b'), name: 'B', offers: [[seg(2.2, 0, 500)]] },
  ]
  assert.deepEqual(buildHistory(parts, NOW).map((d) => d.total), [1500, 1500, 1500])
  assert.deepEqual(buildHistory([{ item: item('a'), name: 'A', offers: [[]] }], NOW), [])
})
