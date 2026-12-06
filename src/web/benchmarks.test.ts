import test from 'node:test'
import assert from 'node:assert/strict'
import { chipRows } from './benchmarks.ts'
import { toRows } from './rows.ts'
import type { Bench, ChipScore } from '../bench/bench.ts'
import type { IndexProduct, Manifest } from '../publish/bundle.ts'

const NOW = Date.parse('2026-12-05T12:00:00Z')
const none = { '24h': null, '7d': null, '30d': null, '90d': null }
const manifest: Manifest = {
  buildId: 'b', builtAt: '', counts: {} as Manifest['counts'], rates: { '2026-12-05': 1.2 }, runs: [], priceRows: 0,
  shops: [{ id: 'a', name: 'Shop A', country: 'DE', host: 'a.test', currency: 'EUR' }],
}
const product = (id: string, name: string, euro: number | null, specs: IndexProduct['specs'], category: 'cpu' | 'gpu' = 'gpu'): IndexProduct => ({
  id, category, name, brand: name.split(' ')[0]!, specs, filters: {},
  offers: euro === null ? [] : [{ shop: 'a', sku: id, url: `https://a.test/${id}`, price: euro * 100, currency: 'EUR', inStock: true, lastSeen: '2026-12-05T11:00:00Z', drops: none, low: null, since: '2026-12-01T00:00:00Z', trend: [] }],
})
const chip = (key: string, name: string, gaming: number | null, work: number | null): ChipScore =>
  ({ key, name, gaming, work, gamingFrom: gaming === null ? null : { name: 'PassMark G3D Mark', url: 'https://t.test' }, workFrom: null })
const bench: Bench = {
  builtAt: '', gpuFacts: {},
  cpu: [chip('ryzen 7 9800x3d', 'AMD Ryzen 7 9800X3D', 100, 70)],
  gpu: [chip('rtx 4070', 'GeForce RTX 4070', 102.6, 28), chip('rtx 5060 ti|16', 'GeForce RTX 5060 Ti 16 GB', 89.3, null), chip('rtx 3050', 'GeForce RTX 3050', null, 5)],
}

test('one row per chip, at its cheapest in-stock price, with score per €100 (T-175)', () => {
  const rows = toRows([
    product('a', 'MSI RTX 4070', 600, { chipset: 'GeForce RTX 4070', vram: 12 }),
    product('b', 'ASUS RTX 4070', 550, { chipset: 'GeForce RTX 4070', vram: 12 }),
    product('c', 'MSI RTX 5060 Ti 16GB', 450, { chipset: 'GeForce RTX 5060 Ti', vram: 16 }),
    product('d', 'MSI RTX 5060 Ti 8GB', 380, { chipset: 'GeForce RTX 5060 Ti', vram: 8 }),
  ], manifest, NOW)
  const out = chipRows(bench, 'gpu', rows)
  const r4070 = out.find((r) => r.key === 'rtx 4070')!
  assert.equal(r4070.price, 55000)
  assert.equal(r4070.listings, 2)
  assert.equal(r4070.per100, 18.7, '102.6 per €550 is 18.65 per €100')
  assert.equal(r4070.vram, 12)
  assert.equal(r4070.brand, 'NVIDIA')
  assert.equal(out.find((r) => r.key === 'rtx 5060 ti|16')!.price, 45000, 'the 8 GB card is not the 16 GB chip')
  const r3050 = out.find((r) => r.key === 'rtx 3050')!
  assert.deepEqual([r3050.gaming, r3050.price, r3050.per100, r3050.listings], [null, null, null, 0])
})

test('CPUs match by model and carry their socket', () => {
  const rows = toRows([product('x', 'AMD Ryzen 7 9800X3D 4.7 GHz 8-Core', 450, { socket: 'AM5' }, 'cpu')], manifest, NOW)
  const [r] = chipRows(bench, 'cpu', rows)
  assert.deepEqual([r!.price, r!.socket, r!.brand, r!.per100], [45000, 'AM5', 'AMD', 22.2])
})
