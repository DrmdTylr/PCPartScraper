// False matches found by the foundation review.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMatcher } from './matcher.ts'
import type { Part } from '../catalog/catalog.ts'
import { isExcluded, parsePrice } from '../shared/money.ts'
import type { Category, Listing } from '../shared/types.ts'

const how = (category: Category, title: string, name: string, specs: Record<string, unknown> = {}, byId = true) => {
  const part: Part = { id: 'p', category, name, brand: '', mpns: [], eans: [], shopIds: byId ? { s: ['S1'] } : {}, specs }
  const listing: Listing = { shop: 's', sku: 'S1', category, title, url: 'https://s.test/', price: 1, currency: 'GBP', inStock: true }
  return createMatcher([part], {})(listing).how
}

const boxed = { specifications: { packaging: 'Boxed' } }
for (const [title, cpu] of [
  ['AMD Ryzen 5 7600 Boxed + Gigabyte B650M Mainboard', 'AMD Ryzen 5 7600'],
  ['AMD Ryzen 5 7600 Box, MSI B650, 32GB DDR5 Set', 'AMD Ryzen 5 7600'],
  ['Contact Frame for Intel Core i7-14700K Retail', 'Intel Core i7 14700K'],
  ['Cooler for AMD Ryzen 7 9800X3D Retail', 'AMD Ryzen 7 9800X3D'],
  ['Mini PC AMD Ryzen 7 8700G Box', 'AMD Ryzen 7 8700G'],
  ['AMD Ryzen 7 7700 Boxed generalüberholt', 'AMD Ryzen 7 7700'],
  ['Ryzen 7 7800X3D Box Pre-owned', 'AMD Ryzen 7 7800X3D'],
  ['Lenovo ThinkPad Intel Core i7-14700K Box', 'Intel Core i7 14700K'],
] as const) {
  test(`not a CPU sale: ${title}`, () => assert.equal(how('cpu', title, cpu, boxed, false), 'none'))
}

for (const t of ['RTX 4070 generalüberholt', 'RTX 4070 pre-owned', 'RTX 4070 Ex-Display', 'RTX 4070 Rückläufer',
  'RTX 4070 wie neu', 'RTX 4070 Grade B', 'RTX 4070 second hand']) {
  test(`excluded: ${t}`, () => assert.equal(isExcluded(t), true))
}
test('upgrade is not a grade', () => assert.equal(isExcluded('Upgrade board'), false))

for (const [category, title, name, specs, expected] of [
  ['ram', 'G.Skill DIMM 32 GB DDR5, Arbeitsspeicher weiß, Ripjaws', 'G.Skill Ripjaws Black', { color: ['BLACK'] }, 'conflict'],
  ['ram', 'G.Skill DIMM 32 GB DDR5, Arbeitsspeicher weiß, Ripjaws', 'G.Skill Ripjaws', { color: ['WHITE'] }, 'shopId'],
  ['ram', 'G.Skill DIMM 32 GB DDR5, Arbeitsspeicher schwarz, Ripjaws', 'G.Skill Ripjaws', { color: ['WHITE'] }, 'conflict'],
  ['ram', 'G.Skill DIMM 32 GB DDR5, Arbeitsspeicher schwarz/weiß, Ripjaws', 'G.Skill Ripjaws Black', { color: ['BLACK', 'WHITE'] }, 'shopId'],
  ['storage', 'WD Ultrastar DC HC570 22 TB, Festplatte', 'WD Ultrastar DC HC560 22TB', { capacity: 22000 }, 'conflict'],
  ['storage', 'Samsung 990 EVO 2 TB, SSD', 'Western Digital Blue SN580 2TB', { capacity: 2000 }, 'conflict'],
  ['storage', 'WD Blue SN5100 1 TB, SSD blau, PCIe 4.0 x4, M.2 2280', 'SanDisk WD Blue SN5100 1TB SSD M.2-2280 PCIe 4.0 x4', { capacity: 1000 }, 'shopId'],
  ['storage', 'WD Red Plus NAS-Festplatte 4 TB SATA 6 Gb/s, 3,5"', 'Western Digital Red Plus 4TB HDD 5400RPM 3.5" SATA 6.0 Gb/s', { capacity: 4000 }, 'shopId'],
  ['psu', 'Corsair RM850x 850W', 'Corsair HX850i 850W', { wattage: 850 }, 'conflict'],
  ['psu', 'Corsair RM850x 850W', 'Corsair RM850x 850W Fully Modular 80+ Gold', { wattage: 850 }, 'shopId'],
  ['psu', 'MSI MEG Ai1600T PCIE5, PC-Netzteil, 1600 Watt', 'MSI MEG Ai-T PCIE5 1600W 80+ Titanium', { wattage: 1600 }, 'shopId'],
  ['gpu', 'MSI RTX 5070 Ti Ventus 3X 16GB', 'MSI RTX 5070 Ti VENTUS 3X OC 16GB', {}, 'conflict'],
  ['gpu', 'PNY RTX 5080 OC Triple Fan', 'PNY RTX 5080 Overclocked Triple Fan', {}, 'shopId'],
  ['gpu', 'MSI RTX 5070 Ti VENTUS2X', 'MSI RTX 5070 Ti VENTUS 3X', {}, 'conflict'],
  ['gpu', 'MSI GeForce RTX™ 5070 Ti', 'MSI RTX 5070', { chipset: 'GeForce RTX 5070' }, 'conflict'],
  ['motherboard', 'MSI PRO B650M-P', 'MSI PRO B650-P', {}, 'conflict'],
  ['motherboard', 'ASUS ROG STRIX B650E-I', 'ASUS ROG STRIX B650E-F', {}, 'conflict'],
  ['motherboard', 'ASRock H610M-HDV/M.2+ D5', 'ASRock H610 M-HDV/M.2+ D5', {}, 'shopId'],
  ['motherboard', 'ASUS PRIME B840M-A-CSM', 'Asus B840 PRIME B840M-A-CSM', {}, 'shopId'],
] as const) {
  test(`${title} against ${name} is ${expected}`, () => assert.equal(how(category, title, name, specs), expected))
}

for (const [text, expected] of [['289.9900', null], ['139,90 12', 13990], ['£399 £299', null], ['1 299,50 €', 129950], ['99,-', 9900]] as const) {
  test(`parsePrice ${text}`, () => assert.equal(parsePrice(text), expected))
}
