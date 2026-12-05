import test from 'node:test'
import assert from 'node:assert/strict'
import { buildProducts, fillFromSeries, joinGroups, oneCasing, type Product } from './products.ts'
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
test('unmatched listings without a model code join only on the same valid barcode', () => {
  const ean = '00730143315289'
  const plain = { title: 'Corsair 850W Gold' }
  assert.equal(build([listing({ ...plain, ean }), listing({ ...plain, shop: 't', ean })]).length, 1)
  assert.equal(build([listing(plain), listing({ ...plain, shop: 't' })]).length, 2)
  assert.equal(build([listing({ ...plain, ean: '1' }), listing({ ...plain, shop: 't', ean: '1' })]).length, 2)
})
test('unmatched listings from different shops join on maker, key facts and model code', () => {
  const merged = build([
    listing({ shop: 'a', sku: '1', title: 'MSI MAG A750GL PCIE5 - 750W 80 Plus Gold Netzteil' }),
    listing({ shop: 'b', sku: '2', title: 'MSI MAG A750GL PCIE5 750W, PC-Netzteil schwarz' }),
    listing({ shop: 'c', sku: '3', title: 'MSI MAG A750GL 750W Fully Modular Power Supply' }),
  ])
  assert.equal(merged.length, 1)
  assert.equal(merged[0]!.offers.length, 3)
  // Each listing filled in what the others lacked.
  assert.equal(merged[0]!.name, 'MSI 750W 80+ Gold Fully Modular MAG A750GL')
})
test('a model code does not join different wattages, colours, modularity or two listings from one shop', () => {
  const two = (a: string, b: string, shop = 'b') => build([listing({ shop: 'a', sku: '1', title: a }), listing({ shop, sku: '2', title: b })]).length
  assert.equal(two('MSI MAG A750GL 750W', 'MSI MAG A750GL 850W'), 2)
  assert.equal(two('Corsair RM850x 850W White', 'Corsair RM850x 850W Black'), 2)
  assert.equal(two('Corsair RM850x 850W Fully Modular', 'Corsair RM850x 850W Semi-Modular'), 2)
  assert.equal(two('MSI MAG A750GL 750W', 'MSI MAG A750GL 750W', 'a'), 2)
  assert.equal(two('SeaSonic Focus GX-1000 1000W', 'SeaSonic Focus V4 GX-1000 1000W'), 2)
  // Connector names are not model codes.
  assert.equal(two('Asus ROG Strix 1000W 12VHPWR', 'Asus TUF Gaming 1000W 12VHPWR'), 2)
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
test('coolers and cases from makers not on the list are left out; lines and short names find the maker', () => {
  const part = (category: 'cooler' | 'case', title: string, sku: string) => listing({ category, title, sku })
  assert.equal(build([
    part('cooler', 'Xilence M705D, CPU-Kühler schwarz, 120 mm', 'a'), part('cooler', 'Gamma A40 BK CPU Kühler,133mm Kompakter Tower CPU Cooler Luftkühler', 'b'),
    part('case', 'Powercool Pure Black ATX Gaming Case Dual Chamber With 3 x Tempered Glass Panels', 'c'), part('case', 'H3 ATX PC Case - Pre-Installed with 3 ARGB Fans - Compact Mid-Tower Gaming PC Case', 'd'),
  ]).length, 0)
  const kept = build([
    part('cooler', 'TR AssassinX120 SE ARGB CPU-Luftkühler, 4 Heatpipes', 'e'), part('case', 'Fractal Meshify 2 Compact, Black, Mid Tower Chassis', 'f'),
    part('case', 'LANCOOL 217 Infinity - White', 'g'), part('case', 'MPG VELOX 300R AIRFLOW PZ WHITE - Mid-tower Gaming PC Case', 'h'),
  ])
  assert.deepEqual(kept.map((p) => p.brand).sort(), ['Fractal Design', 'Lian Li', 'MSI', 'Thermalright'])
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

test('CPUs with the same name are one product with every shop', async () => {
  const { mergeSameCpus } = await import('./products.ts')
  const cpu = (id: string, shop: string, specs = {}) => ({ id, category: 'cpu' as const, name: 'Intel Core i3-12100F', brand: 'Intel', specs, filters: {},
    offers: [{ shop, sku: shop, title: '', url: '', price: 100, currency: 'GBP' as const, inStock: true, lastSeen: '2026-01-01T00:00:00Z', history: [] }] })
  const out = mergeSameCpus([cpu('x-1', 'amazon', { cores: 4 }), cpu('part-a', 'scan', { cores: null }), cpu('x-2', 'alternate'),
    { ...cpu('part-b', 'scan'), name: 'Intel Core i3-12100' }])
  assert.deepEqual(out.map((p) => p.id), ['part-a', 'part-b'])
  assert.deepEqual(out[0]!.offers.map((o) => o.shop).sort(), ['alternate', 'amazon', 'scan'])
  assert.equal(out[0]!.specs.cores, 4)
})

test('a supply without efficiency or modularity takes it from catalogue supplies of the same maker, series and wattage', () => {
  const cat = (id: string, name: string, specs: Record<string, unknown>): Part => ({ id, category: 'psu', name, brand: 'be quiet!', mpns: [], eans: [], shopIds: {}, specs })
  const parts = [
    cat('a', 'be quiet! Pure Power 13 M 850W', { wattage: 850, efficiency_rating: '80+ Gold', modular: 'Full' }),
    cat('b', 'be quiet! Pure Power 13 M White 850W', { wattage: 850, efficiency_rating: '80+ Gold', modular: 'Full' }),
    // Disagreeing catalogue supplies fill nothing.
    cat('c', 'be quiet! System Power 11 450W', { wattage: 450, efficiency_rating: '80+ Bronze' }),
    cat('d', 'be quiet! System Power 11 450W', { wattage: 450, efficiency_rating: '80+ Gold' }),
  ]
  const shop = (model: string, wattage: number, filters: Record<string, string[]> = {}) =>
    ({ id: `x-${model}`, category: 'psu', name: '', brand: 'be quiet!', model, specs: { wattage, efficiency: null }, filters: { brand: ['be quiet!'], ...filters }, offers: [] }) as Product
  const [pp, white, other, sys, said] = [shop('Pure Power 13 M', 850), shop('Pure Power 13 M White', 850), shop('Pure Power 13 M', 750), shop('System Power 11', 450),
    shop('Pure Power 13 M', 850, { efficiency: ['80+ Platinum'] })]
  fillFromSeries([pp!, white!, other!, sys!, said!], parts)
  assert.deepEqual([pp!.filters.efficiency, pp!.filters.modular, pp!.specs.efficiency], [['80+ Gold'], ['Full'], '80+ Gold'])
  assert.deepEqual(white!.filters.efficiency, ['80+ Gold'])
  assert.equal(other!.filters.efficiency, undefined)
  assert.equal(sys!.filters.efficiency, undefined)
  assert.deepEqual([said!.filters.efficiency, said!.filters.modular], [['80+ Platinum'], ['Full']])
})

test('a version that disagrees with the rest does not keep the others of its group apart', () => {
  const p = (id: string, shop: string, tier: string) =>
    ({ id: `x-${id}`, category: 'psu', name: 'be quiet! 750W Pure Power 13 M', brand: 'be quiet!', specs: { wattage: 750 }, filters: { tier: [tier] },
      offers: [{ shop, sku: id, title: id, url: '', price: 1, currency: 'EUR', inStock: true, lastSeen: '', history: [] }] }) as Product
  const [a, b, c] = [p('a', 's1', 'A'), p('b', 's2', 'B'), p('c', 's3', 'B')]
  const joined = joinGroups([a, b, c], [[a, b, c]])
  assert.deepEqual(joined.map((x) => x.offers.map((o) => o.shop).sort()), [['s1'], ['s2', 's3']])
})

test('the same Amazon product code on Amazon.co.uk and Amazon.de is one part', () => {
  const out = build([
    listing({ shop: 'amazon-uk', sku: 'B0CVTJ4964', title: 'ASUS TUF Gaming 1000W Gold Power Supply - White' }),
    listing({ shop: 'amazon-de', sku: 'B0CVTJ4964', title: 'ASUS TUF Gaming 1000W Gold Gaming Netzteil' }),
    listing({ shop: 'amazon-de', sku: 'B0BK55S2T5', title: 'ASUS TUF Gaming 1000W Gold Netzteil' }),
  ], [])
  assert.deepEqual(out.map((p) => p.offers.map((o) => `${o.shop}:${o.sku}`).sort()).sort(),
    [['amazon-de:B0BK55S2T5'], ['amazon-de:B0CVTJ4964', 'amazon-uk:B0CVTJ4964']])
})

test('products that name two different series of one maker are not joined', () => {
  const p = (id: string, shop: string, title: string) =>
    ({ id: `x-${id}`, category: 'psu', name: title, brand: 'SeaSonic', specs: { wattage: 850 }, filters: { brand: ['SeaSonic'] },
      offers: [{ shop, sku: id, title, url: '', price: 1, currency: 'EUR', inStock: true, lastSeen: '', history: [] }] }) as Product
  const focus = p('a', 's1', 'Seasonic Focus GX-850 850W ATX 3.1 80 Plus Gold')
  const core = p('b', 's2', 'Seasonic CORE GX-850 850W ATX 80+ Gold Power Supply')
  const plain = p('c', 's3', 'Seasonic GX-850 850W Gold')
  assert.equal(joinGroups([focus, core], [[focus, core]]).length, 2)
  assert.equal(joinGroups([focus, plain], [[focus, plain]]).length, 1)
})

test('a drive listed twice by one shop is not two versions; a heatsink edition is', () => {
  const drive = (sku: string, title: string) => listing({ category: 'storage', sku, title })
  const twice = build([drive('1', 'Samsung 990 PRO 2TB M.2 NVMe SSD'), drive('2', 'Samsung 990 PRO 2TB M.2 NVMe Solid State Drive')], [])
  assert.equal(twice.length, 2)
  assert.ok(twice.every((p) => !p.family))
  const editions = build([drive('1', 'Samsung 990 PRO 2TB M.2 NVMe SSD'), drive('2', 'Samsung 990 PRO 2TB M.2 NVMe SSD with Heatsink')], [])
  assert.equal(editions.length, 2)
  assert.ok(editions[0]!.family && editions[0]!.family === editions[1]!.family)
  assert.deepEqual(editions.map((p) => p.version).sort(), ['Heatsink', 'Standard'])
})

test('a drive with a heatsink does not join the same drive without one on a shared model code', () => {
  const drive = (shop: string, title: string) => listing({ shop, sku: shop, category: 'storage', title })
  const out = build([
    drive('a', 'Crucial P310 2TB M.2 2280 NVMe PCIe Gen4 SSD'),
    drive('b', 'Crucial P310 PS5 SSD 2TB PCIe Gen4 NVMe M.2 Interne Festplatte mit Kühlkörper'),
    drive('c', 'Crucial P310 2TB PCIe Gen4 NVMe M.2 SSD with Heatsink'),
  ], [])
  assert.deepEqual(out.map((p) => p.offers.map((o) => o.shop).sort().join()).sort(), ['a', 'b,c'])
  // "SATA III" is the connection, not a third version of the drive.
  const sata = build([
    drive('a', 'Seagate IronWolf Pro 4TB 7200RPM 3.5" NAS Hard Drive - ST4000NT001'),
    drive('b', '4TB Seagate IronWolf Pro ST4000NT001 NAS Hard Drive, 3.5" HDD, SATA III 6Gb/s, 7200rpm'),
  ], [])
  assert.equal(sata.length, 1)
})

test('RGB lighting does not keep two versions of one family apart, but does not join on a shared code alone', () => {
  const card = (id: string, shop: string, colour: string[]): Product => ({
    id, category: 'gpu', name: 'ASUS TUF', brand: 'ASUS', specs: {}, filters: { colour }, family: 'f', version: 'OC',
    offers: [{ shop, sku: id, title: 'ASUS TUF Gaming OC', url: 'https://s.test', price: 1, currency: 'GBP', inStock: true, lastSeen: '', history: [] }],
  })
  const pair = () => [card('x-1', 'a', ['RGB']), card('x-2', 'b', ['Black'])]
  const versions = pair()
  assert.equal(joinGroups(versions, [versions], Infinity, true).length, 1)
  const codes = pair()
  assert.equal(joinGroups(codes, [codes], 4).length, 2)
})

test("blank specs fill from the shops' product pages and titles; catalogue values stand; barcodes and variant are kept", () => {
  const withPage = listing({
    mpn: 'CP9020200', ean: '05056636425774',
    specs: { Effizienz: '80 PLUS Gold', Kabelmanagement: 'Teilmodular', Modellvariante: 'Shift Edition', UPC: '810152850206' },
  })
  const [p] = build([withPage], [{ ...part, eans: ['00730143315289'] }])
  assert.equal(p?.specs.modular, 'Full', 'the catalogue says Full')
  assert.equal(p?.specs.efficiency, '80+ Gold')
  assert.equal(p?.variant, 'Shift Edition')
  assert.deepEqual(p?.ean, ['5056636425774'])
  assert.deepEqual(p?.upc, ['730143315289', '810152850206'])
  const [cpu] = build([listing({ category: 'cpu', title: 'AMD Athlon 3000G 3.5GHz 2-Core 4-Threads AM4 35W Processor', specs: { 'CPU Model': '3000G', 'Secondary cache': '1 MB' } })], [])
  assert.deepEqual([cpu?.specs.cores, cpu?.specs.threads, cpu?.specs.tdp, cpu?.specs.l2, cpu?.modelNumber], [2, 4, 35, 1, '3000G'])
})

test("one maker's model words take one casing, the most used, else the one with more capitals (T-093)", () => {
  const drive = (id: string, model: string, brand = 'Samsung'): Product =>
    ({ id, category: 'storage', name: `${brand} 1TB SSD ${model}`, brand, model, specs: {}, filters: {}, offers: [] })
  const ps = [drive('a', '870 EVO'), drive('b', '870 Evo'), drive('c', '990 EVO Plus'), drive('d', 'Optimus GX Pro 8100', 'SanDisk'),
    drive('e', 'OPTIMUS GX PRO 8100', 'SanDisk'), drive('f', 'Optimus 5100', 'SanDisk'), drive('g', 'Evo', 'Other')]
  oneCasing(ps)
  assert.deepEqual(ps.map((p) => p.name), ['Samsung 1TB SSD 870 EVO', 'Samsung 1TB SSD 870 EVO', 'Samsung 1TB SSD 990 EVO Plus',
    'SanDisk 1TB SSD Optimus GX PRO 8100', 'SanDisk 1TB SSD Optimus GX PRO 8100', 'SanDisk 1TB SSD Optimus 5100', 'Other 1TB SSD Evo'])
  assert.equal(ps[1]!.model, '870 EVO')
})

test("a card's line keeps it apart: ASUS Prime and TUF share \"O16G\" in their part numbers but are not one card (T-089)", () => {
  const card = (shop: string, title: string) => listing({ shop, sku: shop, category: 'gpu', title })
  const out = build([
    card('awd-it', 'ASUS Radeon RX 9070 TUF Gaming OC Edition 16GB GDDR6 Graphics Card - Black - TUF-RX9070-O16G-GAMING'),
    card('scan', 'ASUS Radeon RX 9070 TUF GAMING OC 16GB GDDR6 Graphics Card, RDNA 4, 3584 Streams, 2670MHz Boost'),
    card('amazon-uk', 'ASUS Prime Radeon RX 9070 OC Edition 16GB GDDR6 EVO Gaming Graphics Card (AMD Radeon RX9070, PCIe 5.0, 1x HDMI 2.1b, 3X DisplayPort 2.1a, 2.5 Slot Design, PRIME-RX9070-O16G-EVO)'),
    card('paradigit', 'ASUS Prime Radeon RX 9060 XT O16G AMD 16 GB GDDR6'),
    card('overclockers', 'Asus Radeon RX 9060 XT TUF Gaming OC 16GB GDDR6 PCI-Express Graphics Card'),
    card('amazon-de', 'ASUS TUF Gaming Radeon RX 9060 XT OC Edition 16GB GDDR6 Gaming Grafikkarte (AMD Radeon RX9060XT, TUF-RX9060XT-O16G-GAMING)'),
  ], [])
  const groups = out.map((p) => p.offers.map((o) => o.shop).sort().join()).sort()
  assert.ok(groups.includes('amazon-uk'), groups.join(' | '))
  assert.ok(groups.includes('paradigit'), groups.join(' | '))
  // ROG Strix and ROG Astral are two lines too, even on a shared code; "Strix" alone is the same line as "ROG Strix".
  const rog = build([
    card('a', 'ASUS ROG Strix GeForce RTX 5080 OC 16GB GDDR7 - ROG-STRIX-RTX5080-O16G-GAMING 90YV0M00'),
    card('b', 'ASUS ROG Astral GeForce RTX 5080 OC 16GB GDDR7 - ROG-ASTRAL-RTX5080-O16G-GAMING 90YV0M00'),
    card('c', 'ASUS Strix GeForce RTX 5080 OC 16GB GDDR7 ROG-STRIX-RTX5080-O16G-GAMING 90YV0M00'),
  ], [])
  assert.deepEqual(rog.map((p) => p.offers.map((o) => o.shop).sort().join()).sort(), ['a,c', 'b'])
})
test('a shop page places a part in a filter it had no option in, never moves one it had (T-104)', () => {
  const [p] = build([listing({ title: 'Corsair RM850e 850W', specs: { Modular: 'Semi-modular' } })], [])
  assert.deepEqual(p?.filters.modular, ['Semi-Modular'])
  const [q] = build([listing({ title: 'Corsair RM850e 850W Fully Modular', specs: { Modular: 'Semi-modular' } })], [])
  assert.deepEqual(q?.filters.modular, ['Full'])
})

test('specs read from a shop name that shop; catalogue specs name none (T-169)', () => {
  const [x] = build([listing({ shop: 'scan', sku: 'z', title: 'Corsair RM750e 750W 80 PLUS Gold Fully Modular ATX PSU' })], [])
  assert.equal(x?.specs.wattage, 750)
  assert.equal(x?.specFrom?.wattage, 'scan')
  const [p] = build([listing({ shop: 'alternate', mpn: 'CP9020200', specs: { Effizienz: '80 PLUS Gold' } })])
  assert.equal(p?.specs.efficiency, '80+ Gold')
  assert.equal(p?.specFrom?.efficiency, 'alternate')
  assert.equal(p?.specFrom?.wattage, undefined, 'the catalogue gave the wattage')
  assert.equal(p?.specFrom?.modular, undefined)
})
