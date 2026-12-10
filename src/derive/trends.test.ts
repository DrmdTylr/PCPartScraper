import test from 'node:test'
import assert from 'node:assert/strict'
import type { Offer } from './prices.ts'
import type { Product } from './products.ts'
import { groupOf, mergeTrends, priceAt, priceOn, trendFile, trendGroups } from './trends.ts'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-10T12:00:00Z')
const at = (days: number) => new Date(NOW - days * DAY).toISOString()
const offer = (shop: string, steps: [number, number | null, boolean?][], seen = 0.1): Offer => ({
  shop, sku: shop, title: 't', url: 'https://x.test/', currency: shop === 'uk' ? 'GBP' : 'EUR',
  price: steps.at(-1)![1], inStock: steps.at(-1)![2] ?? true, lastSeen: at(seen),
  history: steps.map(([d, price, inStock = true]) => ({ at: at(d), price, inStock })),
})
const part = (id: string, category: Product['category'], filters: Record<string, string[]>, specs: Product['specs'], offers: Offer[]): Product =>
  ({ id, category, name: id, brand: 'B', specs, filters, offers })
const COUNTRY = new Map([['uk', 'GB'], ['de', 'DE'], ['de2', 'DE'], ['ie', 'IE']])

test('groups: CPU series and socket, GPU chipset, RAM type, speed and capacity, and storage kind and capacity (T-231)', () => {
  const g = (p: Product) => groupOf(p) && [groupOf(p)!.id, groupOf(p)!.name, groupOf(p)!.query]
  assert.deepEqual(g(part('a', 'cpu', { series: ['Ryzen 7 9000'], socket: ['AM5'] }, {}, [])), ['cpu-ryzen-7-9000-am5', 'Ryzen 7 9000 (AM5)', 'series=Ryzen%207%209000&socket=AM5'])
  assert.deepEqual(g(part('b', 'gpu', { chipset: ['GeForce RTX 5070'] }, {}, [])), ['gpu-geforce-rtx-5070', 'GeForce RTX 5070', 'chipset=GeForce%20RTX%205070'])
  assert.deepEqual(g(part('c', 'ram', { type: ['DDR5'], capacity: ['32 GB'] }, { speed: 6000 }, [])), ['ram-ddr5-6000-32-gb', 'DDR5-6000 32 GB', 'type=DDR5&capacity=32%20GB&speed=6000-6000'])
  assert.deepEqual(g(part('d', 'storage', { type: ['SSD'], nvme: ['Yes'] }, { capacity: 2000 }, [])), ['storage-nvme-ssd-2-tb', 'NVMe SSD 2 TB', 'type=SSD&nvme=Yes&capacity=2000-2000'])
  assert.deepEqual(g(part('e', 'storage', { type: ['SSD'], nvme: ['No'] }, { capacity: 480 }, [])), ['storage-sata-ssd-480-gb', 'SATA SSD 480 GB', 'type=SSD&nvme=No&capacity=480-480'])
  assert.equal(g(part('f', 'storage', { type: ['HDD'], nvme: ['No'] }, { capacity: 4000 }, []))![1], 'Hard drive 4 TB')
  // Missing facts, or a part type without trends, place nothing.
  assert.equal(groupOf(part('g', 'cpu', { socket: ['AM5'] }, {}, [])), null)
  assert.equal(groupOf(part('h', 'ram', { type: ['DDR5'], capacity: ['32 GB'] }, {}, [])), null)
  assert.equal(groupOf(part('i', 'psu', {}, { wattage: 750 }, [])), null)
  assert.deepEqual(trendGroups([part('b', 'gpu', { chipset: ['Radeon RX 9070'] }, {}, []), part('a', 'cpu', { series: ['Ryzen 5 9000'], socket: ['AM5'] }, {}, [])]).map((x) => x.category), ['cpu', 'gpu'])
})

