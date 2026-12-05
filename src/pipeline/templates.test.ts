import test from 'node:test'
import assert from 'node:assert/strict'
import type { Bench } from '../bench/bench.ts'
import type { Manifest } from '../publish/bundle.ts'
import type { Category } from '../shared/types.ts'
import type { BuilderInput, BuilderOutput } from '../web/builder.ts'
import type { Row } from '../web/rows.ts'
import { resolutionFor, templateBuilds } from './templates.ts'

test('a gaming build for each budget, the screen growing with it; a budget the builder cannot fill is left out (T-186)', () => {
  const asked: BuilderInput[] = []
  const run = (input: BuilderInput): BuilderOutput => {
    asked.push(input)
    if (input.budget === 70000) return { best: null, alternatives: [], problem: 'Too little' }
    const row = { product: { id: 'ryzen-5-7600', name: 'AMD Ryzen 5 7600' } } as unknown as Row
    const card = { product: { id: 'rx-9060-xt', name: 'RX 9060 XT' } } as unknown as Row
    return { best: { picks: [{ category: 'cpu', row, quantity: 1, each: 18000, shop: 'scan', owned: false, reason: '' }, { category: 'gpu', row: card, quantity: 1, each: 30000, shop: 'scan', owned: false, reason: '' }], total: 48000, left: 0, score: 1, checks: [], notes: [] }, alternatives: [], problem: null }
  }
  const apu = { id: 'cpu-9600x', price: 17000, product: { name: 'AMD Ryzen 5 9600X' } } as unknown as Row
  const out = templateBuilds({ cpu: [apu] } as unknown as Record<Category, Row[]>, {} as Bench, {} as Manifest, 0, run)
  assert.deepEqual(asked[0]!.keep, { cpu: 'cpu-9600x' }, 'the €700 build keeps the 9600X')
  assert.deepEqual(asked[1]!.keep, {})
  assert.deepEqual(asked.map((a) => [a.budget, a.use, a.resolution]), [
    [70000, 'gaming', '1080p'], [100000, 'gaming', '1080p'], [150000, 'gaming', '1440p'],
    [200000, 'gaming', '1440p'], [250000, 'gaming', '4k'], [300000, 'gaming', '4k'],
  ])
  assert.deepEqual(out.map((t) => t.budget), [100000, 150000, 200000, 250000, 300000])
  assert.equal(out[0]!.name, '€1,000 gaming PC for 1080p')
  assert.equal(out[4]!.name, '€3,000 gaming PC for 4K')
  // Not pinned: each part at its cheapest shop.
  assert.deepEqual(out[0]!.items[0], { category: 'cpu', partId: 'ryzen-5-7600', label: 'AMD Ryzen 5 7600', quantity: 1, shop: null })
  assert.equal(resolutionFor(2000), '1440p')
})
