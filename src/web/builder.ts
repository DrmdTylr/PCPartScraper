// The builder (T-174): the fastest compatible PC for a budget. It searches every sensible CPU and graphics card pair,
// fills the other slots with the cheapest parts that fit and meet the floors, and keeps the best score within budget.
// No AI model: every reason is a template filled with the numbers below.
import { benchFor, type Bench, type ChipScore } from '../bench/bench.ts'
import { isStale } from '../derive/prices.ts'
import type { Manifest } from '../publish/bundle.ts'
import type { Category } from '../shared/types.ts'
import { checkBuild, gpuFact, psuNeeded, UNLISTED_COOLER_HEIGHT, UNLISTED_HEIGHT_NOTE, type Check, type Parts } from './compat.ts'
import { priceOf, type Row } from './rows.ts'

export type Use = 'gaming' | 'work' | 'both'
export type Resolution = '1080p' | '1440p' | '4k'
export type BuilderInput = {
  /** Euro cents. */
  budget: number
  use: Use; resolution: Resolution
  cpuBrand: 'any' | 'AMD' | 'Intel'; gpuBrand: 'any' | 'NVIDIA' | 'AMD' | 'Intel'
  memoryGb: 16 | 32 | 64 | null; storageTb: 1 | 2 | 4 | null
  caseSize: 'any' | 'Small' | 'Mid' | 'Full'; cooling: 'any' | 'Air' | 'Liquid'
  /** Shop countries to buy from; empty: all shops. */
  countries: string[]
  /** Part ids the reader already has: counted at €0, but scored and checked, and the rest is chosen around them. */
  owned: Partial<Record<'cpu' | 'gpu' | 'motherboard', string>>
  /** Slots left out: they cost nothing and are not checked. */
  skip: ('ram' | 'storage' | 'cooler' | 'case' | 'psu')[]
  /** Pinned part ids. */
  keep: Partial<Record<Category, string>>
}
export type Pick = { category: Category; row: Row; quantity: number; each: number; shop: string | null; owned: boolean; reason: string }
export type BuildResult = { picks: Pick[]; total: number; left: number; score: number; checks: Check[]; notes: string[] }
export type BuilderOutput = { best: BuildResult | null; alternatives: BuildResult[]; problem: string | null }

const GAMING_GPU: Record<Resolution, number> = { '1080p': 0.65, '1440p': 0.75, '4k': 0.85 }
/** From the slower of these on, a card needs a CPU of 6 cores or more (T-218). */
const STRONG_CARDS = ['rx 9070 gre', 'rtx 5070']
/** How much each chip score counts towards a build's score (each scaled 0-100 first). */
export function weights(use: Use, resolution: Resolution): { cpuGaming: number; gpuGaming: number; cpuWork: number; gpuWork: number } {
  const g = GAMING_GPU[resolution]
  const gaming = { cpuGaming: Math.round((1 - g) * 100) / 100, gpuGaming: g, cpuWork: 0, gpuWork: 0 }
  const work = { cpuGaming: 0, gpuGaming: 0, cpuWork: 0.7, gpuWork: 0.3 }
  if (use === 'gaming') return gaming
  if (use === 'work') return work
  return { cpuGaming: gaming.cpuGaming / 2, gpuGaming: gaming.gpuGaming / 2, cpuWork: work.cpuWork / 2, gpuWork: work.gpuWork / 2 }
}

const SLOT_WORDS: Record<Category, string> = {
  cpu: 'CPU', gpu: 'graphics card', motherboard: 'motherboard', ram: 'memory', storage: 'storage', cooler: 'CPU cooler', case: 'case', psu: 'power supply',
}
const euro = (cents: number) => `€${Math.round(cents / 100).toLocaleString('en-IE')}`
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
const GOLD = /80\+ (Gold|Platinum|Titanium)/
/** An air cooler at least this tall is a tower, not a low-profile or top-down one. */
const TOWER_HEIGHT = 140
const GOOD_TIER = /^(A[+-]?|B\+?)$/
const BRONZE = /80\+ (Bronze|Silver|Gold|Platinum|Titanium)/
const SIZES: Record<Exclude<BuilderInput['caseSize'], 'any'>, string[]> = {
  Small: ['Mini Tower', 'Small Form Factor', 'Desktop'], Mid: ['Mid Tower'], Full: ['Full Tower'],
}
/** The spec keys each slot's checks and floors read, to name a shop whose wording one came from. */
const USED: Record<Category, string[]> = {
  cpu: ['socket', 'tdp'], gpu: ['length', 'tdp', 'power'], motherboard: ['socket', 'formFactor', 'memoryType'],
  ram: ['type', 'speed', 'capacity', 'modules'], storage: ['type', 'capacity', 'nvme'], cooler: ['type', 'height', 'sockets', 'radiator'],
  case: ['boards', 'gpuLength', 'coolerHeight'], psu: ['wattage', 'efficiency', 'pcie8', 'pcie16'],
}

