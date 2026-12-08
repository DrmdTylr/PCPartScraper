import type { Bench } from '../../bench/bench.ts'
import type { IndexProduct, Manifest, OfferHistory } from '../../publish/bundle.ts'
import { decrypt } from '../../shared/crypto.ts'
import { shardOf } from '../../shared/shard.ts'
import type { Category } from '../../shared/types.ts'
import type { Region, TrendCategory, TrendFile, TrendGroup } from '../../derive/trends.ts'

export class NotFound extends Error {}
export class WrongCode extends Error {}

async function read<T>(key: CryptoKey, path: string): Promise<T> {
  // The manifest keeps its name between publishes, so it must never come from a cache.
  const res = await fetch(import.meta.env.BASE_URL + path, { cache: path.endsWith('manifest.bin') ? 'no-store' : 'default' })
  if (res.status === 404 || res.headers.get('content-type')?.includes('text/html')) throw new NotFound(path)
  if (!res.ok) throw new Error(`The site answered ${res.status}.`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  let open: Uint8Array
  try {
    open = await decrypt(key, path, bytes)
  } catch {
    throw new WrongCode()
  }
  return JSON.parse(new TextDecoder().decode(open)) as T
}

export const loadManifest = (key: CryptoKey) => read<Manifest>(key, 'data/manifest.bin')

export class Data {
  readonly manifest: Manifest
  readonly #key: CryptoKey
  readonly #cache = new Map<string, Promise<unknown>>()
  constructor(key: CryptoKey, manifest: Manifest) {
    this.#key = key
    this.manifest = manifest
  }

  #get<T>(name: string): Promise<T> {
    let p = this.#cache.get(name)
    if (!p) {
      p = read<T>(this.#key, `data/${this.manifest.buildId}/${name}.bin`)
      this.#cache.set(name, p)
      p.catch(() => this.#cache.delete(name))
    }
    return p as Promise<T>
  }

  async category(category: Category): Promise<IndexProduct[]> {
    return (await this.#get<{ products: IndexProduct[] }>(`index-${category}`)).products
  }

  /** The chips' scores (T-172); null for a bundle published before them. */
  async bench(): Promise<Bench | null> {
    return this.#get<Bench>('bench').catch((e: unknown) => {
      if (e instanceof NotFound) return null
      throw e
    })
  }

  /** The trend groups (T-232); none for a bundle published before trends. */
  async trendGroups(): Promise<TrendGroup[]> {
    return (await this.#get<{ groups: TrendGroup[] }>('trends').catch((e: unknown) => {
      if (e instanceof NotFound) return { groups: [] }
      throw e
    })).groups
  }

  async trends(region: Region, category: TrendCategory): Promise<TrendFile> {
    return this.#get<TrendFile>(`trends-${region}-${category}`)
  }

  async history(category: Category, id: string): Promise<OfferHistory[]> {
    const shard = await this.#get<Record<string, OfferHistory[]>>(`hist-${category}-${shardOf(id)}`)
    return Object.hasOwn(shard, id) ? shard[id]! : []
  }
}
