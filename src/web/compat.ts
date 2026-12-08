// Whether a build's parts fit together (T-173). One set of rules for the builder and for build pages: a check runs
// only when both of its slots hold a part, and a fact missing on either side makes it "unknown", never a pass.
import { gpuKey, type Bench } from '../bench/bench.ts'
import type { IndexProduct } from '../publish/bundle.ts'
import type { Category } from '../shared/types.ts'

/** The parts in a build by slot; memory and storage may hold several, and a hand-made build may hold more. */
export type Parts = Partial<Record<Category, IndexProduct[]>>
export type CheckId = 'socket' | 'memoryType' | 'boardSize' | 'gpuLength' | 'coolerHeight' | 'coolerSocket' | 'psuWattage' | 'psuPlugs'
/** shops: the shops whose listing wording a fact in this check came from (not OpenDB), so the reader can check it. */
export type Check = { id: CheckId; label: string; status: 'pass' | 'fail' | 'unknown'; why: string; shops: string[] }

export const PSU_SIZES: readonly number[] = [450, 550, 650, 750, 850, 1000, 1200, 1300, 1600]
/** Air coolers up to this height are taken by a case that does not list its limit. */
export const UNLISTED_COOLER_HEIGHT = 155
export const UNLISTED_HEIGHT_NOTE = 'Cooler height not listed for this case: check before buying'

/** The smallest common PSU size that covers (CPU + GPU power + 100 W) with 30% headroom. */
export function psuNeeded(cpuTdp: number, gpuTdp: number): number {
  const need = (cpuTdp + gpuTdp + 100) * 1.3
  return PSU_SIZES.find((s) => s >= need) ?? PSU_SIZES[PSU_SIZES.length - 1]!
}

/**
 * The build's estimated draw in watts (T-240): the CPU's and every card's power plus 100 W for the rest, as the power
 * supply check counts it; null without a CPU, or when a power figure is not on record.
 */
export function estimatedWattage(parts: Parts, bench: Bench | null): number | null {
  const cpu = parts.cpu?.[0]
  const cpuTdp = cpu ? num(cpu.specs.tdp) : null
  if (cpuTdp === null) return null
  const gpus = (parts.gpu ?? []).map((g) => gpuFact(bench, g, 'tdp'))
  return gpus.includes(null) ? null : cpuTdp + gpus.reduce<number>((s, t) => s + (t ?? 0), 0) + 100
}

/** The one-line summary over the checks (T-240). */
export function compatSummary(checks: Check[]): string {
  if (!checks.length) return 'Add a CPU and a motherboard to check they fit'
  const fail = checks.filter((c) => c.status === 'fail').length
  const unknown = checks.filter((c) => c.status === 'unknown').length
  if (fail) return `${fail} ${fail === 1 ? 'problem' : 'problems'} found`
  if (unknown) return `No problems found; ${unknown} ${unknown === 1 ? 'thing' : 'things'} to check yourself`
  return 'No problems found'
}

const LABELS: Record<CheckId, string> = {
  socket: 'CPU fits the motherboard', memoryType: 'Memory type', boardSize: 'Motherboard fits the case',
  gpuLength: 'Graphics card fits the case', coolerSocket: 'Cooler fits the CPU', coolerHeight: 'Cooler fits the case',
  psuWattage: 'Power supply is big enough', psuPlugs: "Power supply has the card's plugs",
}
const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const fromShops = (...facts: [IndexProduct, string][]) => [...new Set(facts.flatMap(([p, k]) => p.specFrom?.[k] ?? []))]

/**
 * A card's length or TDP from its own specs. A missing TDP comes from TechPowerUp's facts for its chip (partner cards
 * draw about the same); a missing length does not, as partner cards are often much longer than the reference card.
 */
export function gpuFact(bench: Bench | null, g: IndexProduct, key: 'length' | 'tdp'): number | null {
  const own = num(g.specs[key])
  if (own !== null || key === 'length' || !bench || typeof g.specs.chipset !== 'string') return own
  const k = gpuKey(g.specs.chipset, num(g.specs.vram))
  return (bench.gpuFacts[k] ?? bench.gpuFacts[k.split('|')[0]!])?.[key] ?? null
}