/**
 * Boards by CPU tier (owner, 05 Dec, T-181): top CPUs get an enthusiast chipset with Wi-Fi and 3+ M.2 slots; upper
 * CPUs no entry chipset and 2+ M.2 slots; the rest the cheapest board that fits.
 */
export type CpuTier = 'top' | 'upper' | 'other'
export function cpuTier(name: string): CpuTier {
  if (/\b(ryzen 9|core i9|ultra 9)\b|x3d\b/i.test(name)) return 'top'
  if (/\b(ryzen 7|core i7|ultra 7)\b/i.test(name)) return 'upper'
  return 'other'
}
const TOP_CHIPSETS = new Set(['X670', 'X670E', 'X870', 'X870E', 'X570', 'Z690', 'Z790', 'Z890'])
/** A board the money left buys: an enthusiast chipset, or B850 as the Excellent guides use. */
const UPGRADE_CHIPSETS = new Set([...TOP_CHIPSETS, 'B850', 'B650E'])
const ENTRY_CHIPSETS = /^(A\d{3}A?|H610|H810|B840)$/
function boardFits(tier: CpuTier, s: Row['product']['specs']): boolean {
  if (tier === 'other') return true
  const m2 = num(s.m2) ?? 0
  if (tier === 'top') return TOP_CHIPSETS.has(String(s.chipset)) && s.wifi === true && m2 >= 3
  return !!str(s.chipset) && !ENTRY_CHIPSETS.test(String(s.chipset)) && m2 >= 2
}

/**
 * Cooling (owner, 05 Dec, T-183): a cooler rated at 1.2x the CPU's peak power (Intel PL2, AMD PPT) and at least
 * 25 W above it. Coolers list no rating, so it is estimated from their size (my estimates, rough guides only).
 */
export function cpuPeakPower(p: { name: string; specs: Row['product']['specs'] }): number {
  const ppt = num(p.specs.ppt)
  if (ppt) return ppt
  const tdp = num(p.specs.tdp) ?? 65
  // AMD's standard PPT is 1.35x TDP; Intel's PL2 is 253 W on 125 W chips and about 2.3x on 65 W ones.
  return /intel|core|pentium|celeron/i.test(p.name) ? (tdp >= 125 ? 253 : Math.round(tdp * 2.3)) : Math.round(tdp * 1.35)
}
export const coolingNeeded = (peak: number) => Math.ceil(Math.max(peak * 1.2, peak + 25))
/** What a CPU's own cooler is taken to handle. */
export const INCLUDED_COOLER = 95
const RADIATOR: [number, number][] = [[420, 380], [360, 340], [280, 290], [240, 260], [140, 200], [120, 180]]
export function coolerCapacity(s: Row['product']['specs']): number | null {
  if (s.type === 'Liquid') {
    const r = num(s.radiator)
    return r === null ? null : RADIATOR.find(([size]) => r >= size)?.[1] ?? null
  }
  const h = num(s.height)
  if (s.type !== 'Air' || h === null) return null
  if (h < 70) return 65
  if (h < 120) return 120
  if (h < 150) return 160
  return (num(s.fans) ?? 1) >= 2 ? 240 : 200
}

type Item = { row: Row; each: number; shop: string | null; owned: boolean }
/**
 * Money left after the CPU and card buys comfort, not speed (owner, 05 Dec): level 1 a board without an entry chipset
 * and with 2+ M.2 slots, level 2 also an ATX board in a mid or full tower case. Level 0 is the cheapest that fits.
 */
type Level = 0 | 1 | 2
/** Steps the money left buys after the levels, in the owner's order (05 Dec, T-192). */
type Step = 'motherboard' | 'ram' | 'storage' | 'psu' | 'case'
const STEPS: readonly Step[] = ['motherboard', 'ram', 'storage', 'psu', 'case']
const STEP_WORDS: Record<Step, string> = {
  motherboard: 'a board with a better chipset, Wi-Fi and 3+ M.2 slots', ram: 'twice the memory', storage: 'twice the storage',
  psu: 'a supply of SPL tier A', case: 'a case with a USB-C port at the front',
}
/** extra: more drives in the storage slot (a hard drive beside a small SSD at €500 and under). */
type Fill = { parts: Partial<Record<Category, Item>>; extra: Item[]; cost: number; notes: string[]; level: Level; steps: Step[] }
/** gpu: null when the CPU's own graphics are used, as no card fits the budget. */
type Pair = { cpu: Item; gpu: Item | null; fill: Fill; total: number; score: number }

