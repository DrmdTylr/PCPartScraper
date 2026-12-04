import test from 'node:test'
import assert from 'node:assert/strict'
import { createMatcher } from './matcher.ts'
import type { Part } from '../catalog/catalog.ts'
import type { Category, Listing } from '../shared/types.ts'

const part = (id: string, category: Category, name: string, o: Partial<Part> = {}): Part => ({
  id, category, name, brand: '', mpns: [], eans: [], shopIds: {}, specs: {}, ...o,
})
const boxed = { packaging: 'Boxed' }
const cpu = (id: string, name: string, o: Partial<Part> = {}) =>
  part(id, 'cpu', name, { specs: { specifications: boxed }, ...o })
const listing = (category: Category, title: string, o: Partial<Listing> = {}): Listing => ({
  shop: 's', sku: 'S1', category, title, url: 'https://s.test/', price: 1, currency: 'GBP', inStock: true, ...o,
})
const run = (l: Listing, parts: Part[], overrides = {}) => createMatcher(parts, overrides)(l)

test('override wins', () => {
  const r = run(listing('cpu', 'anything'), [cpu('p1', 'AMD Ryzen 5 7600')], { 's:S1': 'p1' })
  assert.deepEqual(r, { partId: 'p1', how: 'override' })
})

test('an override of "none" keeps a listing unmatched, though the catalogue gives it as a shop id of a part', () => {
  const p = part('p1', 'psu', 'Lian Li SP Platinum 1000W White SP1000P', { shopIds: { s: ['S1'] } })
  assert.equal(run(listing('psu', 'Lian Li SP Platinum 1000W White'), [p]).partId, 'p1')
  assert.deepEqual(run(listing('psu', 'Lian Li SX Platinum 1000W White'), [p], { 's:S1': 'none' }), { partId: null, how: 'override' })
})

test('an override to an unknown part is an error', () => {
  assert.throws(() => createMatcher([], { 's:S1': 'nope' }), /nope/)
})

test('shop id, barcode and part number each match', () => {
  const p = cpu('p1', 'AMD Ryzen 5 7600', { shopIds: { s: ['S1'] }, eans: ['00730143315289'], mpns: ['100100001015BOX'] })
  assert.equal(run(listing('cpu', 'AMD Ryzen 5 7600 Boxed'), [p]).how, 'shopId')
  assert.equal(run(listing('cpu', 'AMD Ryzen 5 7600', { sku: 'z', ean: '730143315289' }), [p]).how, 'ean')
  assert.equal(run(listing('cpu', 'AMD Ryzen 5 7600', { sku: 'z', mpn: '100-100001015BOX' }), [p]).how, 'mpn')
})

test('a shop id that contradicts the title is a conflict', () => {
  const wrong = cpu('p1', 'Intel Core i3 13100F', { shopIds: { s: ['S1'] } })
  assert.deepEqual(run(listing('cpu', 'Intel Core i3-12100F'), [wrong]), { partId: null, how: 'conflict' })
})

test('a shared part number is settled by the title', () => {
  const parts = [cpu('a', 'Intel Core i3 12100F', { mpns: ['BX8071512100F'] }), cpu('b', 'Intel Core i3 13100F', { mpns: ['BX8071512100F'] })]
  assert.equal(run(listing('cpu', 'Intel Core i3-12100F Retail', { mpn: 'BX8071512100F' }), parts).partId, 'a')
})

test('identifiers in another category are ignored', () => {
  const hdd = part('h', 'storage', 'WD Red Pro 10TB', { shopIds: { s: ['S1'] }, specs: { capacity: 10000 } })
  assert.equal(run(listing('ram', 'Kingston 16GB DDR4'), [hdd]).how, 'none')
})

test('two signals naming different parts is a conflict', () => {
  const parts = [cpu('a', 'AMD Ryzen 5 7600', { shopIds: { s: ['S1'] } }), cpu('b', 'AMD Ryzen 5 7600', { mpns: ['ABC12345'] })]
  assert.equal(run(listing('cpu', 'AMD Ryzen 5 7600', { mpn: 'ABC12345' }), parts).how, 'conflict')
})

