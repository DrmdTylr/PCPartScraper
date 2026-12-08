import test from 'node:test'
import assert from 'node:assert/strict'
import { best, deal, dropAllTime, drops, isStale, isTooOld, lowest, partLow, type Offer, type Point } from './prices.ts'

const DAY = 86_400_000
const NOW = Date.parse('2026-06-15T12:00:00Z')
const at = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString()
const offer = (points: [daysAgo: number, price: number | null, inStock?: boolean][], o: Partial<Offer> = {}): Offer => {
  const history: Point[] = points.map(([d, price, inStock = true]) => ({ at: at(d), price, inStock }))
  const last = history.at(-1)!
  return {
    shop: 's', sku: 'a', title: 't', url: 'https://s.test/a', currency: 'GBP',
    price: last.price, inStock: last.inStock, lastSeen: at(0.1), history, ...o,
  }
}

test('the price in force at the window start is used', () => {
  const d = drops(offer([[40, 10000], [5, 9000]]), NOW)
  assert.deepEqual(d['7d'], { from: 10000, to: 9000, pct: 10 })
  assert.equal(d['24h'], null)
})
test('too young for a window gives null', () => {
  const d = drops(offer([[5, 10000], [1.5, 8000]]), NOW)
  assert.equal(d['7d'], null)
  assert.equal(d['24h'], null)
  assert.equal(d['30d'], null)
})
test('a price put up and then cut counts only against its 30 day median', () => {
  const d = drops(offer([[60, 10000], [3, 13000], [0.5, 10000]]), NOW)
  assert.equal(d['24h'], null)
})
test('a partial cut after inflation ranks by the smaller fall', () => {
  const d = drops(offer([[60, 10000], [3, 13000], [0.5, 9500]]), NOW)
  assert.deepEqual(d['24h'], { from: 10000, to: 9500, pct: 5 })
})
test('falls under 5 in the shop currency are ignored', () => {
  assert.equal(drops(offer([[40, 10000], [0.5, 9501]]), NOW)['24h'], null)
  assert.notEqual(drops(offer([[40, 10000], [0.5, 9500]]), NOW)['24h'], null)
})
test('rises are not drops', () => assert.equal(drops(offer([[40, 10000], [0.5, 12000]]), NOW)['24h'], null))
test('out of stock at either end gives null', () => {
  assert.equal(drops(offer([[40, 10000], [0.5, 8000, false]]), NOW)['24h'], null)
  assert.equal(drops(offer([[40, 10000, false], [0.5, 8000]]), NOW)['24h'], null)
})
test('stale offers have no drops and are never best', () => {
  const o = offer([[40, 10000], [2, 8000]], { lastSeen: at(1.1) })
  assert.equal(isStale(o, NOW), true)
  assert.equal(drops(o, NOW)['7d'], null)
  assert.equal(best([o], (p) => p, NOW), null)
})
test('best uses the given conversion, in stock offers only', () => {
  const gbp = offer([[40, 10000]])
  const eur = offer([[40, 11000]], { shop: 'e', currency: 'EUR' })
  const gone = offer([[40, 10000], [1, 100, false]], { shop: 'x' })
  const toEur = (p: number, c: string) => (c === 'GBP' ? Math.round(p * 1.2) : p)
  assert.equal(best([gbp, eur, gone], toEur, NOW)?.shop, 'e')
  assert.equal(best([gbp], () => null, NOW), null)
})
test('lowest needs 30 days and one higher price', () => {
  assert.equal(lowest(offer([[29, 10000], [1, 9000]]), NOW), null)
  assert.equal(lowest(offer([[40, 9000]]), NOW), null)
  assert.deepEqual(lowest(offer([[40, 10000], [1, 9000]]), NOW), { price: 9000, since: at(40), matches: false })
})
test('equal to an earlier low is reported as matching', () => {
  assert.equal(lowest(offer([[60, 9000], [40, 10000], [1, 9000]]), NOW)?.matches, true)
})
test('above its low is not lowest, and out of stock lows do not count', () => {
  assert.equal(lowest(offer([[60, 9000], [40, 10000]]), NOW), null)
  assert.notEqual(lowest(offer([[60, 5000, false], [50, 10000], [1, 9000]]), NOW), null)
})
test('windows are exact durations across a clock change', () => {
  const now = Date.parse('2026-03-29T12:00:00Z')
  const o: Offer = {
    ...offer([[0, 1]]), price: 8000, lastSeen: new Date(now).toISOString(),
    history: [{ at: '2026-01-01T00:00:00Z', price: 10000, inStock: true }, { at: '2026-03-28T12:00:01Z', price: 8000, inStock: true }],
  }
  assert.equal(drops(o, now)['24h']?.to, 8000)
})
test('history out of time order is tolerated', () => {
  const o = offer([[5, 9000], [40, 10000]], { price: 9000, inStock: true })
  assert.equal(drops(o, NOW)['7d']?.from, 10000)
})

