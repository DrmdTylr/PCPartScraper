import test from 'node:test'
import assert from 'node:assert/strict'
import { fitOf, fitRank } from './fit.ts'
import type { Parts } from './compat.ts'
import type { IndexProduct } from '../publish/bundle.ts'
import type { Category } from '../shared/types.ts'

const part = (category: Category, name: string, specs: IndexProduct['specs']): IndexProduct =>
  ({ id: name, category, name, brand: 'X', specs, filters: {}, offers: [] })
const cpu = part('cpu', 'AMD Ryzen 7 7700', { socket: 'AM5', tdp: 65, cooler: true })
const am5 = part('motherboard', 'B650 board', { socket: 'AM5', formFactor: 'ATX', memoryType: 'DDR5' })
const lga = part('motherboard', 'B760 board', { socket: 'LGA 1700', formFactor: 'Micro ATX', memoryType: 'DDR4' })
const ddr5 = part('ram', 'DDR5 kit', { type: 'DDR5' })
const ddr4 = part('ram', 'DDR4 kit', { type: 'DDR4' })

test("a candidate is rated by the checks it changes, not by the build's other problems (T-309)", () => {
  // The board's socket already fails against the CPU: that does not count against memory.
  const build: Parts = { cpu: [cpu], motherboard: [lga] }
  assert.notEqual(fitOf(build, 'ram', ddr4, true, null).status, 'fail')
  const bad = fitOf(build, 'ram', ddr5, true, null)
  assert.equal(bad.status, 'fail')
  assert.ok(bad.fails.some((c) => c.id === 'memoryType'))
})

test('a single slot is replaced, so the part in it now does not count (T-309)', () => {
  const build: Parts = { cpu: [cpu], motherboard: [lga] }
  assert.notEqual(fitOf(build, 'motherboard', am5, false, null).status, 'fail')
  assert.equal(fitOf(build, 'motherboard', lga, false, null).status, 'fail')
})

test('with nothing to check against there is no rating, and it sorts between fit and not (T-309)', () => {
  const none = fitOf({}, 'ram', ddr5, true, null)
  assert.equal(none.status, null)
  assert.deepEqual([fitRank({ status: 'fail', fails: [] }), fitRank(none), fitRank({ status: 'pass', fails: [] })], [2, 1, 0])
})
