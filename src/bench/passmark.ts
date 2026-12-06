// PassMark scores (T-209): CPU gaming from the single-thread rating, X3D chips raised for their cache; CPU work from
// CPU Mark; graphics gaming from G3D Mark. Their prices are ignored. Built into catalog/bench-passmark.json, which
// nothing publishes until PassMark gives permission (docs/terms-review.md, T-213).
import { load } from 'cheerio'
import { cpuKey, gpuKey, type Bench, type ChipScore, type Source } from './bench.ts'
import { scaled } from './sources.ts'

export type PassmarkRow = { name: string; score: number; url: string }

/**
 * Every chip in a PassMark chart page, first score per chip. A page can hold several score lists (the single-thread
 * page splits chips by kind); the value lists after them repeat the chips with mark per dollar, and are skipped by
 * their extra mark column.
 */
export function parsePassmark(html: string, pageUrl: string): PassmarkRow[] {
  const $ = load(html)
  const rows = new Map<string, PassmarkRow>()
  $('ul.chartlist > li').each((_, li) => {
    if ($(li).find('.mark-neww').length) return
    const name = $(li).find('.prdname').first().text().trim()
    const score = Number($(li).find('.count').first().text().replace(/,/g, ''))
    const href = $(li).find('a').first().attr('href')
    if (!name || !href || !(score > 0) || rows.has(name)) return
    rows.set(name, { name, score, url: new URL(href, pageUrl).href })
  })
  return [...rows.values()]
}

/**
 * Review 1080p gaming scores of X3D chips and their same-generation twins without the cache (Tom's Hardware, as kept in
 * catalog/bench/cpu-gaming.json on 06 Dec 2026). Kept here so the factor can be worked out after those tables go (T-210).
 */
const X3D_PAIRS: [x3d: string, plain: string, x3dGaming: number, plainGaming: number][] = [
  ['ryzen 7 9800x3d', 'ryzen 7 9700x', 100, 77.9],
  ['ryzen 9 9950x3d', 'ryzen 9 9950x', 98.6, 79.7],
  ['ryzen 9 9900x3d', 'ryzen 9 9900x', 90.4, 76.2],
  ['ryzen 7 7800x3d', 'ryzen 7 7700x', 87.8, 72.8],
  ['ryzen 9 7950x3d', 'ryzen 9 7950x', 86.8, 73.2],
  ['ryzen 9 7900x3d', 'ryzen 9 7900x', 79.5, 71.3],
  ['ryzen 5 7600x3d', 'ryzen 5 7600x', 83.1, 69.4],
  ['ryzen 7 5800x3d', 'ryzen 7 5800x', 78.6, 57.8],
  ['ryzen 7 5700x3d', 'ryzen 7 5700x', 77.2, 56.7],
]

/**
 * How much more an X3D chip games than its single-thread rating says: per pair, the review gaming gap over the
 * single-thread gap; the median of those, to 3 decimals.
 */
export function x3dFactor(single: Map<string, number>): { factor: number; pairs: { x3d: string; plain: string; ratio: number }[] } {
  const pairs = X3D_PAIRS.flatMap(([x3d, plain, gx, gp]) => {
    const sx = single.get(x3d), sp = single.get(plain)
    return sx && sp ? [{ x3d, plain, ratio: gx / gp / (sx / sp) }] : []
  })
  if (!pairs.length) throw new Error('X3D factor: PassMark has none of the calibration pairs')
  const r = pairs.map((p) => p.ratio).sort((a, b) => a - b)
  const mid = r.length >> 1
  const median = r.length % 2 ? r[mid]! : (r[mid - 1]! + r[mid]!) / 2
  return { factor: Math.round(median * 1000) / 1000, pairs }
}

const byKey = <T>(rows: PassmarkRow[], key: (name: string) => T | null) => {
  const m = new Map<T, PassmarkRow>()
  for (const r of rows) {
    const k = key(r.name)
    if (k !== null && !m.has(k)) m.set(k, r)
  }
  return m
}
const gpuName = (name: string) => gpuKey(name.replace(/\s+Graphics$/i, ''), null)

export function passmarkBench(o: {
  single: PassmarkRow[]; multi: PassmarkRow[]; g3d: PassmarkRow[]; x3d: number
  /** Graphics work keeps Blender Open Data (fromBlender's gpu map). */
  gpuWork: Map<string, number>
  /** TechPowerUp's card length, power draw and plugs from the last good run; the compatibility checks use them. */
  gpuFacts: Bench['gpuFacts']
  cpuChips: { key: string; name: string }[]; gpuChips: { key: string; name: string }[]; builtAt: string
}): { bench: Bench; unmatched: { cpu: string[]; gpu: string[] } } {
  const single = byKey(o.single, cpuKey), multi = byKey(o.multi, cpuKey), g3d = byKey(o.g3d, gpuName)
  const isX3d = (k: string) => /x3d/.test(k)
  const gamingRaw = new Map([...single].map(([k, r]) => [k, isX3d(k) ? r.score * o.x3d : r.score]))
  const cpuGaming = scaled(gamingRaw, o.cpuChips.map((c) => c.key))
  const cpuWork = scaled(new Map([...multi].map(([k, r]) => [k, r.score])), o.cpuChips.map((c) => c.key))
  const cpu: ChipScore[] = o.cpuChips.map(({ key, name }) => {
    const s = single.get(key), m = multi.get(key)
    return {
      key, name,
      gaming: s ? cpuGaming(key) : null,
      gamingFrom: s ? source(isX3d(key) ? `PassMark single-thread × ${o.x3d} for the X3D cache` : 'PassMark single-thread', s.url) : null,
      work: m ? cpuWork(key) : null,
      workFrom: m ? source('PassMark CPU Mark', m.url) : null,
    }
  })
  // PassMark lists some chips with their memory size and some without: the RTX 3060 has both "12GB" and "8GB"
  // listings, the RTX 4060 Ti only "16GB" beside the plain 8 GB card, the Arc A770 only plain. A sized chip takes the
  // plain listing when PassMark has no listing of its own size.
  const plain = (k: string) => k.split('|')[0]!
  const g3dOf = (k: string) => g3d.get(k) ?? g3d.get(plain(k))
  const keys = o.gpuChips.map((c) => c.key)
  const top = Math.max(0, ...keys.map((k) => g3dOf(k)?.score ?? 0))
  const gpuWork = scaled(o.gpuWork, keys)
  const gpu: ChipScore[] = o.gpuChips.map(({ key, name }) => {
    const g = g3dOf(key)
    const work = gpuWork(key)
    return {
      key, name,
      gaming: g && top ? Math.round((1000 * g.score) / top) / 10 : null,
      gamingFrom: g ? source('PassMark G3D Mark', g.url) : null,
      work, workFrom: work === null ? null : { name: 'Blender Open Data', url: 'https://opendata.blender.org/' },
    }
  })
  return {
    bench: { builtAt: o.builtAt, cpu, gpu, gpuFacts: o.gpuFacts },
    unmatched: { cpu: cpu.filter((c) => c.gaming === null).map((c) => c.name), gpu: gpu.filter((c) => c.gaming === null).map((c) => c.name) },
  }
}

const source = (name: string, url: string): Source => ({ name, url })
