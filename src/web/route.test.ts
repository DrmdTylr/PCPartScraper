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

test('My Hub, Trends and a new build (T-226, T-233, T-240); old My lists and My builds links open My Hub', () => {
  assert.deepEqual(parseRoute('#/hub'), { page: 'hub', section: null })
  assert.deepEqual(parseRoute('#/hub/builds'), { page: 'hub', section: 'builds' })
  assert.deepEqual(parseRoute('#/lists'), { page: 'hub', section: 'lists' })
  assert.deepEqual(parseRoute('#/builds/mine'), { page: 'hub', section: 'builds' })
  assert.deepEqual(parseRoute('#/builds'), { page: 'builds' })
  assert.deepEqual(parseRoute('#/hub/x'), { page: 'missing' })
  assert.deepEqual(parseRoute('#/trends'), { page: 'trends' })
  assert.deepEqual(parseRoute('#/b/new'), { page: 'build', id: null })
  assert.deepEqual(parseRoute('#/b/12'), { page: 'build', id: 12 })
  assert.deepEqual(parseRoute('#/b/ai'), { page: 'build', id: null, ai: true })
})

test('compare routes keep up to four parts of one category (T-349)', async () => {
  const { compareLink } = await import('./route.ts')
  assert.deepEqual(parseRoute('#/compare'), { page: 'compare', category: null, ids: [] })
  assert.deepEqual(parseRoute('#/compare/cpu?ids=aaaa-1,bbbb-2,aaaa-1'), { page: 'compare', category: 'cpu', ids: ['aaaa-1', 'bbbb-2'] })
  assert.deepEqual(parseRoute('#/compare/gpu?ids=a1b2-1,a1b2-2,a1b2-3,a1b2-4,a1b2-5'), { page: 'compare', category: 'gpu', ids: ['a1b2-1', 'a1b2-2', 'a1b2-3', 'a1b2-4'] })
  assert.deepEqual(parseRoute('#/compare/gpu?ids=BAD!,okay-1'), { page: 'compare', category: 'gpu', ids: ['okay-1'] })
  assert.deepEqual(parseRoute('#/compare/nope'), { page: 'missing' })
  assert.equal(compareLink('cpu', ['aaaa-1', 'bbbb-2']), '#/compare/cpu?ids=aaaa-1,bbbb-2')
  assert.equal(compareLink(), '#/compare')
})
