// PassMark scores (T-209): CPU gaming from the single-thread rating, X3D chips raised for their cache; CPU work from
// CPU Mark; graphics gaming from G3D Mark. Their prices are ignored. Built into catalog/bench-passmark.json, which
// nothing publishes until PassMark gives permission (docs/terms-review.md, T-213).
import { load } from 'cheerio'
import { cpuKey, gpuKey, type Bench, type ChipScore, type Source } from './bench.ts'
import { BLENDER, scaled } from './sources.ts'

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
 * Review 1080p gaming scores of CPUs without the X3D cache (Tom's Hardware, as kept in catalog/bench/cpu-gaming.json
 * on 06 Dec 2026; F/KF twins left out). The blend of single-thread and CPU Mark is fitted to these (T-216).
 */
const REVIEW_GAMING: [key: string, score: number][] = [
  ['core i9 14900k', 80.8], ['core ultra 7 270k', 80.4], ['ryzen 9 9950x', 79.7], ['core i9 13900k', 79.4], ['core i7 14700k', 79],
  ['core i7 13700k', 78.4], ['core ultra 9 285k', 74.3], ['ryzen 7 9700x', 77.9], ['ryzen 9 9900x', 76.2], ['core ultra 5 250k', 75.6],
  ['core i5 14600k', 75], ['ryzen 5 9600x', 74.9], ['core i5 13600k', 73.1], ['ryzen 7 7700x', 72.8], ['core ultra 7 265k', 72.5],
  ['ryzen 5 7600x', 69.4], ['core ultra 5 245k', 69.2], ['ryzen 7 7700', 68], ['ryzen 9 7900x', 71.3], ['core i5 14400', 58.8],
  ['ryzen 9 7950x', 73.2], ['core i7 12700k', 67.8], ['core ultra 5 225', 64.4], ['core i5 12600k', 62.7], ['core i5 13400', 59.5],
  ['ryzen 5 8600g', 58.4], ['ryzen 7 8700g', 61], ['ryzen 7 5700g', 50.2], ['ryzen 5 5600g', 48.7], ['core i3 13100', 47.7],
  ['ryzen 9 7900', 69.1], ['ryzen 5 7600', 65.1], ['ryzen 9 5950x', 58.8], ['ryzen 9 5900x', 58.5], ['ryzen 7 5800x', 57.8],
  ['ryzen 7 5700x', 56.7], ['ryzen 5 5600x', 55.1], ['core i5 12400', 54.4], ['ryzen 9 3950x', 47.5], ['ryzen 7 3800xt', 46.9],
  ['ryzen 9 3900xt', 46.8], ['ryzen 7 3700x', 46.7], ['ryzen 7 3800x', 46.6], ['ryzen 5 3600xt', 46.2], ['ryzen 5 3600', 44.8],
  ['ryzen 5 3600x', 44.7], ['ryzen 3 3300x', 44.1], ['ryzen 7 pro 4750g', 38.2], ['ryzen 3 3100', 37.7], ['ryzen 5 3400g', 31.9],
  ['ryzen 3 3200g', 30], ['core i9 12900k', 69.5],
]

/**
 * The CPU gaming blend (T-216, T-217): single-thread × min(CPU Mark ÷ single-thread, cap)^w. CPU Mark ÷ single-thread
 * is roughly how many cores' worth a chip has; games stop gaining past some count, so it counts only up to the cap.
 * w is tried from 0 to 1 in steps of 0.05 and the cap from 2 to 20 in steps of 0.5; the pair whose logs differ least
 * (in variance) from the review scores' logs wins, so the overall scale does not matter.
 * spread: how far a typical chip sits from its review score after the fit, in percent.
 */
export function fitBlend(single: Map<string, number>, multi: Map<string, number>, reviews = REVIEW_GAMING): { w: number; cap: number; chips: number; spread: number } {
  const have = reviews.filter(([k]) => single.has(k) && multi.has(k))
  if (have.length < 10) throw new Error(`CPU blend: PassMark has only ${have.length} of the calibration chips`)
  let best = { w: 0, cap: 2, chips: have.length, spread: Infinity }
  for (let i = 0; i <= 20; i++) {
    for (let j = 4; j <= 40; j++) {
      const w = i / 20, cap = j / 2
      const r = have.map(([k, g]) => Math.log(g) - Math.log(blend(single.get(k)!, multi.get(k)!, w, cap)))
      const mean = r.reduce((a, b) => a + b, 0) / r.length
      const sd = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / r.length)
      if (sd < best.spread - 1e-12) best = { w, cap, chips: have.length, spread: sd }
    }
  }
  return { ...best, spread: Math.round((Math.exp(best.spread) - 1) * 1000) / 10 }
}
export const blend = (single: number, multi: number, w: number, cap: number) => single * Math.min(multi / single, cap) ** w