const ramPart = part('r', 'ram', 'Kingston Fury RGB 32GB', { shopIds: { s: ['S1'] }, mpns: ['KF436C16RB1AK232'], specs: { capacity: 32 } })

test('a RAM part number that the matched part does not have is a conflict', () => {
  assert.equal(run(listing('ram', 'Kingston Fury 32GB', { mpn: 'KF436C16RB1K2/32' }), [ramPart]).how, 'conflict')
  assert.equal(run(listing('ram', 'Kingston Fury RGB 32GB', { mpn: 'KF436C16RB1AK2/32' }), [ramPart]).how, 'shopId')
})

test('RGB and plain RAM are different products', () => {
  assert.equal(run(listing('ram', 'Kingston Fury 32GB'), [ramPart]).how, 'conflict')
})

const whiteCase = (title: string, name: string, color: string[] = []) =>
  run(listing('motherboard', title), [part('p', 'motherboard', name, { shopIds: { s: ['S1'] }, specs: { color } })]).how
test('white variants are separate products', () => {
  assert.equal(whiteCase('ASRock B760M-HDV/M.2 WHITE, Mainboard weiß', 'ASRock B760M-HDV/M.2', ['BLACK']), 'conflict')
  assert.equal(whiteCase('ASRock B760M-HDV/M.2, Mainboard schwarz', 'ASRock B760M-HDV/M.2 White'), 'conflict')
  assert.equal(whiteCase('ASRock B760M-HDV/M.2 WHITE', 'ASRock B760M-HDV/M.2 White'), 'shopId')
  assert.equal(whiteCase('GIGABYTE X870I AORUS PRO ICE, Mainboard weiß', 'Gigabyte X870I AORUS PRO ICE'), 'shopId')
  assert.equal(whiteCase('ASUS Prime, Mainboard weiß', 'ASUS Prime', ['WHITE']), 'shopId')
})

for (const [category, title, name, how] of [
  ['motherboard', 'GIGABYTE Z890 EAGLE WIFI7 PLUS, Mainboard', 'Gigabyte Z890 EAGLE WIFI7 DDR5 ATX', 'conflict'],
  ['motherboard', 'MSI MAG B850 TOMAHAWK WIFI', 'MSI B850 MAG TOMAHAWK MAX WIFI DDR5 ATX', 'conflict'],
  ['motherboard', 'MSI MAG B850 TOMAHAWK MAX WIFI (AMD AM5) B850 ATX', 'MSI B850 MAG TOMAHAWK MAX WIFI DDR5 ATX', 'shopId'],
  ['motherboard', 'ASUS TUF GAMING B850-PLUS WIFI, Mainboard', 'Asus B850 TUF GAMING PLUS WIFI', 'shopId'],
  ['motherboard', 'ASUS TUF GAMING B850-PLUS', 'ASUS TUF GAMING B850-PLUS WIFI', 'conflict'],
  ['motherboard', 'ASRock B760M-HDV/M.2 D4', 'ASRock B760M-HDV/M.2', 'conflict'],
  ['gpu', 'MSI RTX 5070 Ti VENTUS 2X', 'MSI RTX 5070 Ti VENTUS 3X', 'conflict'],
  ['gpu', 'Gigabyte RTX 5070 Ti Windforce SFF', 'Gigabyte WINDFORCE SFF RTX 5070 Ti', 'shopId'],
  ['gpu', 'ASUS RTX 5090 TUF Gaming', 'ASUS ROG Strix RTX 5090', 'conflict'],
] as const) {
  test(`variant words: ${title} against ${name}`, () =>
    assert.equal(run(listing(category, title), [part('p', category, name, { shopIds: { s: ['S1'] } })]).how, how))
}