/** The PCIe plugs a card needs: 8-pin (6-pin counts, a 6+2 plug serves it) and 12V (12VHPWR or 12V-2x6). */
function plugsOf(power: string): { eight: number; twelve: number } {
  let eight = 0, twelve = 0
  for (const [, n, kind] of power.matchAll(/(\d+)\s*x\s*(6-pin|8-pin|12VHPWR|12V-2x6)/gi)) {
    if (/12v/i.test(kind!)) twelve += Number(n)
    else eight += Number(n)
  }
  return { eight, twelve }
}

export function checkBuild(parts: Parts, bench: Bench | null): Check[] {
  const out: Check[] = []
  const add = (id: CheckId, status: Check['status'], why: string, shops: string[] = []) => out.push({ id, label: LABELS[id], status, why, shops })
  const [cpu] = parts.cpu ?? []
  const [board] = parts.motherboard ?? []
  const [box] = parts.case ?? []
  const [cooler] = parts.cooler ?? []
  const [psu] = parts.psu ?? []
  const rams = parts.ram ?? []
  const gpus = parts.gpu ?? []

  if (cpu && board) {
    const [a, b] = [str(cpu.specs.socket), str(board.specs.socket)]
    const shops = fromShops([cpu, 'socket'], [board, 'socket'])
    if (!a || !b) add('socket', 'unknown', `The ${a ? "board's" : "CPU's"} socket is not on record`, shops)
    else if (a === b) add('socket', 'pass', `${a} CPU on an ${b} board`, shops)
    else add('socket', 'fail', `${cpu.name} needs ${a}; this board is ${b}`, shops)
  }

  if (rams.length && (board || rams.length > 1)) {
    const want = board ? str(board.specs.memoryType) : null
    const types = rams.map((r) => str(r.specs.type))
    const shops = fromShops(...(board ? [[board, 'memoryType'] as [IndexProduct, string]] : []), ...rams.map((r): [IndexProduct, string] => [r, 'type']))
    const known = [...new Set(types.filter((t): t is string => !!t))]
    if (known.length > 1) add('memoryType', 'fail', `The memory kits mix ${known.join(' and ')}`, shops)
    else if ((board && !want) || types.includes(null)) add('memoryType', 'unknown', `The ${board && !want ? "board's" : "memory's"} type is not on record`, shops)
    else if (want && known[0] !== want) add('memoryType', 'fail', `This board takes ${want}; the memory is ${known[0]}`, shops)
    else add('memoryType', 'pass', want ? `${want} memory on a ${want} board` : `All kits are ${known[0]}`, shops)
  }

  if (board && box) {
    const size = str(board.specs.formFactor)
    const takes = str(box.specs.boards)?.split(' / ') ?? null
    const shops = fromShops([board, 'formFactor'], [box, 'boards'])
    if (!size || !takes) add('boardSize', 'unknown', `The ${size ? "case's board sizes are" : "board's size is"} not on record`, shops)
    else if (takes.includes(size)) add('boardSize', 'pass', `The case takes ${size} boards`, shops)
    else add('boardSize', 'fail', `This case takes ${takes.join(', ')}; the board is ${size}`, shops)
  }

  if (box) {
    for (const g of gpus) {
      const length = gpuFact(bench, g, 'length')
      const max = num(box.specs.gpuLength)
      const shops = fromShops([g, 'length'], [box, 'gpuLength'])
      if (length === null || max === null) add('gpuLength', 'unknown', `The ${length === null ? "card's length" : "case's longest card"} is not on record`, shops)
      else if (length <= max) add('gpuLength', 'pass', `${length} mm card; the case takes up to ${max} mm`, shops)
      else add('gpuLength', 'fail', `The card is ${length} mm; this case takes up to ${max} mm`, shops)
    }
  }

  if (cpu && cooler) {
    const socket = str(cpu.specs.socket)
    const fits = str(cooler.specs.sockets)?.split(' / ') ?? null
    const shops = fromShops([cpu, 'socket'], [cooler, 'sockets'])
    if (!socket || !fits) add('coolerSocket', 'unknown', `The ${socket ? "cooler's sockets are" : "CPU's socket is"} not on record`, shops)
    else if (fits.includes(socket)) add('coolerSocket', 'pass', `The cooler fits ${socket}`, shops)
    else add('coolerSocket', 'fail', `This cooler fits ${fits.join(', ')}; the CPU is ${socket}`, shops)
  }

  if (cooler && box && cooler.specs.type !== 'Liquid') {
    const height = num(cooler.specs.height)
    const max = num(box.specs.coolerHeight)
    const shops = fromShops([cooler, 'height'], [box, 'coolerHeight'])
    if (cooler.specs.type !== 'Air' || height === null) add('coolerHeight', 'unknown', "The cooler's height is not on record", shops)
    else if (max === null) {
      if (height <= UNLISTED_COOLER_HEIGHT) add('coolerHeight', 'unknown', `${UNLISTED_HEIGHT_NOTE} (cooler ${height} mm)`, shops)
      else add('coolerHeight', 'fail', `${UNLISTED_HEIGHT_NOTE}; at ${height} mm the cooler is taller than most cases take (${UNLISTED_COOLER_HEIGHT} mm)`, shops)
    } else if (height <= max) add('coolerHeight', 'pass', `${height} mm cooler; the case takes up to ${max} mm`, shops)
    else add('coolerHeight', 'fail', `The cooler is ${height} mm; this case takes up to ${max} mm`, shops)
  }

  if (cpu && psu) {
    const cpuTdp = num(cpu.specs.tdp)
    const gpuTdps = gpus.map((g) => gpuFact(bench, g, 'tdp'))
    const watts = num(psu.specs.wattage)
    const shops = fromShops([cpu, 'tdp'], [psu, 'wattage'], ...gpus.map((g): [IndexProduct, string] => [g, 'tdp']))
    if (cpuTdp === null || watts === null || gpuTdps.includes(null)) add('psuWattage', 'unknown', `The ${watts === null ? "supply's wattage" : cpuTdp === null ? "CPU's power" : "card's power"} is not on record`, shops)
    else {
      const gpuTdp = gpuTdps.reduce<number>((s, t) => s + (t ?? 0), 0)
      const need = psuNeeded(cpuTdp, gpuTdp)
      const draw = cpuTdp + gpuTdp + 100
      if (watts >= need) add('psuWattage', 'pass', `Estimated draw ${draw} W; ${watts} W leaves headroom`, shops)
      else add('psuWattage', 'fail', `Estimated draw ${draw} W needs ${need} W or more; this supply is ${watts} W`, shops)
    }
  }

  if (psu) {
    for (const g of gpus) {
      const power = str(g.specs.power)
      const eight = num(psu.specs.pcie8), twelve = num(psu.specs.pcie16)
      const shops = fromShops([g, 'power'], [psu, 'pcie8'], [psu, 'pcie16'])
      if (!power) { add('psuPlugs', 'unknown', "The card's power plugs are not on record", shops); continue }
      // Many catalogue supplies list no plugs at all (both 0): that is missing data, not a supply without plugs.
      if (eight === null || twelve === null || (eight === 0 && twelve === 0)) { add('psuPlugs', 'unknown', "The supply's plugs are not on record", shops); continue }
      const need = plugsOf(power)
      const ok = need.twelve ? twelve >= need.twelve || eight >= 2 * need.twelve : eight >= need.eight
      if (ok) add('psuPlugs', 'pass', `The card needs ${power}; the supply has it${need.twelve && twelve < need.twelve ? ' (with the 2 x 8-pin adapter)' : ''}`, shops)
      else add('psuPlugs', 'fail', `The card needs ${power}; the supply has ${eight} x 8-pin${twelve ? ` and ${twelve} x 12V` : ''}`, shops)
    }
  }
  return out
}
