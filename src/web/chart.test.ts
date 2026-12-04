import test from 'node:test'
import assert from 'node:assert/strict'
import { axis, segments, sparkPaths, stepPath, trendPath, valueAt } from './chart.ts'

const DAY = 86_400_000
const T0 = Date.parse('2026-06-01T00:00:00Z')
const at = (d: number) => new Date(T0 + d * DAY).toISOString()
const rates = { '2026-05-30': 1.2, '2026-06-05': 1.3, '2026-06-09': 1.3 }
const p = (d: number, price: number | null, inStock = true) => ({ at: at(d), price, inStock })

test('each price holds until the next change, and the last until it was last seen', () => {
  assert.deepEqual(segments([p(0, 100), p(2, 90)], 'EUR', rates, at(5)), [
    { from: T0, to: T0 + 2 * DAY, eur: 100 }, { from: T0 + 2 * DAY, to: T0 + 5 * DAY, eur: 90 },
  ])
})
test('out of stock and unpriced times are gaps', () => {
  assert.deepEqual(segments([p(0, 100), p(1, 100, false), p(2, 90)], 'EUR', rates, at(3)).map((s) => [s.from, s.to]), [
    [T0, T0 + DAY], [T0 + 2 * DAY, T0 + 3 * DAY],
  ])
})
test('sterling uses the rate on the day the price was recorded', () => {
  assert.deepEqual(segments([p(0, 100), p(5, 100)], 'GBP', rates, at(6)).map((s) => s.eur), [120, 130])
})
test('points out of time order are sorted', () => {
  assert.deepEqual(segments([p(2, 90), p(0, 100)], 'EUR', rates, at(3)).map((s) => s.eur), [100, 90])
})
test('a single point still has a visible length', () => {
  const [s] = segments([p(0, 100)], 'EUR', rates, at(0))
  assert.ok(s!.to > s!.from)
})
test('the path steps horizontally then vertically and breaks at gaps', () => {
  const x = (t: number) => (t - T0) / DAY
  const y = (v: number) => v
  assert.equal(stepPath([{ from: T0, to: T0 + DAY, eur: 100 }, { from: T0 + DAY, to: T0 + 2 * DAY, eur: 90 }], x, y), 'M0 100H1V90H2')
  assert.equal(stepPath([{ from: T0, to: T0 + DAY, eur: 100 }, { from: T0 + 3 * DAY, to: T0 + 4 * DAY, eur: 90 }], x, y), 'M0 100H1M3 90H4')
})
test('axis has round ticks around the values, also for one flat price', () => {
  const a = axis(34900, 42900)
  assert.ok(a.min <= 34900 && a.max >= 42900)
  assert.ok(a.ticks.length >= 3 && a.ticks.length <= 7)
  const flat = axis(10000, 10000)
  assert.ok(flat.max > flat.min && flat.min >= 0)
})
test('the value under the pointer', () => {
  const s = segments([p(0, 100), p(2, 90)], 'EUR', rates, at(5))
  assert.equal(valueAt(s, T0 + DAY), 100)
  assert.equal(valueAt(s, T0 + 3 * DAY), 90)
  assert.equal(valueAt(s, T0 + 9 * DAY), null)
})
test('a trend of one price is a flat line, and none is empty', () => {
  assert.equal(trendPath([], at(1), 100, 20), '')
  assert.match(trendPath([[at(0), 100]], at(1), 100, 20), /^M0 \d+(\.\d+)?H100$/)
})

test('shop lines share one scale: the cheaper shop sits lower, each ends at its last sighting', () => {
  const [cheap, dear] = sparkPaths([
    { points: [[0, 100]], end: 100_000_000 },
    { points: [[0, 200], [50_000_000, 150]], end: 50_000_000 },
  ], 100, 20)
  assert.equal(cheap, 'M0 18H100')
  assert.equal(dear, 'M0 2H50V10H50')
  assert.deepEqual(sparkPaths([{ points: [], end: 1 }], 100, 20), [''])
})
