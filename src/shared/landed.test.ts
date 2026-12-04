import test from 'node:test'
import assert from 'node:assert/strict'
import { landed, toEur, type Delivery } from './landed.ts'

const rates = { '2026-11-27': 1.2, '2026-11-30': 1.25 }

test('euro passes through, sterling uses the rate on or before the date', () => {
  assert.equal(toEur(1000, 'EUR', '2026-11-30', rates), 1000)
  assert.equal(toEur(1000, 'GBP', '2026-11-30', rates), 1250)
  assert.equal(toEur(1000, 'GBP', '2026-11-29T10:00:00Z', rates), 1200)
})
test('no rate, or one over 5 days old, gives null', () => {
  assert.equal(toEur(1000, 'GBP', '2026-11-26', rates), null)
  assert.equal(toEur(1000, 'GBP', '2026-12-05', rates), 1250)
  assert.equal(toEur(1000, 'GBP', '2026-12-06', rates), null)
})

const vat = (shopVat: number, o: Partial<Delivery>): Delivery =>
  ({ shopVat, shipping: 995, adjustVat: false, shippingHasVat: true, note: '', source: '', checked: '2026-12-01', ...o })

test('Irish VAT already included: price plus delivery', () => {
  const r = landed(86499, 'EUR', '2026-11-30', vat(0.23, {}), rates)
  assert.equal(r?.total, 87494)
})
test('EU shop: German VAT swapped for Irish', () => {
  // 119.00 / 1.19 = 100.00 net; 100.00 x 1.23 = 123.00; delivery 11.90 -> 12.30
  const r = landed(11900, 'EUR', '2026-11-30', vat(0.19, { adjustVat: true, shipping: 1190 }), rates)
  assert.equal(r?.total, 13530)
})
test('UK shop that handles Irish VAT: swapped, delivery as charged, then converted', () => {
  // 120.00 GBP / 1.2 x 1.23 = 123.00; + 19.99 = 142.99 GBP; x 1.25 = 178.7375
  const r = landed(12000, 'GBP', '2026-11-30', vat(0.2, { adjustVat: true, shipping: 1999, shippingHasVat: false }), rates)
  assert.equal(r?.total, 17874)
  assert.equal(r?.lines.length, 3)
})
test('unknown delivery or rate gives no estimate', () => {
  assert.equal(landed(100, 'EUR', '2026-11-30', undefined, rates), null)
  assert.equal(landed(100, 'EUR', '2026-11-30', vat(0.19, { shipping: null }), rates), null)
  assert.equal(landed(100, 'GBP', '2020-01-01', vat(0.2, {}), rates), null)
})
test('lines add up to the total', () => {
  const r = landed(12345, 'GBP', '2026-11-30', vat(0.2, { adjustVat: true, shipping: 1999, shippingHasVat: false }), rates)!
  assert.equal(r.lines.reduce((n, [, v]) => n + v, 0), r.total)
})
