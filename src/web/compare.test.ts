import assert from 'node:assert/strict'
import { test } from 'node:test'
import { withPart } from './compare.ts'

test('a part joins the last comparison of its category while there is room (T-349)', () => {
  assert.deepEqual(withPart(null, 'cpu', 'aaaa-1'), { comparison: { category: 'cpu', ids: ['aaaa-1'] }, added: true })
  assert.deepEqual(withPart({ category: 'cpu', ids: ['aaaa-1'] }, 'cpu', 'bbbb-2').comparison.ids, ['aaaa-1', 'bbbb-2'])
  assert.deepEqual(withPart({ category: 'cpu', ids: ['aaaa-1'] }, 'cpu', 'aaaa-1').added, false)
  assert.deepEqual(withPart({ category: 'gpu', ids: ['aaaa-1'] }, 'cpu', 'bbbb-2'), { comparison: { category: 'cpu', ids: ['bbbb-2'] }, added: true })
  const full = { category: 'cpu' as const, ids: ['a111', 'b222', 'c333', 'd444'] }
  assert.deepEqual(withPart(full, 'cpu', 'e555'), { comparison: full, added: false })
})

