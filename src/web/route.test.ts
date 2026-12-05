import test from 'node:test'
import assert from 'node:assert/strict'
import { benchmarksLink, builderLink, parseRoute } from './route.ts'

test('benchmarks routes (T-175)', () => {
  assert.deepEqual(parseRoute('#/benchmarks'), { page: 'benchmarks', tab: 'cpu' })
  assert.deepEqual(parseRoute('#/benchmarks/gpu'), { page: 'benchmarks', tab: 'gpu' })
  assert.deepEqual(parseRoute('#/benchmarks/x'), { page: 'missing' })
  assert.equal(benchmarksLink('gpu'), '#/benchmarks/gpu')
  assert.equal(benchmarksLink('cpu'), '#/benchmarks')
})

test('builder route (T-176)', () => {
  assert.deepEqual(parseRoute('#/builder'), { page: 'builder' })
  assert.deepEqual(parseRoute('#/builder/x'), { page: 'missing' })
  assert.equal(builderLink, '#/builder')
})

test('home and drops routes', () => {
  assert.deepEqual(parseRoute(''), { page: 'home' })
  assert.deepEqual(parseRoute('#/'), { page: 'home' })
  assert.deepEqual(parseRoute('#/drops'), { page: 'drops' })
  assert.deepEqual(parseRoute('#/drops/x'), { page: 'missing' })
})

test('the menu lists every part type once, in the Discord server order', async () => {
  const { MENU_PARTS } = await import('./route.ts')
  const { CATEGORIES } = await import('../shared/types.ts')
  assert.deepEqual([...MENU_PARTS].sort(), [...CATEGORIES].sort())
  assert.deepEqual(MENU_PARTS, ['cpu', 'cooler', 'motherboard', 'ram', 'gpu', 'storage', 'psu', 'case'])
})
