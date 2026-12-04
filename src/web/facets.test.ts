import test from 'node:test'
import assert from 'node:assert/strict'
import { applyFilters, cleanQuery, emptyQuery, facetCounts, parseQuery, sortRows, toQuery, type FilterDef } from './facets.ts'
import { toRows, type Row } from './rows.ts'
import type { IndexOffer, IndexProduct, Manifest } from '../publish/bundle.ts'

const NOW = Date.parse('2026-06-15T12:00:00Z')
const none = { '24h': null, '7d': null, '30d': null, '90d': null }
const offer = (o: Partial<IndexOffer> = {}): IndexOffer => ({
  shop: 'a', sku: '1', url: 'https://a.test/1', price: 10000, currency: 'EUR', inStock: true, lastSeen: '2026-06-15T11:00:00Z',
  drops: none, low: null, since: '2026-06-01T00:00:00Z', trend: [], ...o,
})
const product = (id: string, o: Partial<IndexProduct> = {}): IndexProduct => ({
  id, category: 'gpu', name: id, brand: 'MSI', specs: { vram: 8 }, filters: { brand: ['MSI'], chipset: ['X'], rgb: ['Yes'] }, offers: [offer()], ...o,
})
const manifest: Manifest = {
  buildId: 'b', builtAt: '', counts: {} as Manifest['counts'], rates: { '2026-06-15': 1.2 }, runs: [], priceRows: 0,
  shops: [
    { id: 'a', name: 'Shop A', country: 'DE', host: 'a.test', currency: 'EUR' },
    { id: 'b', name: 'Shop B', country: 'GB', host: 'b.test', currency: 'GBP' },
  ],
}
const defs: FilterDef[] = [
  { key: 'brand', label: 'Brand', kind: 'choice', options: ['ASUS', 'MSI', 'Other'] }, { key: 'chipset', label: 'Chipset', kind: 'choice', options: ['X', 'Y'] },
  { key: 'vram', label: 'VRAM', kind: 'range' }, { key: 'rgb', label: 'RGB', kind: 'choice', options: ['Yes', 'No'] },
]
const rows = (...p: IndexProduct[]): Row[] => toRows(p, manifest, NOW)
const ids = (r: Row[]) => r.map((x) => x.id)
const q = (o: Partial<ReturnType<typeof emptyQuery>>) => ({ ...emptyQuery(), ...o })

