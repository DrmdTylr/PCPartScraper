import test from 'node:test'
import assert from 'node:assert/strict'
import { toEur } from './euro.ts'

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