test('used and bundled listings never match, even if stored before the rule existed', () => {
  assert.equal(run(listing('cpu', 'B GRADE AMD Ryzen 7 7700 Retail'), [cpu('p', 'AMD Ryzen 7 7700', { shopIds: { s: ['S1'] } })]).how, 'none')
})

test('duplicate catalogue records of one product resolve to the lowest id', () => {
  const o = { mpns: ['WD10TB01'], specs: { capacity: 10000 } }
  const parts = [part('b', 'storage', 'WD Red 10TB HDD', o), part('a', 'storage', 'WD Red HDD 10TB', o)]
  assert.equal(run(listing('storage', 'WD Red 10TB', { mpn: 'WD10TB01' }), parts).partId, 'a')
})

const models = ['AMD Ryzen 5 7600', 'AMD Ryzen 5 7600X', 'AMD Ryzen 5 7600X3D', 'Intel Core i7 14700K', 'Intel Core i7 14700KF',
  'Intel Core Ultra 5 250K', 'Intel Core Ultra 5 250K Plus', 'Intel Core Ultra 9 285K'].map((n) => cpu(n, n))
for (const [title, expected] of [
  ['AMD Ryzen™ 5 7600, Prozessor Boxed-Version', 'AMD Ryzen 5 7600'],
  ['AMD Ryzen 5 7600X Six Core (Socket AM5) Processor - Retail', 'AMD Ryzen 5 7600X'],
  ['AMD Ryzen 5 7600X3D Boxed', 'AMD Ryzen 5 7600X3D'],
  ['Intel® Core™ i7-14700K Boxed', 'Intel Core i7 14700K'],
  ['Intel Core i7-14700KF Retail', 'Intel Core i7 14700KF'],
  ['Intel Core Ultra 5 250K Plus (Arrow Lake) Socket LGA 1851 Processor - Retail', 'Intel Core Ultra 5 250K Plus'],
  ['Intel® Core™ Ultra 9 285K, Prozessor Boxed', 'Intel Core Ultra 9 285K'],
  ['AMD Ryzen 5 7600 Tray', null],
  ['AMD Ryzen 5 7600 MPK', null],
  ['AMD Ryzen 5 7600', null],
  ['AMD Ryzen 5 7600GT Boxed', null],
  ['AMD Ryzen 5 PRO 7600 Boxed', null],
  ['AMD Ryzen 5 7600X Anniversary Edition - Retail', null],
  ['Gaming PC with AMD Ryzen 5 7600, RTX 4070 Boxed', null],
] as const) {
  test(`model: ${title}`, () => assert.equal(run(listing('cpu', title, { sku: 'z' }), models).partId, expected))
}

const agree = (category: Category, title: string, name: string, specs: Record<string, unknown>) =>
  run(listing(category, title), [part('p', category, name, { shopIds: { s: ['S1'] }, specs })]).how