/**
 * How much more an X3D chip games than its blended score says: per pair, the review gaming gap over the blended
 * gap; the median of those, to 3 decimals. scores: the blended score per chip key.
 */
export function x3dFactor(scores: Map<string, number>): { factor: number; pairs: { x3d: string; plain: string; ratio: number }[] } {
  const pairs = X3D_PAIRS.flatMap(([x3d, plain, gx, gp]) => {
    const sx = scores.get(x3d), sp = scores.get(plain)
    return sx && sp ? [{ x3d, plain, ratio: gx / gp / (sx / sp) }] : []
  })
  if (!pairs.length) throw new Error('X3D factor: PassMark has none of the calibration pairs')
  const r = pairs.map((p) => p.ratio).sort((a, b) => a - b)
  const mid = r.length >> 1
  const median = r.length % 2 ? r[mid]! : (r[mid - 1]! + r[mid]!) / 2
  return { factor: Math.round(median * 1000) / 1000, pairs }
}

/**
 * TechPowerUp's relative gaming performance (RTX 3080 = 100), as its API answered on 06 Dec 2026. Kept here so the
 * RX 9000 factor can be worked out after TechPowerUp's scores leave bench.json (T-210).
 */
const TPU_GAMING: [key: string, score: number][] = [
  ['arc a770|16', 55.4], ['arc b580', 62.4], ['rtx 3070', 79.1], ['rtx 3080', 100], ['rtx 3090', 112.5], ['rtx 4060', 62.5],
  ['rtx 4060 ti|16', 75.1], ['rtx 4060 ti|8', 78.1], ['rtx 4070', 102.6], ['rtx 4070 super', 107.5], ['rtx 4070 ti', 115.3],
  ['rtx 4070 ti super', 126], ['rtx 4080', 149.3], ['rtx 4080 super', 150.6], ['rtx 4090', 195.2], ['rtx 5050', 60.8],
  ['rtx 5060', 76.9], ['rtx 5060 ti|16', 89.3], ['rtx 5060 ti|8', 88.7], ['rtx 5070', 114.2], ['rtx 5070 ti', 147.1],
  ['rtx 5080', 168.6], ['rtx 5090', 255.9], ['rx 7600', 58.9], ['rx 7600 xt', 62.7], ['rx 7700 xt', 87.4], ['rx 7800 xt', 99.7],
  ['rx 7900 gre', 105.8], ['rx 7900 xt', 128.5], ['rx 7900 xtx', 149.2],
  ['rx 9060 xt|16', 84.8], ['rx 9060 xt|8', 80], ['rx 9070', 125.9], ['rx 9070 xt', 140.5],
]
/** AMD's RX 9000 (RDNA 4) cards, which G3D Mark rates below what games show (T-215). */
export const isRdna4 = (key: string) => /^rx 9\d{3}\b/.test(key)
const med = (a: number[]) => { const r = [...a].sort((x, y) => x - y), m = r.length >> 1; return r.length % 2 ? r[m]! : (r[m - 1]! + r[m]!) / 2 }

/**
 * How far G3D Mark under-rates RX 9000 cards. G3D Mark squeezes fast cards together, so each RX 9000 card is set
 * against the 5 other cards nearest it in TechPowerUp's score: its TechPowerUp-to-G3D ratio over theirs. The median
 * of those, to 3 decimals. g3d: G3D Mark of a chip key (g3dLookup), any scale.
 */
