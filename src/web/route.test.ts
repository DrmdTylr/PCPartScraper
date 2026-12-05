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