for (const [category, title, name, specs, how] of [
  ['gpu', 'MSI RTX 4070 Ventus 12GB', 'MSI GeForce RTX 4070 Ti Ventus', { chipset: 'GeForce RTX 4070 Ti', memory: 12 }, 'conflict'],
  ['gpu', 'MSI RTX 4070 Ti SUPER 16G', 'MSI RTX 4070 Ti SUPER', { chipset: 'GeForce RTX 4070 Ti SUPER', memory: 16 }, 'shopId'],
  ['gpu', 'Gigabyte RTX4070SUPER 12GB', 'Gigabyte RTX 4070 SUPER', { chipset: 'GeForce RTX 4070 SUPER', memory: 12 }, 'shopId'],
  ['gpu', 'MSI RTX 5060 Ti 16GB', 'MSI RTX 5060 Ti 8GB', { chipset: 'GeForce RTX 5060 Ti', memory: 8 }, 'conflict'],
  ['gpu', 'Sapphire RX 7900 XTX', 'Sapphire RX 7900 XT', { chipset: 'Radeon RX 7900 XT', memory: 20 }, 'conflict'],
  ['gpu', 'Sapphire RX 9070 XT 16GB GDDR6', 'Sapphire 9070 XT', { chipset: 'Radeon RX 9070 XT', memory: 16 }, 'shopId'],
  ['gpu', 'RTX 5080 Waterblock', 'ASUS RTX 5080', { chipset: 'GeForce RTX 5080', memory: 16 }, 'conflict'],
  ['ram', 'Corsair 32GB (2x16GB) DDR5 6000', 'Corsair 32GB DDR5-6000', { capacity: 32, ram_type: 'DDR5', speed: 6000 }, 'shopId'],
  ['ram', 'Corsair 64 GB DDR5-6000 (2x 32 GB)', 'Corsair 32GB', { capacity: 32, ram_type: 'DDR5', speed: 6000 }, 'conflict'],
  ['ram', 'Corsair 32GB DDR4 3600', 'Corsair 32GB', { capacity: 32, ram_type: 'DDR5', speed: 6000 }, 'conflict'],
  ['ram', 'Corsair 32GB DDR5-6400', 'Corsair 32GB', { capacity: 32, ram_type: 'DDR5', speed: 6000 }, 'conflict'],
  ['storage', 'Samsung 990 PRO 2 TB, SSD', 'Samsung 990 PRO 1TB', { capacity: 1000 }, 'conflict'],
  ['storage', 'Samsung 990 PRO 1TB', 'Samsung 990 PRO 1TB', { capacity: 1000 }, 'shopId'],
  ['storage', 'Crucial P3 1TB', 'Crucial P3 1TB', { capacity: 1024 }, 'shopId'],
  ['psu', 'Corsair RM850x 850W', 'Corsair RM750x', { wattage: 750 }, 'conflict'],
  ['psu', 'be quiet! 850 W', 'be quiet!', { wattage: 850 }, 'shopId'],
  ['motherboard', 'ASUS B650E-F', 'ASUS B650-F', { chipset: 'AMD B650' }, 'conflict'],
  ['motherboard', 'MSI PRO B650M-P', 'MSI PRO B650M-P', { chipset: 'AMD B650' }, 'shopId'],
  ['motherboard', 'ASUS TUF B850-PLUS', 'ASUS B650-PLUS', { chipset: 'AMD B650' }, 'conflict'],
] as const) {
  test(`${category}: "${title}" against ${JSON.stringify(specs)} is ${how}`, () => assert.equal(agree(category, title, name, specs), how))
}

test('a part number with another region code is the same part', () => {
  const rm = part('rm', 'psu', 'Corsair RM750x (2024) ATX 750W Fully Modular', { mpns: ['CP9020285UK'], specs: { wattage: 750 } })
  const old = part('old', 'psu', 'Corsair RM750x (2018) 750W Fully Modular', { mpns: ['CP9020179UK'], specs: { wattage: 750 } })
  assert.equal(run(listing('psu', 'Corsair RM750x 750W', { mpn: 'CP-9020285-EU' }), [rm, old]).partId, 'rm')
  assert.equal(run(listing('psu', 'Corsair RM750x 750W', { mpn: 'CP-9020285-NA' }), [rm, old]).partId, 'rm')
  assert.equal(run(listing('psu', 'Corsair RM750x 750W', { mpn: 'CP-9020251-EU' }), [rm, old]).partId, null)
})

test('coolers: a 240 is not the 360 of the same line, and an air cooler is not the water one', () => {
  // The shop's id for the 360, as the catalogue gives it, on listings whose titles say otherwise.
  const p = part('c360', 'cooler', 'ARCTIC Liquid Freezer III 360', { shopIds: { s: ['S1'] }, specs: { water_cooled: true, radiator_size: 360 } })
  assert.equal(run(listing('cooler', 'ARCTIC Liquid Freezer III 360 AIO'), [p]).partId, 'c360')
  assert.equal(run(listing('cooler', 'ARCTIC Liquid Freezer III 240 AIO'), [p]).how, 'conflict')
  assert.equal(run(listing('cooler', 'ARCTIC Freezer 36 tower air cooler'), [p]).how, 'conflict')
})
