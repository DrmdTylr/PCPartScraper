import test from 'node:test'
import assert from 'node:assert/strict'
import { isRecent, toGtin14, toPart } from './catalog.ts'
import type { Category } from '../shared/types.ts'

const cases: [Category, object, boolean][] = [
  ['cpu', { socket: 'AM5' }, true],
  ['cpu', { socket: 'AM4' }, true],
  ['cpu', { socket: 'LGA 1851' }, true],
  ['cpu', { socket: 'LGA 1155' }, false],
  ['cpu', { socket: 'sTR5' }, false],
  ['motherboard', { socket: 'LGA 1700' }, true],
  ['motherboard', { socket: 'LGA 1151' }, false],
  ['ram', { ram_type: 'DDR5', form_factor: '288-pin DIMM' }, true],
  ['ram', { ram_type: 'DDR5', form_factor: '262-pin SO-DIMM' }, false],
  ['ram', { ram_type: 'DDR3', form_factor: '240-pin DIMM' }, false],
  ['ram', { ram_type: 'DDR5', form_factor: '288-pin DIMM', registered: 'Registered' }, false],
  ['gpu', { chipset: 'GeForce RTX 3060 12 GB' }, true],
  ['gpu', { chipset: 'GeForce RTX 5070 Ti' }, true],
  ['gpu', { chipset: 'GeForce RTX 2060' }, false],
  ['gpu', { chipset: 'GeForce GTX 1080' }, false],
  ['gpu', { chipset: 'Radeon RX 9070 XT' }, true],
  ['gpu', { chipset: 'Radeon RX 580' }, false],
  ['gpu', { chipset: 'Radeon RX 5700 XT' }, false],
  ['gpu', { chipset: 'Radeon VII' }, false],
  ['gpu', { chipset: 'Arc B580' }, true],
  ['gpu', { chipset: 'RTX A2000' }, false],
  ['storage', { storage_type: 'SSD' }, true],
  ['psu', { wattage: 650 }, true],
]
for (const [category, raw, expected] of cases) {
  test(`${category} ${JSON.stringify(raw)} recent=${expected}`, () => assert.equal(isRecent(category, raw), expected))
}

test('barcodes are checked and padded', () => {
  assert.equal(toGtin14('730143315289'), '00730143315289')
  assert.equal(toGtin14('0730143315289'), '00730143315289')
  assert.equal(toGtin14('4068688517315'), '04068688517315')
  assert.equal(toGtin14('4068688517316'), null)
  assert.equal(toGtin14('abc'), null)
  assert.equal(toGtin14('00000000000000'), null)
})

test('toPart keeps identifiers, shop ids and specs', () => {
  const part = toPart('cpu', {
    opendb_id: 'x1', socket: 'AM5', metadata: { name: 'AMD Ryzen 7 9800X3D', manufacturer: 'AMD', part_numbers: ['100-100001084WOF', 'AMD Ryzen 7 9800X3D'] },
    general_product_information: {},
    identifiers: {
      identifiers: [
        { type: 'ean', value: '0730143315289' }, { type: 'upc', value: '730143315289' },
        { type: 'ean', value: '7301433152896' }, { type: 'mpn', value: '100100001084WOF' },
      ],
      retailer_listings: [
        { source: 'overclockers', channel: 'uk', source_product_id: 'PRO-AMD-03517' },
        { source: 'alternate', channel: 'de', source_product_id: '100093605' },
        { source: 'alternate', channel: 'fr', source_product_id: '100093605' },
        { source: 'newegg', channel: 'us', source_product_id: 'N1' },
      ],
    },
  })
  assert.deepEqual(part, {
    id: 'x1', category: 'cpu', name: 'AMD Ryzen 7 9800X3D', brand: 'AMD',
    mpns: ['100100001084WOF'], eans: ['00730143315289', '07301433152896'],
    shopIds: { overclockers: ['PRO-AMD-03517'], alternate: ['100093605'] },
    specs: { socket: 'AM5' },
  })
})
