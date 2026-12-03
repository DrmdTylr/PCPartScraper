import test from 'node:test'
import assert from 'node:assert/strict'
import { buildProducts } from './products.ts'
import type { Part } from '../catalog/catalog.ts'
import { createMatcher } from '../match/matcher.ts'
import type { StoredListing } from '../pipeline/store.ts'

const listing = (o: Partial<StoredListing>): StoredListing => ({
  shop: 's', sku: 'a', category: 'psu', title: 'Corsair RM850x 850W', url: 'https://s.test/a', price: 10000,
  currency: 'GBP', inStock: true, lastSeen: '2026-01-01T00:00:00Z', ...o,
})
const part: Part = {
  id: '01b18e41-6a82-45f2-ab4c-5f08e7983406', category: 'psu', name: 'Corsair RM850x', brand: 'Corsair',
  mpns: ['CP9020200'], eans: [], shopIds: {}, specs: { wattage: 850, modular: 'Full' },
}
const build = (listings: StoredListing[], parts: Part[] = [part]) =>
  buildProducts(listings, createMatcher(parts, {}), parts, () => [{ at: '2026-01-01T00:00:00Z', price: 10000, inStock: true }])

test('matched listings from two shops are one product with catalogue specs', () => {
  const [p, ...rest] = build([listing({ mpn: 'CP-9020200' }), listing({ shop: 't', mpn: 'CP9020200' })])
  assert.equal(rest.length, 0)
  assert.equal(p?.offers.length, 2)
  assert.equal(p?.specs.modular, 'Full')
  assert.equal(p?.offers[0]?.history.length, 1)
})
test('unmatched listings join only on the same valid barcode', () => {
  const ean = '00730143315289'
  assert.equal(build([listing({ ean }), listing({ shop: 't', ean })]).length, 1)
  assert.equal(build([listing({}), listing({ shop: 't' })]).length, 2)
  assert.equal(build([listing({ ean: '1' }), listing({ shop: 't', ean: '1' })]).length, 2)
})
test('the same barcode in two categories stays apart', () => {
  const ean = '00730143315289'
  assert.equal(build([listing({ ean }), listing({ shop: 't', ean, category: 'ram', title: 'Corsair 32GB DDR5 6000' })]).length, 2)
})
test('titles that contradict each other stay apart despite a shared barcode', () => {
  const ean = '00730143315289'
  assert.equal(build([listing({ ean }), listing({ shop: 't', ean, title: 'Corsair RM1000x 1000W' })]).length, 2)
})
test('a matched product also takes unmatched listings with its barcode only through the matcher', () => {
  const ean = '00730143315289'
  const out = build([listing({ mpn: 'CP-9020200', ean }), listing({ shop: 't', ean })])
  assert.equal(out.length, 1)
})
test('excluded and out of scope listings are left out', () => {
  assert.equal(build([listing({ title: 'B-Ware Corsair RM850x 850W' }), listing({ title: 'PSU cable' })]).length, 0)
})
test('supplies from makers not on the list are left out', () => {
  const titles = ['JUSTOP Black 750W PSU, ATX Power Supply', 'CiT FX Pro 600W ATX 80+ Bronze Power Supply PSU', 'Ocypus Iota P850 Black, PC-Netzteil schwarz, 850 Watt']
  assert.equal(build(titles.map((title, i) => listing({ sku: `n${i}`, title }))).length, 0)
  const kept = ['Noctua PRIME TX-1600 Noctua Edition, PC-Netzteil, 1600 Watt', 'CWT CSZ1000V5 1000W ATX 80+ Gold Power Supply', '500W In-Win DELTA 1U Power Supply', 'FSP1200-50FS 1.200 Watt Power Supply']
  assert.deepEqual(build(kept.map((title, i) => listing({ sku: `k${i}`, title }))).map((p) => p.brand).sort(), ['CWT', 'FSP Group', 'In Win', 'Noctua'])
})
test('memory from makers not on the list is left out; Viper is Patriot', () => {
  const ram = (title: string, sku: string) => listing({ category: 'ram', title, sku })
  assert.equal(build([ram('Integral 16GB DDR5 RAM 5600MHz DIMM', 'a'), ram('DDR4 2666MHz 32GB Kit (16GBx2) Desktop RAM', 'b')]).length, 0)
  assert.deepEqual(build([ram('Viper Venom DDR5 32GB (2x16) 6000MHz CL36', 'c')]).map((p) => p.brand), ['Patriot'])
})
test('drives from makers not on the list are left out; ranges and typos are read', () => {
  const drive = (title: string, sku: string) => listing({ category: 'storage', title, sku })
  assert.equal(build([drive('Ediloca EN870 SSD 1TB PCIe Gen4, NVMe M.2 2280', 'a'), drive('1TB SATA III SSD 2.5\'\' 6 Gb/s', 'b')]).length, 0)
  const [sky] = build([drive('SkyHawk 2TB Internal Hard Drive HDD', 'c')])
  assert.equal(sky?.brand, 'Seagate')
  const [kioxia] = build([drive('KIOXIA BG4 256GB SSD Internal NVMe PCIe M.2 22330 M.2 NVMe PCIe 3.0 x4', 'd')])
  assert.deepEqual([kioxia?.filters.formFactor, kioxia?.filters.misc], [['M.2-2230'], undefined])
})
test('out of scope titles are kept when the catalogue identifies them', () => {
  assert.equal(build([listing({ title: 'Corsair RM850x', mpn: 'CP9020200' })]).length, 1)
})
test('ids are stable, safe and unique', () => {
  const ls = [listing({}), listing({ sku: 'b/../x' }), listing({ shop: 't', mpn: 'CP9020200' })]
  const a = build(ls).map((p) => p.id)
  const b = build([...ls].reverse()).map((p) => p.id).sort()
  assert.deepEqual([...a].sort(), b)
  assert.equal(new Set(a).size, a.length)
  for (const id of a) assert.match(id, /^[a-z0-9-]{4,64}$/)
})