export function runBuilder(input: BuilderInput, rowsBy: Record<Category, Row[]>, bench: Bench, manifest: Manifest, now: number): BuilderOutput {
  const w = weights(input.use, input.resolution)
  const budget = input.budget
  const country = new Map(manifest.shops.map((s) => [s.id, s.country]))
  const shopName = new Map(manifest.shops.map((s) => [s.id, s.name]))
  const skip = new Set<Category>(input.skip)
  // Tiers from PCPartPicker's build guides (owner, 05 Dec, T-189, T-190, T-191; docs/builder-guides.md): from €1,000
  // the mid tier (no entry chipsets, Gold supplies, tower coolers, 2+ fan cards, PCIe 4.0 drives); DDR4 up to €1,000.
  const modern = budget >= 100_000
  const ddr5Only = budget > 100_000
  const high = budget >= 200_000
  // €700 and under (owner's own build, 05 Dec, T-192, T-193): one memory stick, any speed; a hard drive with a small SSD.
  const basic = budget <= 70_000

  /** The cheapest current in-stock price at the chosen countries. */
  const priced = (row: Row): { each: number; shop: string } | null => {
    if (!input.countries.length) return row.price !== null && row.best ? { each: row.price, shop: row.best.shop } : null
    let best: { each: number; shop: string } | null = null
    for (const o of row.product.offers) {
      if (o.inStock !== true || isStale(o, now) || !input.countries.includes(country.get(o.shop) ?? '')) continue
      const eur = priceOf(o, manifest)
      if (eur !== null && (!best || eur < best.each)) best = { each: eur, shop: o.shop }
    }
    return best
  }
  const pool = (c: Category): Item[] => {
    const ownedId = (input.owned as Partial<Record<Category, string>>)[c]
    if (ownedId) {
      const row = rowsBy[c].find((r) => r.id === ownedId)
      return row ? [{ row, each: 0, shop: null, owned: true }] : []
    }
    const keep = input.keep[c]
    return (keep ? rowsBy[c].filter((r) => r.id === keep) : rowsBy[c])
      .flatMap((row) => { const o = priced(row); return o ? [{ row, each: o.each, shop: o.shop, owned: false }] : [] })
      .sort((a, b) => a.each - b.each)
  }
  const pools = Object.fromEntries((Object.keys(SLOT_WORDS) as Category[]).map((c) => [c, skip.has(c) ? [] : pool(c)])) as Record<Category, Item[]>
  for (const c of ['cpu', 'gpu', 'motherboard', 'ram', 'storage', 'case', 'psu'] as const) {
    if (!skip.has(c) && !pools[c].length) return fail(`No ${SLOT_WORDS[c]} in stock at the chosen shops${input.keep[c] ? ' (the part you kept has no price there)' : ''}`)
  }

  // Chip scores: a CPU or card needs every score its use weighs, unless the reader owns or kept it.
  const chip = (i: Item) => benchFor(bench, i.row.product)
  const pinned = (c: 'cpu' | 'gpu', i: Item) => i.owned || input.keep[c] === i.row.id
  const scored = (c: 'cpu' | 'gpu', i: Item) => {
    const s = chip(i)
    const [g, k] = c === 'cpu' ? [w.cpuGaming, w.cpuWork] : [w.gpuGaming, w.gpuWork]
    return pinned(c, i) || (!!s && (!g || s.gaming !== null) && (!k || s.work !== null))
  }
  const brandOk = (c: 'cpu' | 'gpu', i: Item) => {
    if (c === 'cpu') return input.cpuBrand === 'any' || pinned(c, i) || new RegExp(`\\b${input.cpuBrand}\\b`, 'i').test(`${i.row.product.brand} ${i.row.product.name}`)
    const maker = /geforce|rtx|gtx/i.test(String(i.row.product.specs.chipset)) ? 'NVIDIA' : /radeon|\brx\b/i.test(String(i.row.product.specs.chipset)) ? 'AMD' : /arc/i.test(String(i.row.product.specs.chipset)) ? 'Intel' : null
    return input.gpuBrand === 'any' || pinned(c, i) || maker === input.gpuBrand
  }
  const cpus0 = pools.cpu.filter((i) => scored('cpu', i) && brandOk('cpu', i) && str(i.row.product.specs.socket) && num(i.row.product.specs.tdp) !== null)
  // From the mid tier no blower, single-fan or small cards (known by their cooling, or "mini", "ITX", "low profile" or
  // "SFF" in the name): they run louder or hotter. A card whose cooling is not on record is kept.
  const smallCard = (i: Item) => /^1 Fan$/i.test(String(i.row.product.specs.cooling)) || /\b(mini|itx|low[ -]profile|lp|blower|single[ -]fan)\b/i.test(i.row.product.name)
  const gpus0 = pools.gpu.filter((i) => scored('gpu', i) && brandOk('gpu', i) && gpuFact(bench, i.row.product, 'length') !== null && gpuFact(bench, i.row.product, 'tdp') !== null
    && (!modern || pinned('gpu', i) || !smallCard(i)))
  if (!cpus0.length) return fail(`No CPU with a score in stock at the chosen shops${input.cpuBrand !== 'any' ? ` from ${input.cpuBrand}` : ''}`)
  if (!gpus0.length) return fail(`No graphics card with a score in stock at the chosen shops${input.gpuBrand !== 'any' ? ` from ${input.gpuBrand}` : ''}`)

  const top = (xs: Item[], f: (s: ChipScore) => number | null) => Math.max(0, ...xs.map((i) => { const s = chip(i); return s ? f(s) ?? 0 : 0 }))
  const max = { cg: top(cpus0, (s) => s.gaming), cw: top(cpus0, (s) => s.work), gg: top(gpus0, (s) => s.gaming), gw: top(gpus0, (s) => s.work) }
  const part = (s: ChipScore | null, g: number, wk: number, mg: number, mw: number) =>
    (s?.gaming && mg ? (g * 100 * s.gaming) / mg : 0) + (s?.work && mw ? (wk * 100 * s.work) / mw : 0)
  const cpuPart = (i: Item) => part(chip(i), w.cpuGaming, w.cpuWork, max.cg, max.cw)
  const gpuPart = (i: Item) => part(chip(i), w.gpuGaming, w.gpuWork, max.gg, max.gw)
  /** Drops parts another part beats on both price and score. */
  const frontier = (xs: Item[], score: (i: Item) => number) => {
    let best = -1
    return [...xs].sort((a, b) => a.each - b.each || score(b) - score(a)).filter((i) => (score(i) > best ? ((best = score(i)), true) : false))
  }
  const cpus = frontier(cpus0, cpuPart)
  const gpus = frontier(gpus0, gpuPart)

  // Floors (owner, 05 Dec; spec "Filling the rest").
  // 32 GB from €2,000.
  const ramGb = input.memoryGb ?? (high ? 32 : 16)
  const ramFor = new Map<string, Item | null>()
  const kitOk = (i: Item, type: string, socket: string, gb: number) => {
    const s = i.row.product.specs
    const floor = basic ? 0 : type === 'DDR4' ? 3200 : socket === 'AM5' ? 6000 : 5600
    return s.type === type && num(s.capacity) === gb && (basic ? /^[12] x /.test(String(s.modules)) : /^2 x /.test(String(s.modules))) && (num(s.speed) ?? 0) >= floor
  }
  const ram = (type: string, socket: string) => {
    const key = `${type}|${socket}`
    if (!ramFor.has(key)) {
      ramFor.set(key, pools.ram.find((i) => kitOk(i, type, socket, ramGb)) ?? null)
    }
    return ramFor.get(key)!
  }
  const storageTb = input.storageTb ?? (budget < 250_000 ? 1 : 2)
  const driveOk = (i: Item, tb: number) => {
    const s = i.row.product.specs
    return s.type === 'SSD' && (num(s.capacity) ?? 0) >= tb * 1000 * 0.95 && (basic || s.nvme === true)
      && (!modern || /PCIe [45]\.0/.test(String(s.interface)))
  }
  const ssd = pools.storage.find((i) => driveOk(i, storageTb)) ?? null
  // At €500 and under, a 1 TB hard drive beside a 240 GB+ SSD for the system, when that costs less.
  const pair = (() => {
    if (!basic || input.storageTb) return null
    const small = pools.storage.find((i) => i.row.product.specs.type === 'SSD' && (num(i.row.product.specs.capacity) ?? 0) >= 240)
    const disk = pools.storage.find((i) => i.row.product.specs.type === 'HDD' && (num(i.row.product.specs.capacity) ?? 0) >= 1000)
    return small && disk ? [small, disk] : null
  })()
  const drives: Item[] | null = pair && (!ssd || pair[0]!.each + pair[1]!.each < ssd.each) ? pair : ssd ? [ssd] : null
  // Only ATX supplies: they fit every tower case, while TFX and SFX need a case made for them (T-174 ruling).
  // Supplies (T-189): only well-reviewed ones (SPL tier B or better; no tier, left out), Bronze under €1,000 and Gold
  // from it, and at least 550 W, 650 W from €1,000 and 850 W from €2,000, as the guides size them.
  const psuOk = (i: Item) => i.row.product.specs.formFactor === 'ATX' && GOOD_TIER.test(String(i.row.product.specs.splTier))
    && (modern ? GOLD : BRONZE).test(String(i.row.product.specs.efficiency))
    // From €2,000 fully modular with three PCIe 8-pin plugs, as the Excellent guides.
    && (!high || (i.row.product.specs.modular === 'Full' && (num(i.row.product.specs.pcie8) ?? 0) >= 3))
  const psuFloor = high ? 850 : modern ? 650 : 550
  const sizeOk = (i: Item, level: Level) => input.caseSize === 'any' ? level < 2 || ['Mid Tower', 'Full Tower'].includes(String(i.row.product.specs.size))
    : SIZES[input.caseSize].includes(String(i.row.product.specs.size))

  const coolersFor = (cpu: Item): (Item | null)[] => {
    const s = cpu.row.product.specs
    const socket = str(s.socket)!
    const need = coolingNeeded(cpuPeakPower(cpu.row.product))
    if (skip.has('cooler')) return [null]
    // Under €1,000 the CPU's own cooler does when it is big enough; from €1,000 a tower cooler (or liquid) always.
    if (!modern && input.cooling !== 'Liquid' && s.cooler === true && INCLUDED_COOLER >= need) return [null]
    return pools.cooler.filter((i) => {
      const c = i.row.product.specs
      if (!str(c.sockets)?.split(' / ').includes(socket)) return false
      if (c.type === 'Liquid' ? input.cooling === 'Air' : c.type !== 'Air' || input.cooling === 'Liquid' || num(c.height) === null) return false
      if (modern && c.type === 'Air' && (num(c.height) ?? 0) < TOWER_HEIGHT) return false
      return (coolerCapacity(c) ?? 0) >= need
    }).slice(0, 20)
  }
  /** The cheapest case and cooler that fit each other, the board and the card. */
  const caseAndCooler = (cpu: Item, boardSize: string, gpuLength: number, level: Level): { box: Item | null; cooler: Item | null; note: string | null } | null => {
    const coolers = coolersFor(cpu)
    if (!coolers.length) return null
    if (skip.has('case')) return { box: null, cooler: coolers[0]!, note: null }
    const cases = pools.case.filter((i) => {
      const c = i.row.product.specs
      return sizeOk(i, level) && !!str(c.boards)?.split(' / ').includes(boardSize) && (num(c.gpuLength) ?? 0) >= gpuLength
    }).slice(0, 20)
    let best: { box: Item; cooler: Item | null; note: string | null; cost: number } | null = null
    for (const box of cases) {
      for (const cooler of coolers) {
        let note: string | null = null
        if (cooler && cooler.row.product.specs.type === 'Air') {
          const h = num(cooler.row.product.specs.height)!
          const limit = num(box.row.product.specs.coolerHeight)
          if (limit === null) {
            if (h > UNLISTED_COOLER_HEIGHT) continue
            note = UNLISTED_HEIGHT_NOTE
          } else if (h > limit) continue
        }
        const cost = box.each + (cooler?.each ?? 0)
        if (!best || cost < best.cost) best = { box, cooler, note, cost }
      }
    }
    return best
  }

  const fills = new Map<string, Fill | null>()
  const fill = (cpu: Item, gpu: Item | null, level: Level = 0): Fill | null => {
    const gpuLength = gpu ? gpuFact(bench, gpu.row.product, 'length')! : 0
    const need = psuNeeded(num(cpu.row.product.specs.tdp)!, gpu ? gpuFact(bench, gpu.row.product, 'tdp')! : 0)
    const key = `${cpu.row.id}|${gpu?.row.id}|${level}`
    if (fills.has(key)) return fills.get(key)!
    const socket = str(cpu.row.product.specs.socket)!
    // The cheapest board of each memory type and size is enough: the rest only depends on those.
    const boards = new Map<string, Item>()
    for (const b of pools.motherboard) {
      const s = b.row.product.specs
      if (s.socket !== socket || !str(s.memoryType) || !str(s.formFactor)) continue
      if (!b.owned && ((ddr5Only && s.memoryType !== 'DDR5') || (modern && (!str(s.chipset) || ENTRY_CHIPSETS.test(String(s.chipset)))))) continue
      if (!b.owned && (!boardFits(cpuTier(cpu.row.product.name), s) || (level >= 1 && !boardFits('upper', s)) || (level >= 2 && s.formFactor !== 'ATX'))) continue
      const k = `${s.memoryType}|${s.formFactor}`
      if (!boards.has(k)) boards.set(k, b)
    }
    const psu = skip.has('psu') ? null : pools.psu.find((i) => psuOk(i) && (num(i.row.product.specs.wattage) ?? 0) >= Math.max(need, psuFloor)
      && checkBuild({ gpu: gpu ? [gpu.row.product] : [], psu: [i.row.product] }, bench).every((c) => c.status !== 'fail'))
    if (!skip.has('psu') && !psu) return remember(null)
    if (!skip.has('storage') && !drives) return remember(null)
    let best: Fill | null = null
    for (const board of boards.values()) {
      const s = board.row.product.specs
      const kit = skip.has('ram') ? null : ram(String(s.memoryType), socket)
      if (!skip.has('ram') && !kit) continue
      const cc = caseAndCooler(cpu, String(s.formFactor), gpuLength, level)
      if (!cc) continue
      const parts: Fill['parts'] = { motherboard: board }
      if (kit) parts.ram = kit
      const extra = drives && !skip.has('storage') ? drives.slice(1) : []
      if (drives && !skip.has('storage')) parts.storage = drives[0]!
      if (cc.cooler) parts.cooler = cc.cooler
      if (cc.box) parts.case = cc.box
      if (psu) parts.psu = psu
      const cost = [...Object.values(parts), ...extra].reduce((sum, i) => sum + i!.each, 0)
      if (!best || cost < best.cost) best = { parts, extra, cost, notes: cc.note ? [cc.note] : [], level, steps: [] }
    }
    return remember(best)
    function remember(f: Fill | null) {
      fills.set(key, f)
      return f
    }
  }

  // A card at RX 9070 GRE or RTX 5070 level or faster is not paired with a CPU of fewer than 6 cores (owner, 06 Dec,
  // T-218). The line is read from the scores, so it moves with them; a CPU the reader owns or kept, or one with no core
  // count on record, is not held back.
  const strong = Math.min(...STRONG_CARDS.map((k) => bench.gpu.find((g) => g.key === k)?.gaming ?? Infinity))
  const tooFewCores = (cpu: Item, gpu: Item) =>
    !pinned('cpu', cpu) && (chip(gpu)?.gaming ?? 0) >= strong && (num(cpu.row.product.specs.cores) ?? Infinity) < 6
  const pairs: Pair[] = []
  let cheapest: number | null = null
  for (const cpu of cpus) {
    for (const gpu of gpus) {
      if (tooFewCores(cpu, gpu)) continue
      const f = fill(cpu, gpu)
      if (!f) continue
      const total = cpu.each + gpu.each + f.cost
      if (cheapest === null || total < cheapest) cheapest = total
      if (total <= budget) pairs.push({ cpu, gpu, fill: f, total, score: cpuPart(cpu) + gpuPart(gpu) })
    }
  }
  // No card fits: a CPU with its own graphics, ranked by the CPU alone (owner, 05 Dec), unless a card was asked for.
  if (!pairs.length && !input.owned.gpu && !input.keep.gpu && input.gpuBrand === 'any') {
    // Specs say "None" for a CPU without graphics (derive/specs.ts).
    for (const cpu of frontier(cpus0.filter((i) => (str(i.row.product.specs.igpu) ?? 'None') !== 'None'), cpuPart)) {
      const f = fill(cpu, null)
      if (!f) continue
      const total = cpu.each + f.cost
      if (cheapest === null || total < cheapest) cheapest = total
      if (total <= budget) pairs.push({ cpu, gpu: null, fill: f, total, score: cpuPart(cpu) })
    }
  }
  if (!pairs.length) {
    return fail(cheapest === null ? 'No compatible build could be put together from the parts in stock'
      : `No compatible build fits ${euro(budget)}; the cheapest found costs ${euro(cheapest)}`)
  }
  pairs.sort((a, b) => b.score - a.score || a.total - b.total)
  const [best, ...rest] = pairs.slice(0, 3).map((p) => result(better(p)))
  return { best: best!, alternatives: rest.slice(0, 2), problem: null }

  /** The same CPU and card with the best board and case the money left buys. */
  function better(p: Pair): Pair {
    for (const level of [2, 1] as const) {
      const f = fill(p.cpu, p.gpu, level)
      if (f && p.total - p.fill.cost + f.cost <= budget) return steps({ ...p, fill: f, total: p.total - p.fill.cost + f.cost })
    }
    return steps(p)
  }

  /** Then, while money is left, one step each: board, memory, storage, supply, case (owner, 05 Dec, T-192). */
  function steps(p: Pair): Pair {
    const parts = { ...p.fill.parts }
    const done: Step[] = []
    let total = p.total
    const gpuLength = p.gpu ? gpuFact(bench, p.gpu.row.product, 'length')! : 0
    const need = psuNeeded(num(p.cpu.row.product.specs.tdp)!, p.gpu ? gpuFact(bench, p.gpu.row.product, 'tdp')! : 0)
    const socket = str(p.cpu.row.product.specs.socket)!
    const pick = (step: Step, ok: (i: Item) => boolean) => {
      const now = parts[step]
      if (!now || now.owned || p.fill.extra.length && step === 'storage') return
      const next = pools[step].find((i) => i.row.id !== now.row.id && ok(i))
      if (next && total - now.each + next.each <= budget) {
        total += next.each - now.each
        parts[step] = next
        done.push(step)
      }
    }
    for (const step of STEPS) {
      const board = parts.motherboard?.row.product.specs
      const box = parts.case?.row.product.specs
      if (step === 'motherboard' && board) {
        if (UPGRADE_CHIPSETS.has(String(board.chipset)) && board.wifi === true && (num(board.m2) ?? 0) >= 3) continue
        pick(step, (i) => {
          const s = i.row.product.specs
          return s.socket === socket && s.memoryType === board.memoryType && UPGRADE_CHIPSETS.has(String(s.chipset)) && s.wifi === true && (num(s.m2) ?? 0) >= 3
            && (!box || !!str(box.boards)?.split(' / ').includes(String(s.formFactor)))
        })
      } else if (step === 'ram' && parts.ram && !input.memoryGb) {
        const s = parts.ram.row.product.specs
        pick(step, (i) => kitOk(i, String(s.type), socket, (num(s.capacity) ?? 0) * 2) && /^2 x /.test(String(i.row.product.specs.modules)))
      } else if (step === 'storage' && parts.storage && !input.storageTb) {
        const tb = (num(parts.storage.row.product.specs.capacity) ?? 0) / 1000
        pick(step, (i) => driveOk(i, Math.round(tb) * 2))
      } else if (step === 'psu' && parts.psu && !/^A/.test(String(parts.psu.row.product.specs.splTier))) {
        pick(step, (i) => psuOk(i) && /^A[+-]?$/.test(String(i.row.product.specs.splTier)) && (num(i.row.product.specs.wattage) ?? 0) >= Math.max(need, psuFloor)
          && checkBuild({ gpu: p.gpu ? [p.gpu.row.product] : [], psu: [i.row.product] }, bench).every((c) => c.status !== 'fail'))
      } else if (step === 'case' && box && box.frontUsbC !== true) {
        const size = String(board?.formFactor)
        const h = parts.cooler?.row.product.specs.type === 'Air' ? num(parts.cooler.row.product.specs.height) : null
        pick(step, (i) => {
          const c = i.row.product.specs
          const limit = num(c.coolerHeight)
          return c.frontUsbC === true && sizeOk(i, p.fill.level) && !!str(c.boards)?.split(' / ').includes(size) && (num(c.gpuLength) ?? 0) >= gpuLength
            && (h === null || (limit !== null && h <= limit))
        })
      }
    }
    if (!done.length) return p
    const cost = [...Object.values(parts), ...p.fill.extra].reduce((sum, i) => sum + i!.each, 0)
    return { ...p, total, fill: { ...p.fill, parts, cost, steps: done } }
  }

  function fail(problem: string): BuilderOutput {
    return { best: null, alternatives: [], problem }
  }

  function result(p: Pair): BuildResult {
    const items: [Category, Item][] = [['cpu', p.cpu], ...(p.gpu ? [['gpu', p.gpu] as [Category, Item]] : []), ...(Object.entries(p.fill.parts) as [Category, Item][]),
      ...p.fill.extra.map((i): [Category, Item] => ['storage', i])]
    const parts: Parts = Object.fromEntries(items.map(([c, i]) => [c, [i.row.product]]))
    const notes = [...p.fill.notes]
    const useScore = (s: ChipScore | null) => (input.use === 'work' ? s?.work : s?.gaming) ?? null
    if (!p.gpu) notes.push(`No graphics card fits ${euro(budget)}, so the CPU's own graphics (${p.cpu.row.product.specs.igpu}) are used: fine for older and lighter games, not for new ones at high settings.`)
    for (const [c, i] of [['cpu', p.cpu], ['gpu', p.gpu]] as const) {
      if (i && !chip(i)) notes.push(`Your ${SLOT_WORDS[c]} has no score on record, so the build is ranked by the ${c === 'gpu' ? 'CPU' : 'graphics card'} alone.`)
    }
    if (!p.fill.parts.cooler && !skip.has('cooler')) notes.push('CPU cooler: the CPU comes with one.')
    const left = budget - p.total
    if (p.fill.level) notes.push(`The money left after the CPU and graphics bought ${p.fill.level === 2 ? 'an ATX board in a mid or full tower case' : 'a better board'} rather than the cheapest that fits.`)
    if (p.fill.steps.length) notes.push(`Then it bought ${p.fill.steps.map((st) => STEP_WORDS[st]).join(', ')}.`)
    if (left >= 100) notes.push(`${euro(left)} left; nothing improves the score for that.`)
    const reason = (c: Category, i: Item): string => {
      if (i.owned) return 'You have this: counted at €0.'
      const s = i.row.product.specs
      const box = p.fill.parts.case?.row.product.specs
      let text: string
      switch (c) {
        case 'cpu': {
          const sc = chip(i)
          text = `Gaming ${sc?.gaming ?? 'no score'}, work ${sc?.work ?? 'no score'}.`
          const mine = useScore(sc)
          const faster = mine === null ? undefined : cpus0.filter((x) => (useScore(chip(x)) ?? 0) > mine && x.each > i.each).sort((a, b) => a.each - b.each)[0]
          if (faster && mine && p.gpu) {
            const pct = Math.round(((useScore(chip(faster))! / mine) - 1) * 100)
            text += ` The ${faster.row.product.name} is ${pct}% faster${input.use === 'work' ? '' : ' in games'} but costs ${euro(faster.each - i.each)} more; that money buys more as graphics card.`
          }
          break
        }
        case 'gpu': {
          const sc = chip(i)
          const mine = useScore(sc)
          text = `${input.use === 'work' ? 'Work' : 'Gaming'} ${mine ?? 'no score'}. Fastest card that fits the budget.`
          const next = mine === null ? undefined : gpus0.filter((x) => (useScore(chip(x)) ?? 0) > mine).sort((a, b) => a.each - b.each)[0]
          const over = next ? p.total - i.each + next.each - budget : 0
          if (next && mine && over > 0) text += ` Next up, ${next.row.product.name} (+${Math.round(((useScore(chip(next))! / mine) - 1) * 100)}%), would put you ${euro(over)} over.`
          break
        }
        case 'motherboard': {
          const tier = cpuTier(p.cpu.row.product.name)
          const extra = tier === 'top' ? `, a ${s.chipset} chipset, Wi-Fi and ${s.m2} M.2 slots, as a top CPU needs,` : tier === 'upper' || p.fill.level ? `, a ${s.chipset} chipset and ${s.m2} M.2 slots` : ''
          text = `Cheapest ${s.socket} board with ${s.memoryType}${extra}${box ? ` that fits a ${String(box.size ?? 'the').toLowerCase()} case` : ''}.`
          break
        }
        case 'ram':
          text = `${s.capacity} GB in two sticks, ${s.type} at ${s.speed} MT/s.`
          break
        case 'storage':
          text = s.type === 'HDD' ? `${Math.round(num(s.capacity)! / 100) / 10} TB hard drive for files and games: costs less than a 1 TB SSD with the small SSD beside it.`
            : p.fill.extra.length ? `${num(s.capacity)} GB SSD for Windows and programs.`
            : `${Math.round(num(s.capacity)! / 100) / 10} TB ${s.nvme === true ? 'NVMe' : 'SATA SSD'}.`
          break
        case 'cooler':
          text = `Fits ${p.cpu.row.product.specs.socket} and the case; rated about ${coolerCapacity(s)} W for a ${cpuPeakPower(p.cpu.row.product)} W CPU, with the 1.2x headroom.`
          break
        case 'case':
          const size = String(p.fill.parts.motherboard?.row.product.specs.formFactor)
          text = `Takes ${/^[AEIOU]/.test(size) ? 'an' : 'a'} ${size} board${p.gpu ? ` and a ${gpuFact(bench, p.gpu.row.product, 'length')} mm card` : ''}.`
          break
        case 'psu': {
          const draw = num(p.cpu.row.product.specs.tdp)! + (p.gpu ? gpuFact(bench, p.gpu.row.product, 'tdp')! : 0) + 100
          text = `Estimated draw ${draw} W; ${s.wattage} W leaves headroom${p.gpu ? " and has the card's plugs" : ''}.`
          break
        }
      }
      const from = USED[c].map((k) => i.row.product.specFrom?.[k]).find((x): x is string => !!x)
      if (from) text += ` Read from ${shopName.get(from) ?? from}'s listing: check before buying.`
      return text
    }
    return {
      picks: items.map(([category, i]) => ({ category, row: i.row, quantity: 1, each: i.each, shop: i.shop, owned: i.owned, reason: reason(category, i) })),
      total: p.total, left, score: Math.round(p.score * 10) / 10, checks: checkBuild(parts, bench), notes,
    }
  }
}