test('a price from a shop read through the extension is greyed after a day and left off after 7 days', () => {
  assert.deepEqual([0.5, 2, 6.9, 7.1].map((d) => [isStale({ lastSeen: at(d) }, NOW), isTooOld({ lastSeen: at(d) }, NOW)]),
    [[false, false], [true, false], [true, false], [true, true]])
})

// Deals (T-194): a shop's price against the cheapest other shop's, in euro.
const eur = (price: number) => price
const at2 = (shop: string, points: [number, number | null, boolean?][], o: Partial<Offer> = {}) => offer(points, { shop, sku: shop, ...o })
test('a deal is measured against the cheapest current in-stock price at another shop', () => {
  const cheap = at2('a', [[40, 9000]])
  const d = deal([cheap, at2('b', [[40, 10000]]), at2('c', [[40, 12000]])], cheap, eur, NOW)
  assert.deepEqual(d, { from: 10000, to: 9000, pct: 10, next: 'b', fire: true })
})
test('no deal without another shop, or when another shop is as cheap', () => {
  const only = at2('a', [[40, 9000]])
  assert.equal(deal([only], only, eur, NOW), null)
  assert.equal(deal([only, at2('b', [[40, 9000]])], only, eur, NOW), null)
  assert.equal(deal([only, at2('a', [[40, 12000]], { sku: 'other' })], only, eur, NOW), null)
})
test('stale and out of stock offers at other shops do not count, and the deal itself must be current', () => {
  const cheap = at2('a', [[40, 9000]])
  const d = deal([cheap, at2('b', [[40, 8000, false]]), at2('c', [[40, 7000]], { lastSeen: at(2) }), at2('d', [[40, 10000]])], cheap, eur, NOW)
  assert.equal(d?.next, 'd')
  assert.equal(deal([at2('a', [[40, 9000]], { lastSeen: at(2) }), at2('b', [[40, 10000]])], at2('a', [[40, 9000]], { lastSeen: at(2) }), eur, NOW), null)
})
test('a deal is on fire when no shop has had a lower in-stock price in 30 days', () => {
  const cheap = at2('a', [[200, 7000], [35, 9500], [20, 9000]])
  assert.equal(deal([cheap, at2('b', [[20, 10000]])], cheap, eur, NOW)?.fire, true)
  assert.equal(deal([cheap, at2('b', [[25, 8500], [10, 10000]])], cheap, eur, NOW)?.fire, false)
  assert.equal(deal([cheap, at2('b', [[25, 8500, false], [10, 10000]])], cheap, eur, NOW)?.fire, true)
  // Older than 30 days does not count, but a price in force when the 30 days began does.
  assert.equal(deal([cheap, at2('b', [[60, 8500], [40, 10000]])], cheap, eur, NOW)?.fire, true)
  assert.equal(deal([at2('a', [[35, 8000], [20, 9000]]), at2('b', [[40, 10000]])], at2('a', [[35, 8000], [20, 9000]]), eur, NOW)?.fire, false)
})
test('deals compare prices in euro', () => {
  const gbp = at2('a', [[40, 9000]], { currency: 'GBP' })
  const toEur = (price: number, currency: string) => (currency === 'GBP' ? Math.round(price * 1.2) : price)
  const d = deal([gbp, at2('b', [[40, 12000]], { currency: 'EUR' })], gbp, toEur, NOW)
  assert.deepEqual(d, { from: 12000, to: 10800, pct: 10, next: 'b', fire: true })
})

test("a part's cheapest price is new only when it fell within the last day under every shop's price of the week before (T-254)", () => {
  const low = (...offers: Offer[]) => partLow(offers, eur, NOW)
  assert.deepEqual(low(offer([[5, 10000], [0.5, 9000]])), { from: 10000, to: 9000 })
  // Two days at this price already.
  assert.equal(low(offer([[5, 10000], [2, 9000]])), null)
  // Back at a price it had within the week, or back in stock at its old price.
  assert.equal(low(offer([[7, 9000], [5, 10000], [0.5, 9000]])), null)
  assert.equal(low(offer([[5, 9000], [3, 9000, false], [0.5, 9000]])), null)
  // A price that ended more than 8 days ago is forgotten.
  assert.deepEqual(low(offer([[10, 8000], [9, 10000], [0.5, 9000]])), { from: 10000, to: 9000 })
  // A listing first seen today has nothing to have fallen from.
  assert.equal(low(offer([[0.5, 9000]])), null)
  // Another shop had it cheaper this week, though it is out of stock now.
  assert.equal(low(at2('a', [[5, 10000], [0.5, 9000]]), at2('b', [[6, 8500], [3, 8500, false]])), null)
  // A shop that has sat under the others all week, while another shop fell but is still dearer.
  assert.equal(low(at2('a', [[6, 8000]]), at2('b', [[6, 10000], [0.5, 9000]])), null)
})

test('All Time: the fall since the listing was first recorded (T-249)', () => {
  // From the first price, or the usual price of the last 30 days if lower.
  assert.deepEqual(dropAllTime(offer([[200, 12000], [60, 10000], [3, 8000]]), NOW), { from: 10000, to: 8000, pct: 20 })
  assert.equal(dropAllTime(offer([[200, 8000]]), NOW), null)
})
