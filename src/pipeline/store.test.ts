import test from 'node:test'
import assert from 'node:assert/strict'
import { openStore } from './store.ts'
import type { Listing } from '../shared/types.ts'

const item = (sku: string, price: number | null, extra: Partial<Listing> = {}): Listing => ({
  shop: 's', sku, category: 'cpu', title: `CPU ${sku}`, url: `https://s.test/${sku}`,
  price, currency: 'GBP', inStock: true, ...extra,
})
const run = (n: number, listings: Listing[], extra: { complete?: boolean; hold?: Listing[] } = {}) => ({
  shop: 's', category: 'cpu' as const, at: `2026-12-01T00:00:${String(n).padStart(2, '0')}Z`,
  complete: true, short: false, hold: [], seen: [], listings, ...extra,
})

test('an unchanged run adds no price row', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100)]))
  db.commitRun(run(2, [item('a', 100)]))
  assert.deepEqual(db.history('s', 'a'), [{ at: '2026-12-01T00:00:01Z', price: 100, inStock: true }])
})

test('a change adds a row', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100)]))
  db.commitRun(run(2, [item('a', 90)]))
  assert.deepEqual(db.history('s', 'a').map((h) => h.price), [100, 90])
})

test('out of stock with no price keeps the last price', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100)]))
  db.commitRun(run(2, [item('a', null, { inStock: false })]))
  const [c] = db.current('s', 'cpu')
  assert.equal(c?.price, 100)
  assert.equal(c?.inStock, false)
})

test('missing from 3 complete runs is gone', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100), item('b', 100)]))
  for (const n of [2, 3]) db.commitRun(run(n, [item('b', 100)]))
  assert.equal(db.current('s', 'cpu').length, 2)
  db.commitRun(run(4, [item('b', 100)]))
  assert.deepEqual(db.current('s', 'cpu').map((l) => l.sku), ['b'])
  assert.equal(db.history('s', 'a').length, 1)
})

test('a retired listing is still read by retired(), out of stock at its last price (T-337)', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100), item('b', 100)]))
  for (const n of [2, 3, 4]) db.commitRun(run(n, [item('b', 100)]))
  const gone = db.retired('s', 'cpu')
  assert.deepEqual(gone.map((l) => [l.sku, l.price, l.inStock]), [['a', 100, false]])
  assert.deepEqual(db.retired('s', 'gpu'), [])
})

test('incomplete runs never remove', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100), item('b', 100)]))
  for (const n of [2, 3, 4, 5]) db.commitRun(run(n, [item('b', 100)], { complete: false }))
  assert.equal(db.current('s', 'cpu').length, 2)
})

test('a shop that is never complete retires listings unseen for 3 days, and they return when seen', () => {
  const db = openStore(':memory:')
  const at = (iso: string, listings: Listing[], extra: { hold?: Listing[]; seen?: string[] } = {}) =>
    db.commitRun({ ...run(0, listings, { complete: false, ...extra }), at: iso })
  at('2026-12-01T00:00:00.000Z', [item('a', 100), item('b', 100), item('c', 100), item('d', 100)])
  at('2026-12-03T23:00:00.000Z', [item('b', 100)])
  assert.equal(db.current('s', 'cpu').length, 4)
  at('2026-12-04T01:00:00.000Z', [item('b', 100)], { hold: [item('c', 10)], seen: ['d'] })
  assert.deepEqual(db.current('s', 'cpu').map((l) => l.sku), ['b', 'c', 'd'])
  at('2026-12-04T07:00:00.000Z', [item('a', 90)], { seen: ['b', 'c', 'd'] })
  assert.deepEqual(db.current('s', 'cpu').map((l) => l.sku), ['a', 'b', 'c', 'd'])
})

test('the picture link is kept, and a run without one does not lose it', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100, { image: 'https://s.test/a.jpg' })]))
  db.commitRun(run(2, [item('a', 90)]))
  assert.equal(db.current('s', 'cpu')[0]?.image, 'https://s.test/a.jpg')
})

test('a held listing was seen, so it does not count as missing', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100)]))
  for (const n of [2, 3, 4, 5]) db.commitRun(run(n, [], { hold: [item('a', 10)] }))
  assert.equal(db.current('s', 'cpu')[0]?.price, 100)
})

test('held prices are pending until accepted', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100)]))
  db.commitRun(run(2, [], { hold: [item('a', 10)] }))
  assert.equal(db.pendingOf('s').get('a'), 10)
  db.commitRun(run(3, [item('a', 10)]))
  assert.equal(db.pendingOf('s').size, 0)
})

test('a returning listing clears gone', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100)]))
  for (const n of [2, 3, 4]) db.commitRun(run(n, []))
  assert.equal(db.current('s', 'cpu').length, 0)
  db.commitRun(run(5, [item('a', 100)]))
  assert.equal(db.current('s', 'cpu').length, 1)
  for (const n of [6, 7]) db.commitRun(run(n, []))
  assert.equal(db.current('s', 'cpu').length, 1)
})

test('a listing shown in two categories keeps its first one', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100)]))
  db.commitRun({ ...run(2, [item('a', 100, { category: 'gpu' })]), category: 'gpu' })
  assert.equal(db.current('s', 'cpu').length, 1)
  assert.equal(db.current('s', 'gpu').length, 0)
})

test('an error mid-commit leaves the database unchanged', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100)]))
  const bad = { ...item('b', 100), title: undefined as unknown as string }
  assert.throws(() => db.commitRun(run(2, [item('a', 90), bad])))
  assert.equal(db.history('s', 'a').length, 1)
  assert.deepEqual(db.recentCounts('s', 'cpu', 5), [1])
})

test('recentCounts covers complete runs only, newest first', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 1)]))
  db.commitRun(run(2, [item('a', 1), item('b', 1)]))
  db.commitRun(run(3, [], { complete: false }))
  assert.deepEqual(db.recentCounts('s', 'cpu', 5), [2, 1])
})

test('rejected runs are recorded but change nothing', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100)]))
  db.recordFailure({ shop: 's', category: 'cpu', at: '2026-12-01T01:00:00Z', status: 'refused' })
  assert.equal(db.current('s', 'cpu').length, 1)
  assert.deepEqual(db.recentCounts('s', 'cpu', 5), [1])
  assert.equal(db.runs().at(-1)?.status, 'refused')
})

test('a rejected run can hold prices for the next run to confirm (T-364)', () => {
  const db = openStore(':memory:')
  db.commitRun(run(1, [item('a', 100)]))
  db.recordFailure({ shop: 's', category: 'cpu', at: '2026-12-01T01:00:00Z', status: 'rejected', hold: [item('a', 85)] })
  assert.equal(db.pendingOf('s').get('a'), 85)
  assert.equal(db.current('s', 'cpu')[0]?.price, 100)
})