test("an offer's price at a time: the price recorded last, while in stock and seen within a day", () => {
  const o = offer('de', [[5, 10000], [3, 9000, false], [1, 8000]])
  assert.equal(priceAt(o, NOW - 6 * DAY), null)
  assert.equal(priceAt(o, NOW - 4 * DAY), 10000)
  assert.equal(priceAt(o, NOW - 2 * DAY), null)
  assert.equal(priceAt(o, NOW), 8000)
  assert.equal(priceAt(offer('de', [[5, 10000]], 3), NOW), null)
})

test('a region\'s file: daily average, low and high over the parts, each part the cheapest of its region\'s shops (T-232)', () => {
  const gpu = (id: string, offers: Offer[]) => part(id, 'gpu', { chipset: ['GeForce RTX 5070'] }, {}, offers)
  const products = [
    gpu('a', [offer('de', [[2.5, 60000], [1.5, 50000]]), offer('de2', [[2.5, 55000]]), offer('uk', [[2.5, 40000]])]),
    gpu('b', [offer('de', [[1.5, 70000]])]),
    // Only in Ireland: not in Germany's file.
    gpu('c', [offer('ie', [[2.5, 65000]])]),
  ]
  const f = trendFile(products, 'gpu', 'de', COUNTRY, NOW)
  // From the first recorded day (08 Dec) to today.
  assert.equal(f.start, '2026-12-08')
  assert.equal(f.days, 3)
  const s = f.series['gpu-geforce-rtx-5070']!
  assert.deepEqual(s.parts.map((p) => p.id), ['a', 'b'])
  // a is the cheaper of its two German shops each day; b is listed from day 1.
  assert.deepEqual(s.parts[0]!.steps, [[0, 55000], [1, 50000]])
  assert.deepEqual(s.parts[1]!.steps, [[0, null], [1, 70000]])
  assert.deepEqual(s.avg, [55000, 60000, 60000])
  assert.deepEqual(s.low, [55000, 50000, 50000])
  assert.deepEqual(s.high, [55000, 70000, 70000])
  assert.equal(priceOn(s.parts[1]!.steps, 2), 70000)
  // The UK file is in pounds, from the UK shop alone.
  assert.deepEqual(trendFile(products, 'gpu', 'uk', COUNTRY, NOW).series['gpu-geforce-rtx-5070']!.low.at(-1), 40000)
})

test('a year at most: older days are left out', () => {
  const f = trendFile([part('a', 'gpu', { chipset: ['Arc B580'] }, {}, [offer('de', [[500, 30000]])])], 'gpu', 'de', COUNTRY, NOW)
  assert.equal(f.days, 365)
  assert.deepEqual(f.series['gpu-arc-b580']!.parts[0]!.steps, [[0, 30000]])
})

test('All merges the regions in euro: each part at its cheapest region, pounds at the last day rate (T-321)', () => {
  const uk = { start: '2026-12-08', days: 3, through: '2026-12-10T12:00:00.000Z', series: { g: { avg: [], low: [], high: [], parts: [
    { id: 'a', name: 'A', steps: [[0, 10000]] as [number, number | null][] },
    { id: 'b', name: 'B', steps: [[1, 20000]] as [number, number | null][] },
  ] } } }
  const de = { start: '2026-12-09', days: 2, through: '2026-12-10T12:00:00.000Z', series: { g: { avg: [], low: [], high: [], parts: [
    { id: 'a', name: 'A', steps: [[0, 11000], [1, 13000]] as [number, number | null][] },
  ] } } }
  const all = mergeTrends({ uk, de }, { '2026-12-10': 1.2 })
  assert.equal(all.start, '2026-12-08')
  assert.equal(all.days, 3)
  // A: £100 = €120 on day 0, then €110 in Germany beats it, then €120 again; B from day 1 at £200 = €240.
  assert.deepEqual(all.series.g!.parts.map((p) => [p.id, p.steps]), [['a', [[0, 12000], [1, 11000], [2, 12000]]], ['b', [[0, null], [1, 24000]]]])
  assert.deepEqual(all.series.g!.low, [12000, 11000, 12000])
  assert.deepEqual(all.series.g!.high, [12000, 24000, 24000])
  assert.deepEqual(all.series.g!.avg, [12000, 17500, 18000])
})

