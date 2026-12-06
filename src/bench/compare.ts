// npm run bench:compare (T-214): PassMark's scores (catalog/bench-passmark.json, T-209) beside the published ones
// (catalog/bench.json), on this PC only: both rankings, the X3D factor, and the builder's template picks with each.
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { onSite as shops } from '../adapters/index.ts'
import { loadCatalog } from '../catalog/catalog.ts'
import { isTooOld } from '../derive/prices.ts'
import { buildProducts } from '../derive/products.ts'
import { createMatcher } from '../match/matcher.ts'
import { BUDGETS, PINNED_CPU, resolutionFor, rowsOf } from '../pipeline/templates.ts'
import { openStore } from '../pipeline/store.ts'
import type { Manifest } from '../publish/bundle.ts'
import { CATEGORIES } from '../shared/types.ts'
import { runBuilder, type BuilderInput } from '../web/builder.ts'
import type { Bench, ChipScore } from './bench.ts'

const root = new URL('../../', import.meta.url)
const file = (p: string) => fileURLToPath(new URL(p, root))
if (!existsSync(file('catalog/bench-passmark.json'))) throw new Error('No catalog/bench-passmark.json: run "npm run bench:sync -- --passmark" first')
const now = JSON.parse(readFileSync(file('catalog/bench.json'), 'utf8')) as Bench
const pm = JSON.parse(readFileSync(file('catalog/bench-passmark.json'), 'utf8')) as Bench & { x3dFactor: number }

console.log(`PassMark built ${pm.builtAt.slice(0, 10)}, X3D factor ${pm.x3dFactor}; published scores built ${now.builtAt.slice(0, 10)}.`)
const rank = (list: ChipScore[], by: 'gaming' | 'work') => {
  const sorted = list.filter((c) => c[by] !== null).sort((a, b) => b[by]! - a[by]!)
  return new Map(sorted.map((c, i) => [c.key, i + 1]))
}
for (const [kind, label] of [['cpu', 'CPUs'], ['gpu', 'Graphics chips']] as const) {
  for (const by of ['gaming', 'work'] as const) {
    if (kind === 'gpu' && by === 'work') continue // both use Blender Open Data
    const old = new Map(now[kind].map((c) => [c.key, c]))
    const rn = rank(now[kind], by)
    const rp = rank(pm[kind], by)
    console.log(`\n${label}, ${by}: PassMark (rank) | published (rank) | name`)
    for (const c of [...pm[kind]].sort((a, b) => (b[by] ?? -1) - (a[by] ?? -1))) {
      const o = old.get(c.key)?.[by] ?? null
      const cell = (v: number | null, r: number | undefined) => (v === null ? '     -      ' : `${v.toFixed(1).padStart(6)} (${String(r).padStart(3)})`)
      console.log(`  ${cell(c[by], rp.get(c.key))} | ${cell(o, rn.get(c.key))} | ${c.name}`)
    }
  }
}

// The builder's gaming template picks (T-186) from today's prices, with each set of scores.
const store = openStore(file('data/prices.db'))
try {
  const t = Date.now()
  const parts = loadCatalog()
  const match = createMatcher(parts, JSON.parse(readFileSync(file('src/match/overrides.json'), 'utf8')))
  const listings = shops.flatMap((s) => CATEGORIES.flatMap((c) => store.current(s.id, c)).filter((l) => !(s.capture && isTooOld(l, t))))
  const products = buildProducts(listings, match, parts, (l) => store.history(l.shop, l.sku))
  const manifest = { shops: shops.map(({ id, name, country, host, currency }) => ({ id, name, country, host, currency })), rates: store.rates() } as Manifest
  const rowsBy = rowsOf(products, manifest, t)
  console.log('\nBuilder, gaming, cheapest prices today: PassMark | published')
  for (const euro of BUDGETS) {
    const input: BuilderInput = {
      budget: euro * 100, use: 'gaming', resolution: resolutionFor(euro), cpuBrand: 'any', gpuBrand: 'any', memoryGb: null, storageTb: null,
      caseSize: 'any', cooling: 'any', countries: [], owned: {}, skip: [], keep: {},
    }
    const pin = PINNED_CPU[euro]
    const pinned = pin && rowsBy.cpu.filter((r) => pin.test(r.product.name) && r.price !== null).sort((a, b) => a.price! - b.price!)[0]
    if (pinned) input.keep = { cpu: pinned.id }
    const pick = (bench: Bench) => {
      const best = runBuilder(input, rowsBy, bench, manifest, t).best
      if (!best) return 'no build'
      const part = (c: string) => best.picks.find((p) => p.category === c)?.row.product.name ?? 'CPU graphics'
      return `${part('cpu')} + ${part('gpu')}, €${Math.round(best.total / 100)}`
    }
    console.log(`  €${euro} (${input.resolution}${pinned ? ', CPU pinned' : ''})\n    PassMark:  ${pick(pm)}\n    published: ${pick(now)}`)
  }
} finally {
  store.close()
}