export function rdna4Factor(g3d: (key: string) => number | undefined): { factor: number; cards: { key: string; ratio: number }[] } {
  const have = TPU_GAMING.flatMap(([key, tpu]) => { const g = g3d(key); return g ? [{ key, tpu, q: tpu / g }] : [] })
  const refs = have.filter((c) => !isRdna4(c.key))
  const cards = have.filter((c) => isRdna4(c.key)).map((c) => {
    const near = [...refs].sort((a, b) => Math.abs(a.tpu - c.tpu) - Math.abs(b.tpu - c.tpu)).slice(0, 5)
    return { key: c.key, ratio: c.q / med(near.map((n) => n.q)) }
  })
  if (!cards.length || refs.length < 5) throw new Error('RX 9000 factor: PassMark lacks the calibration cards')
  return { factor: Math.round(med(cards.map((c) => c.ratio)) * 1000) / 1000, cards }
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

/**
 * A chip key's G3D Mark listing. PassMark lists some chips with their memory size and some without: the RTX 3060 has
 * both "12GB" and "8GB" listings, the RTX 4060 Ti only "16GB" beside the plain 8 GB card, the Arc A770 only plain. A
 * sized chip takes the plain listing when PassMark has no listing of its own size.
 */
export function g3dLookup(rows: PassmarkRow[]): (key: string) => PassmarkRow | undefined {
  const g3d = byKey(rows, gpuName)
  return (k) => g3d.get(k) ?? g3d.get(k.split('|')[0]!)
}

/**
 * How much more an X3D2 (the cache on both halves) games than its X3D twin: reviews in April 2026 had the 9950X3D2
 * level to 4% ahead at 1080p (TechPowerUp on par, Gamers Nexus 0–6% by game, TechSpot 4%), so 2% (T-332).
 */
const DUAL_CACHE = 1.02

export function passmarkBench(o: {
  single: PassmarkRow[]; multi: PassmarkRow[]; g3d: PassmarkRow[]; x3d: number
  /** CPU gaming blend: weight and cap (fitBlend). */
  w: number; cap: number
  /** RX 9000 cards' G3D Mark is multiplied by this (rdna4Factor). */
  rdna4: number
  /** Graphics work keeps Blender Open Data (fromBlender's gpu map). */
  gpuWork: Map<string, number>
  /** TechPowerUp's card length, power draw and plugs from the last good run; the compatibility checks use them. */
  gpuFacts: Bench['gpuFacts']
  cpuChips: { key: string; name: string }[]; gpuChips: { key: string; name: string }[]; builtAt: string
}): { bench: Bench; unmatched: { cpu: string[]; gpu: string[] } } {
  const single = byKey(o.single, cpuKey), multi = byKey(o.multi, cpuKey), g3dOf = g3dLookup(o.g3d)
  const isX3d = (k: string) => /x3d/.test(k)
  const gamingRaw = new Map([...single].flatMap(([k, r]) => {
    const m = multi.get(k)
    return m ? [[k, blend(r.score, m.score, o.w, o.cap) * (isX3d(k) ? o.x3d : 1)] as const] : []
  }))
  // An X3D2 has the cache on both halves, so it games at least as well as its twin; PassMark's single thread has it a
  // little lower (a lower boost clock), so it takes its twin's score raised by DUAL_CACHE instead (T-332).
  const twinOf = (k: string) => (/x3d2$/.test(k) && gamingRaw.has(k.slice(0, -1)) ? k.slice(0, -1) : null)
  for (const k of gamingRaw.keys()) {
    const twin = twinOf(k)
    if (twin) gamingRaw.set(k, Math.max(gamingRaw.get(k)!, gamingRaw.get(twin)! * DUAL_CACHE))
  }
  const cpuGaming = scaled(gamingRaw, o.cpuChips.map((c) => c.key))
  const cpuWork = scaled(new Map([...multi].map(([k, r]) => [k, r.score])), o.cpuChips.map((c) => c.key))
  const cpu: ChipScore[] = o.cpuChips.map(({ key, name }) => {
    const s = single.get(key), m = multi.get(key)
    return {
      key, name,
      gaming: s && m ? cpuGaming(key) : null,
      gamingFrom: s && m ? source(`PassMark single-thread × (CPU Mark ÷ single-thread, at most ${o.cap})^${o.w}${isX3d(key) ? ` × ${o.x3d} for the X3D cache` : ''}${twinOf(key) ? `, as the ${name.replace(/^AMD Ryzen \d /, '').replace(/2$/, '')} × ${DUAL_CACHE} for the second cache` : ''}`, s.url) : null,
      work: m ? cpuWork(key) : null,
      workFrom: m ? source('PassMark CPU Mark', m.url) : null,
    }
  })
  const keys = o.gpuChips.map((c) => c.key)
  const raw = (k: string) => { const g = g3dOf(k); return g ? g.score * (isRdna4(k) ? o.rdna4 : 1) : 0 }
  const top = Math.max(0, ...keys.map(raw))
  const gpuWork = scaled(o.gpuWork, keys)
  const gpu: ChipScore[] = o.gpuChips.map(({ key, name }) => {
    const g = g3dOf(key)
    const work = gpuWork(key)
    return {
      key, name,
      gaming: g && top ? Math.round((1000 * raw(key)) / top) / 10 : null,
      gamingFrom: g ? source(isRdna4(key) ? `PassMark G3D Mark × ${o.rdna4} for RX 9000` : 'PassMark G3D Mark', g.url) : null,
      work, workFrom: work === null ? null : BLENDER,
    }
  })
  return {
    bench: { builtAt: o.builtAt, cpu, gpu, gpuFacts: o.gpuFacts },
    unmatched: { cpu: cpu.filter((c) => c.gaming === null).map((c) => c.name), gpu: gpu.filter((c) => c.gaming === null).map((c) => c.name) },
  }
}

const source = (name: string, url: string): Source => ({ name, url })