test('OR inside a group, AND across groups', () => {
  const r = rows(product('1'), product('2', { filters: { brand: ['ASUS'], chipset: ['X'] } }), product('3', { filters: { brand: ['ASUS'], chipset: ['Y'] } }))
  assert.deepEqual(ids(applyFilters(r, q({ choices: { brand: ['MSI', 'ASUS'] } }), defs)), ['1', '2', '3'])
  assert.deepEqual(ids(applyFilters(r, q({ choices: { brand: ['ASUS'], chipset: ['X'] } }), defs)), ['2'])
})
test('ranges include their ends and leave unknown values out', () => {
  const r = rows(product('1'), product('2', { specs: { vram: 16 } }), product('3', { specs: { vram: null } }))
  assert.deepEqual(ids(applyFilters(r, q({ ranges: { vram: [8, 15] } }), defs)), ['1'])
  assert.deepEqual(ids(applyFilters(r, q({ ranges: { vram: [null, 16] } }), defs)), ['1', '2'])
})
test('a part that could not be placed is in no option, and choosing any option leaves it out', () => {
  const r = rows(product('1'), product('2', { filters: { brand: ['MSI'] } }))
  assert.deepEqual(ids(applyFilters(r, q({ choices: { chipset: ['X', 'Y'] } }), defs)), ['1'])
  assert.deepEqual([...facetCounts(r, emptyQuery(), defs).chipset!], [['X', 1]])
})
test('choices come from the option the part was put in, not its specifications', () => {
  const r = rows(product('1', { specs: { vram: 8, chipset: 'Y', rgb: false } }))
  assert.deepEqual(ids(applyFilters(r, q({ choices: { chipset: ['X'], rgb: ['Yes'] } }), defs)), ['1'])
})
test('a group is counted against the other groups, not itself', () => {
  const r = rows(product('1'), product('2', { filters: { brand: ['ASUS'], chipset: ['X'] } }), product('3', { filters: { brand: ['ASUS'], chipset: ['Y'] } }))
  const c = facetCounts(r, q({ choices: { brand: ['MSI'] } }), defs)
  assert.equal(c.brand!.get('ASUS'), 2)
  assert.equal(c.chipset!.get('X'), 1)
  assert.equal(c.chipset!.get('Y'), undefined)
})
test('price range uses the best current price in euro', () => {
  const r = rows(product('1'), product('2', { offers: [offer({ shop: 'b', currency: 'GBP', price: 10000 })] }))
  assert.equal(r[1]?.price, 12000)
  assert.deepEqual(ids(applyFilters(r, q({ ranges: { price: [110, null] } }), defs)), ['2'])
})
test('shop and country match any current offer', () => {
  const r = rows(product('1', { offers: [offer(), offer({ shop: 'b', currency: 'GBP' })] }), product('2'))
  assert.deepEqual(ids(applyFilters(r, q({ choices: { shop: ['b'] } }), defs)), ['1'])
  assert.deepEqual(ids(applyFilters(r, q({ choices: { country: ['GB'] } }), defs)), ['1'])
})
test('in stock, dropped and at low', () => {
  const r = rows(
    product('1', { offers: [offer({ inStock: false })] }),
    product('2', { offers: [offer({ drops: { ...none, '7d': { from: 12000, to: 10000, pct: 16.7 } } })] }),
    product('3', { offers: [offer({ low: { price: 10000, since: '', matches: false } })] }),
  )
  assert.deepEqual(ids(applyFilters(r, q({ stock: true }), defs)), ['2', '3'])
  assert.deepEqual(ids(applyFilters(r, q({ drop: ['7d', 10] }), defs)), ['2'])
  assert.deepEqual(ids(applyFilters(r, q({ drop: ['7d', 20] }), defs)), [])
  assert.deepEqual(ids(applyFilters(r, q({ low: true }), defs)), ['3'])
})
test('a stale drop or low does not count, and stale stock is not stock', () => {
  const old = { lastSeen: '2026-06-01T00:00:00Z', drops: { ...none, '7d': { from: 12000, to: 10000, pct: 16.7 } } }
  const r = rows(product('1', { offers: [offer(old)] }), product('2', { offers: [offer({ ...old, sku: 'x' }), offer({ inStock: false })] }))
  assert.deepEqual(ids(applyFilters(r, q({ drop: ['7d', 0] }), defs)), [])
  assert.deepEqual(ids(applyFilters(r, q({ stock: true }), defs)), [])
  assert.deepEqual(ids(applyFilters(r, q({ choices: { shop: ['a'] } }), defs)), ['2'])
})
test('search needs every word, in any order, ignoring case', () => {
  const r = rows(product('1', { name: 'MSI RTX 5070 Ventus' }), product('2', { name: 'MSI RTX 5080' }))
  assert.deepEqual(ids(applyFilters(r, q({ q: 'ventus 5070' }), defs)), ['1'])
})
test('a stale or out of stock part has no price and sorts last', () => {
  const r = rows(product('1', { offers: [offer({ lastSeen: '2026-06-01T00:00:00Z' })] }), product('2'))
  assert.equal(r[0]?.price, null)
  assert.deepEqual(ids(sortRows(r, 'price')), ['2', '1'])
  assert.deepEqual(ids(sortRows(r, '-price')), ['2', '1'])
})
test('most popular is the default: most shops first, then the cheapest', () => {
  assert.equal(emptyQuery().sort, '-shops')
  assert.equal(toQuery(emptyQuery()), '')
  const two = (id: string, price: number) => product(id, { offers: [offer({ price }), offer({ shop: 'b', sku: '2', price })] })
  const r = rows(product('one', { offers: [offer({ price: 100 })] }), two('dear', 50000), two('cheap', 20000))
  assert.deepEqual(ids(sortRows(r, emptyQuery().sort)), ['cheap', 'dear', 'one'])
})
test('price per unit', () => {
  const [r] = toRows([product('1', { category: 'storage', specs: { capacity: 2000 } })], manifest, NOW)
  assert.equal(r?.perUnit, 5000)
})
test('a link round-trips', () => {
  const query = q({ q: 'a b', choices: { brand: ['be quiet!', 'A&B,C'] }, ranges: { vram: [8, null], price: [100, 500] }, stock: true, low: true, drop: ['7d', 10], sort: '-price', page: 3 })
  assert.deepEqual(parseQuery(toQuery(query), defs), query)
})
test('nonsense in a link is ignored', () => {
  const p = parseQuery('brand=MSI&evil=1&vram=abc-&price=9-1&drop=99d:5&sort=__proto__&page=-4&__proto__=x', defs)
  assert.deepEqual(p, q({ choices: { brand: ['MSI'] } }))
})
test('values no part has are removed', () => {
  const r = rows(product('1'))
  assert.deepEqual(cleanQuery(q({ choices: { brand: ['MSI', 'Nope'], chipset: ['Gone'] } }), r, defs).choices, { brand: ['MSI'] })
})
test('5,000 parts filter and count within 250 ms', () => {
  const r = rows(...Array.from({ length: 5000 }, (_, i) => product(String(i), { specs: { vram: i % 32 }, filters: { brand: [`B${i % 20}`], chipset: [`C${i % 40}`], rgb: [i % 2 === 0 ? 'Yes' : 'No'] } })))
  const t = performance.now()
  const query = q({ choices: { brand: ['B1', 'B2', 'B3'] }, ranges: { vram: [4, 20] } })
  applyFilters(r, query, defs)
  facetCounts(r, query, defs)
  assert.ok(performance.now() - t < 250)
})
test('misc parts are hidden, and the box shows only them; counted for the box', () => {
  const r = rows(product('1'), product('2', { filters: { misc: ['Yes'] } }))
  assert.deepEqual(ids(applyFilters(r, emptyQuery(), defs)), ['1'])
  assert.deepEqual(ids(applyFilters(r, q({ misc: true }), defs)), ['2'])
  assert.equal(facetCounts(r, emptyQuery(), defs).misc!.get('Yes'), 1)
  assert.equal(parseQuery(toQuery(q({ misc: true })), defs).misc, true)
})
