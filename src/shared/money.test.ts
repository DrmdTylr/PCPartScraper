import test from 'node:test'
import assert from 'node:assert/strict'
import { isExcluded, parsePrice } from './money.ts'

const prices: [string, number | null][] = [
  ['1.299,00 €', 129900], ['£1,299.00', 129900], ['€149', 14900], ['249.95', 24995],
  ['ab 99,-', 9900], ['', null], ['£0.00', null], ['1.299 €', 129900], ['1,299', 129900],
  ['€ 1 299,50', 129950], ['99.9', 9990], ['call us', null], ['12.345.678,00', 1234567800],
]
for (const [text, expected] of prices) {
  test(`parsePrice ${JSON.stringify(text)}`, () => assert.equal(parsePrice(text), expected))
}

for (const t of ['Ryzen 7 CPU + Mainboard Bundle', 'B-Ware RTX 4070', 'Refurbished RTX 3080',
  'Corsair 16GB DDR5 SODIMM', 'Crucial 8GB SO-DIMM', 'Open Box Ryzen 5', 'B GRADE AMD Ryzen 7 7700', 'B-Grade RTX 4070', 'Thermal Grizzly Delidded Ryzen 9 9950X3D']) {
  test(`excluded: ${t}`, () => assert.equal(isExcluded(t), true))
}
for (const t of ['Corsair 32GB Kit DDR5', 'AMD Ryzen 7 9800X3D', 'Samsung 990 PRO 2TB']) {
  test(`kept: ${t}`, () => assert.equal(isExcluded(t), false))
}
