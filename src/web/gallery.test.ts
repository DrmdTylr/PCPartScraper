import test from 'node:test'
import assert from 'node:assert/strict'
import type { Line } from './builds.ts'
import { cardOf, emptyGalleryQuery, filterCards, galleryCounts, sortCards, splitFeatured, type GalleryBuild } from './gallery.ts'

const NOW = Date.parse('2026-12-05T12:00:00Z')
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString()
const line = (category: string, name: string, price: number | null, filters: Record<string, string[]> = {}): Line =>
  ({ item: { id: 1, category, partId: name, label: name, quantity: 1, shop: null }, row: { product: { name, filters } }, offer: null, each: price, price }) as unknown as Line
const build = (id: number, o: Partial<GalleryBuild> = {}): GalleryBuild =>
  ({ id, name: `Build ${id}`, target: null, shared: daysAgo(id), image: null, votes: 0, featured: null, description: null, items: [], owner: 'alice', ...o })

const white = cardOf(build(1, { name: 'White build', votes: 1 }), [
  line('cpu', 'AMD Ryzen 7 9800X3D', 45000, { socket: ['AM5'] }),
  line('gpu', 'ASUS TUF RTX 5070', 60000, { chipset: ['GeForce RTX 5070'] }),
  line('cooler', 'Arctic Liquid Freezer III', 9000, { type: ['Liquid'], radiator: ['360 mm'] }),
  line('case', 'Lian Li O11', null, { size: ['Mid Tower'] }),
])
const cheap = cardOf(build(10, { owner: 'bob', votes: 3 }), [
  line('cpu', 'Intel Core i5-14400F', 15000, { socket: ['LGA 1700'] }),
  line('cooler', 'Thermalright Peerless Assassin', 4000, { type: ['Air'] }),
])
const empty = cardOf(build(400, { shared: null }), [])

test('a card shows the CPU, the graphics card and the total, and says when some parts have no price', () => {
  assert.deepEqual([white.cpu, white.gpu, white.total, white.missing], ['AMD Ryzen 7 9800X3D', 'ASUS TUF RTX 5070', 114000, 1])
  assert.deepEqual(white.facets, { cooler: ['Liquid cooler (360 mm)'], socket: ['AM5'], gpu: ['GeForce RTX 5070'], case: ['Mid Tower'] })
  assert.deepEqual(cheap.facets.cooler, ['Air cooler'])
  assert.deepEqual([empty.cpu, empty.gpu, empty.total], [null, null, 0])
})

test('filters: search, price, date shared and the parts inside; counts leave out their own filter', () => {
  const cards = [white, cheap, empty]
  const q = emptyGalleryQuery()
  const ids = (query: typeof q) => filterCards(cards, query, NOW).map((c) => c.build.id)
  assert.deepEqual(ids({ ...q, q: 'bob' }), [10])
  assert.deepEqual(ids({ ...q, q: 'ryzen white' }), [1])
  assert.deepEqual(ids({ ...q, price: [1000, null] }), [1])
  assert.deepEqual(ids({ ...q, price: [null, 500] }), [10, 400])
  // An unshared build of the reader's own has no date shared.
  assert.deepEqual(ids({ ...q, published: 'week' }), [1])
  assert.deepEqual(ids({ ...q, published: 'month' }), [1, 10])
  assert.deepEqual(ids({ ...q, choices: { socket: ['AM5', 'LGA 1700'] } }), [1, 10])
  assert.deepEqual(ids({ ...q, choices: { socket: ['AM5'], cooler: ['Air cooler'] } }), [])

  const counts = galleryCounts(cards, { ...q, choices: { socket: ['AM5'] } }, NOW)
  assert.deepEqual([...counts.socket!], [['AM5', 1], ['LGA 1700', 1]])
  assert.deepEqual([...counts.cooler!], [['Liquid cooler (360 mm)', 1]])
})

test('sorted newest or oldest shared, by votes or by total', () => {
  const ids = (sort: Parameters<typeof sortCards>[1]) => sortCards([cheap, empty, white], sort).map((c) => c.build.id)
  assert.deepEqual(ids('new'), [1, 10, 400])
  assert.deepEqual(ids('old'), [400, 10, 1])
  assert.deepEqual(ids('votes'), [10, 1, 400])
  assert.deepEqual(ids('price'), [1, 10, 400])
})

test('my own builds are sorted by when they were started, shared or not', () => {
  assert.deepEqual(sortCards([cheap, empty, white], 'new', true).map((c) => c.build.id), [400, 10, 1])
})

test('featured builds come first on their own, cheapest first; the rest keep the chosen order (T-186)', () => {
  const at = daysAgo(1)
  const big = cardOf(build(20, { featured: at }), [line('cpu', 'Big', 300000)])
  const small = cardOf(build(21, { featured: at }), [line('cpu', 'Small', 50000)])
  const { featured, rest } = splitFeatured([white, big, cheap, small])
  assert.deepEqual(featured.map((c) => c.build.id), [21, 20])
  assert.deepEqual(rest.map((c) => c.build.id), [1, 10])
})
