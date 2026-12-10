import test from 'node:test'
import assert from 'node:assert/strict'
import { checkRun } from './guards.ts'
import type { Listing } from '../shared/types.ts'

const item = (sku: string, price: number | null): Listing => ({
  shop: 's', sku, category: 'cpu', title: sku, url: `https://s.test/${sku}`, price, currency: 'GBP', inStock: true,
})
const many = (n: number, price: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => item(`p${i}`, price(i)))
const check = ({ previous = [], ...o }: Partial<Omit<Parameters<typeof checkRun>[0], 'previous'>> & { previous?: Listing[] }) =>
  checkRun({ previous: new Map(previous.map((l) => [l.sku, l.price!])), listings: [], counts: [], pending: new Map(), complete: true, invalid: 0, ...o })

test('first run accepts everything', () => {
  const r = check({ listings: many(5, () => 100) })
  assert.equal(r.accept.length, 5)
  assert.equal(r.reject, null)
  assert.equal(r.complete, true)
})

test('count under 70% of the median is incomplete but prices are kept', () => {
  const r = check({ listings: many(69, () => 100), counts: [100, 100, 100] })
  assert.equal(r.complete, false)
  assert.equal(r.accept.length, 69)
  assert.equal(check({ listings: many(70, () => 100), counts: [100, 100, 100] }).complete, true)
})

test('an empty page set is rejected', () => {
  assert.match(check({ listings: [] }).reject ?? '', /no listings/)
})

test('over 5% invalid rows rejects', () => {
  assert.match(check({ listings: many(94, () => 100), invalid: 6 }).reject ?? '', /invalid/)
  assert.equal(check({ listings: many(95, () => 100), invalid: 5 }).reject, null)
})

test('mass price movement rejects', () => {
  const previous = many(100, () => 10000)
  assert.match(check({ previous, listings: many(100, (i) => (i < 26 ? 8000 : 10000)) }).reject ?? '', /moved/)
  assert.equal(check({ previous, listings: many(100, (i) => (i < 25 ? 8000 : 10000)) }).reject, null)
})

test('a run rejected for mass movement holds the moved prices', () => {
  const previous = many(100, () => 10000)
  const r = check({ previous, listings: many(100, (i) => (i < 30 ? 8500 : 10000)) })
  assert.match(r.reject ?? '', /moved/)
  assert.deepEqual(r.hold.map((l) => l.sku), many(30, () => 0).map((l) => l.sku))
})

test('moved prices confirmed by the held ones within 2% no longer count as moved (T-364)', () => {
  const previous = many(100, () => 10000)
  const listings = many(100, (i) => (i < 30 ? 8500 : 10000))
  const pending = new Map(listings.slice(0, 30).map((l) => [l.sku, 8600]))
  const r = check({ previous, listings, pending })
  assert.equal(r.reject, null)
  assert.equal(r.accept.length, 100)
  // Too far from what was held: still moved.
  const off = new Map(listings.slice(0, 30).map((l) => [l.sku, 9000]))
  assert.match(check({ previous, listings, pending: off }).reject ?? '', /moved/)
})

test('a VAT-like shift rejects even when held prices confirm it', () => {
  const previous = many(6, () => 10000)
  const listings = many(6, () => 11900)
  const pending = new Map(listings.map((l) => [l.sku, 11900]))
  assert.match(check({ previous, listings, pending }).reject ?? '', /VAT/)
})

for (const vat of [1.19, 1.2, 1.21, 1.23]) {
  test(`a whole-shop shift of ${vat} rejects even with few listings`, () => {
    const previous = many(6, () => 10000)
    assert.match(check({ previous, listings: many(6, () => Math.round(10000 * vat)) }).reject ?? '', /VAT/)
    assert.match(check({ previous, listings: many(6, () => Math.round(10000 / vat)) }).reject ?? '', /VAT/)
  })
}

test('big single jumps are held, boundaries accepted', () => {
  for (const [price, held] of [[5900, true], [6000, false], [18000, false], [18100, true]] as const) {
    const r = check({ previous: [item('a', 10000)], listings: [item('a', price)] })
    assert.equal(r.hold.length, held ? 1 : 0, String(price))
    assert.equal(r.accept.length, held ? 0 : 1, String(price))
  }
})

test('a held price repeated within 2% is accepted, otherwise held again', () => {
  const previous = [item('a', 10000)]
  assert.equal(check({ previous, pending: new Map([['a', 5000]]), listings: [item('a', 5100)] }).accept.length, 1)
  assert.equal(check({ previous, pending: new Map([['a', 5000]]), listings: [item('a', 4000)] }).hold.length, 1)
})

test('duplicate skus in one run are collapsed', () => {
  assert.equal(check({ listings: [item('a', 100), item('a', 100)] }).accept.length, 1)
})

test('a rejected run does not hold odd single prices', () => {
  const previous = many(100, () => 10000)
  const r = check({ previous, listings: many(100, (i) => (i === 0 ? 100 : i < 30 ? 8500 : 10000)) })
  assert.match(r.reject ?? '', /moved/)
  assert.equal(r.hold.length, 29)
  assert.ok(!r.hold.some((l) => l.sku === 'p0'))
})
