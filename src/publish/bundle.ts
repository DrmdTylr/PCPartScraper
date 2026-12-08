import { randomBytes } from 'node:crypto'
import { drops, lowest, type Offer, type Point } from '../derive/prices.ts'
import type { Bench } from '../bench/bench.ts'
import type { Product } from '../derive/products.ts'
import { REGIONS, TREND_CATEGORIES, trendFile, trendGroups, type Region } from '../derive/trends.ts'
import type { RunRow } from '../pipeline/store.ts'
import { encrypt } from '../shared/crypto.ts'
import { shardOf } from '../shared/shard.ts'
import { CATEGORIES, type Category, type Shop } from '../shared/types.ts'

export type ShopInfo = Pick<Shop, 'id' | 'name' | 'country' | 'host' | 'currency'>
export type Manifest = {
  buildId: string
  builtAt: string
  counts: Record<Category, number>
  /** Size of the recorded history, to notice if it is ever lost. */
  priceRows: number
  shops: ShopInfo[]
  rates: Record<string, number>
  /** Latest run per shop and category. */
  runs: RunRow[]
}
/** An offer as the lists need it: no full history, but a short trend. */
export type IndexOffer = Omit<Offer, 'history' | 'title'> & {
  drops: ReturnType<typeof drops>
  low: ReturnType<typeof lowest>
  /** First recorded time, then up to 20 recent [time, price] steps. */
  since: string
  trend: [at: string, price: number][]
}
export type IndexProduct = Omit<Product, 'offers'> & { offers: IndexOffer[] }
export type OfferHistory = { shop: string; sku: string; title: string; points: Point[] }

export function toIndex(p: Product, now: number): IndexProduct {
  return {
    ...p,
    offers: p.offers.map(({ history, title: _title, ...o }) => ({
      ...o,
      drops: drops({ ...o, title: '', history }, now),
      low: lowest({ ...o, title: '', history }, now),
      since: history[0]?.at ?? o.lastSeen,
      trend: history.flatMap((h): [string, number][] => (h.price === null ? [] : [[h.at, h.price]])).slice(-20),
    })),
  }
}

/** Every data file to publish, encrypted, by its path on the site. */
export async function makeBundle(
  products: Product[],
  extra: Omit<Manifest, 'buildId' | 'builtAt' | 'counts'>,
  key: CryptoKey,
  now: number,
  /** The chips' scores (catalog/bench.json, T-172), or null before the first bench:sync. */
  bench: Bench | null = null,
): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>()
  const buildId = randomBytes(8).toString('hex')
  const add = async (path: string, value: unknown) => {
    files.set(path, await encrypt(key, path, new TextEncoder().encode(JSON.stringify(value))))
  }
  const counts = {} as Record<Category, number>
  for (const category of CATEGORIES) {
    const list = products.filter((p) => p.category === category)
    counts[category] = list.length
    await add(`data/${buildId}/index-${category}.bin`, { products: list.map((p) => toIndex(p, now)) })
    const shards = new Map<string, Record<string, OfferHistory[]>>()
    for (const p of list) {
      const shard = shardOf(p.id)
      const group = shards.get(shard) ?? {}
      group[p.id] = p.offers.map((o) => ({ shop: o.shop, sku: o.sku, title: o.title, points: o.history }))
      shards.set(shard, group)
    }
    for (const [shard, group] of shards) await add(`data/${buildId}/hist-${category}-${shard}.bin`, group)
  }
  if (bench) await add(`data/${buildId}/bench.bin`, bench)
  // Price trends (T-232): the groups, then each region's figures for each part type.
  const country = new Map(extra.shops.map((s) => [s.id, s.country]))
  await add(`data/${buildId}/trends.bin`, { groups: trendGroups(products) })
  for (const region of Object.keys(REGIONS) as Region[]) {
    for (const category of TREND_CATEGORIES) await add(`data/${buildId}/trends-${region}-${category}.bin`, trendFile(products, category, region, country, now))
  }
  const manifest: Manifest = { buildId, builtAt: new Date(now).toISOString(), counts, ...extra }
  await add('data/manifest.bin', manifest)
  return files
}
