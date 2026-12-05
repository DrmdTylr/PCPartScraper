// Template builds (T-186): after each publish, the builder makes a gaming PC at each budget from the new prices, and the
// owner account's featured build for that budget gets its parts. Parts are not pinned to a shop: each is counted at its
// cheapest, as the builder counted it.
import type { Bench } from '../bench/bench.ts'
import type { Product } from '../derive/products.ts'
import { toIndex, type Manifest } from '../publish/bundle.ts'
import { CATEGORIES, type Category } from '../shared/types.ts'
import { runBuilder, type BuilderInput, type Resolution } from '../web/builder.ts'
import { toRows, type Row } from '../web/rows.ts'
import type { Template } from '../worker/api.ts'
import { adminCall, type Admin } from '../worker/admin.ts'

/** Euro, as the owner asked (05 Dec). */
export const BUDGETS = [500, 1000, 1500, 2000, 2500, 3000]
/** The screen each budget is made for. */
export const resolutionFor = (euro: number): Resolution => (euro <= 1000 ? '1080p' : euro <= 2000 ? '1440p' : '4k')
const label: Record<Resolution, string> = { '1080p': '1080p', '1440p': '1440p', '4k': '4K' }
/** CPUs the owner picked for a budget (05 Dec, T-192): the €500 one uses the Ryzen 5 8600G and its own graphics. */
export const PINNED_CPU: Record<number, RegExp> = { 500: /\bRyzen 5 8600G\b/i }

export function templateBuilds(rowsBy: Record<Category, Row[]>, bench: Bench, manifest: Manifest, now: number, run = runBuilder): Template[] {
  return BUDGETS.flatMap((euro) => {
    const resolution = resolutionFor(euro)
    const input: BuilderInput = {
      budget: euro * 100, use: 'gaming', resolution, cpuBrand: 'any', gpuBrand: 'any', memoryGb: null, storageTb: null,
      caseSize: 'any', cooling: 'any', countries: [], owned: {}, skip: [], keep: {},
    }
    const pin = PINNED_CPU[euro]
    if (pin) {
      const cpu = (rowsBy.cpu ?? []).filter((r) => pin.test(r.product.name) && r.price !== null).sort((a, b) => a.price! - b.price!)[0]
      if (!cpu) return []
      input.keep = { cpu: cpu.id }
    }
    const best = run(input, rowsBy, bench, manifest, now).best
    if (!best) return []
    const card = best.picks.some((p) => p.category === 'gpu')
    const name = card ? `€${euro.toLocaleString('en-IE')} gaming PC for ${label[resolution]}` : `€${euro.toLocaleString('en-IE')} PC with the CPU's own graphics`
    return [{ budget: euro * 100, name, items: best.picks.map((p) => ({ category: p.category, partId: p.row.product.id, label: p.row.product.name, quantity: p.quantity, shop: null })) }]
  })
}

/** Every category's rows from the published products, as the site makes them. */
export const rowsOf = (products: Product[], manifest: Manifest, now: number): Record<Category, Row[]> =>
  Object.fromEntries(CATEGORIES.map((c) => [c, toRows(products.filter((p) => p.category === c).map((p) => toIndex(p, now)), manifest, now)])) as Record<Category, Row[]>

/** Makes the templates from the published products and sends them to the accounts API. */
export async function sendTemplates(products: Product[], prices: Pick<Manifest, 'shops' | 'rates'>, bench: Bench, admin: Admin, now: number): Promise<number> {
  const manifest = prices as Manifest
  const templates = templateBuilds(rowsOf(products, manifest, now), bench, manifest, now)
  if (templates.length) await adminCall(admin, 'templates', { templates })
  return templates.length
}
