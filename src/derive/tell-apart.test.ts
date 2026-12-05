import test from 'node:test'
import assert from 'node:assert/strict'
import { isExcluded } from '../shared/money.ts'
import type { Product } from './products.ts'
import { tellApart } from './tell-apart.ts'

const product = (id: string, category: Product['category'], version: string, titles: string[], specs = {}): Product => ({
  id, category, name: titles[0]!, brand: 'X', specs, filters: {}, family: 'f', version,
  offers: titles.map((title, i) => ({ shop: `s${i}`, sku: id, title }) as Product['offers'][number]),
})

test('Corsair kits read alike are told apart by AMD EXPO, then voltage (T-090)', () => {
  const b = product('b', 'ram', 'RGB Black', ['CORSAIR DDR5 Vengeance RGB Black, PC5-48000 (6000), CAS 36, XMP 3.0, 1.25V', 'Corsair CMH32GX5M2B6000C36'])
  const z = product('z', 'ram', 'RGB Black', ['Corsair DIMM 32 GB DDR5-6000, CMH32GX5M2E6000Z36, Vengeance RGB, AMD EXPO', 'Vengeance RGB Grey, 1.35V'])
  const e = product('e', 'ram', 'RGB Black', ['CORSAIR DDR5 Vengeance RGB Black, PC5-48000 (6000), CAS 36, XMP 3.0, 1.4V', 'Corsair CMH32GX5M2E6000C36'])
  tellApart([b, z, e])
  assert.deepEqual([b.version, z.version, e.version], ['RGB Black 1.25V', 'RGB Black EXPO', 'RGB Black 1.4V'])
})
test('a DDR4 kit for AMD reads AMD, from its part number', () => {
  const a = product('a', 'ram', 'RGB Black', ['G.Skill DIMM 32 GB DDR4-3200, F4-3200C16D-32GTZRX, Trident Z RGB'])
  const i = product('i', 'ram', 'RGB Black', ['G.Skill DIMM 32 GB DDR4-3200, F4-3200C16D-32GTZR, Trident Z RGB'])
  tellApart([a, i])
  assert.deepEqual([a.version, i.version], ['RGB Black AMD', 'RGB Black'])
})
test('drives by speed, cards by OC and edition', () => {
  const fast = product('f', 'storage', '3.5"', ['WD Blue 2TB 3.5" 7200 RPM Class'])
  const slow = product('s', 'storage', '3.5"', ['WD Blue 2TB'], { rpm: 5400 })
  tellApart([fast, slow])
  assert.deepEqual([fast.version, slow.version], ['3.5" 7200 RPM', '3.5" 5400 RPM'])
  const plain = product('p', 'gpu', 'Standard', ['ASUS ROG ASTRAL RTX 5090 32GB'])
  const twenty = product('t', 'gpu', 'Standard', ['ASUS ROG ASTRAL RTX 5090 Edition 20 32GB'])
  tellApart([plain, twenty])
  assert.deepEqual([plain.version, twenty.version], ['Standard', 'Edition 20'])
})
test('versions nothing tells apart keep one label, to be joined', () => {
  const a = product('a', 'gpu', 'OC', ['MSI GeForce RTX 5060 VENTUS 2X OC 8GB'])
  const b = product('b', 'gpu', 'OC', ['MSI Gaming RTX 5060 8G Ventus 2X OC Graphics Card (8GB GDDR7, Extreme Performance: 2535 MHz)'])
  tellApart([a, b])
  assert.equal(a.version, b.version)
})
test('a card sold with a motherboard is a bundle; a motherboard title is not', () => {
  assert.ok(isExcluded('Sapphire Radeon RX 9070 XT PURE 16GB GDDR6 Graphics Card with Sapphire PURE X870A WIFI 7 AM5 DDR5 mATX Motherboard'))
  assert.ok(!isExcluded('ASUS ROG STRIX B850-F GAMING WIFI with M.2 heatsink ATX Motherboard'))
})
