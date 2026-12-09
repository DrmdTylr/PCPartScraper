// Whether a build's parts fit together (T-173). One set of rules for the builder and for build pages: a check runs
// only when both of its slots hold a part, and a fact missing on either side makes it "unknown", never a pass.
import { gpuKey, type Bench } from '../bench/bench.ts'
import type { IndexProduct } from '../publish/bundle.ts'
import type { Category } from '../shared/types.ts'

/** The parts in a build by slot; memory and storage may hold several, and a hand-made build may hold more. */
export type Parts = Partial<Record<Category, IndexProduct[]>>
export type CheckId = 'socket' | 'memoryType' | 'boardSize' | 'gpuLength' | 'coolerHeight' | 'coolerSocket' | 'psuWattage' | 'psuPlugs'
  | 'cpuCooler' | 'memorySlots' | 'driveSlots' | 'gpuSlots' | 'coolerHeaders' | 'ramHeight' | 'cpuPower' | 'sataPower' | 'psuFit' | 'radiator'
  | 'driveBays'
/** shops: the shops whose listing wording a fact in this check came from (not OpenDB), so the reader can check it. */
export type Check = { id: CheckId; label: string; status: 'pass' | 'fail' | 'unknown'; why: string; shops: string[] }

export const PSU_SIZES: readonly number[] = [450, 550, 650, 750, 850, 1000, 1200, 1300, 1600]
/** Air coolers up to this height are taken by a case that does not list its limit. */
export const UNLISTED_COOLER_HEIGHT = 155
export const UNLISTED_HEIGHT_NOTE = 'Cooler height not listed for this case: check before buying'
/** Memory up to this height clears air coolers; coolers do not list their clearance over the memory (T-306). */
export const LOW_PROFILE_RAM = 32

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
  cpuCooler: 'CPU has a cooler', memorySlots: 'Motherboard has slots for the memory', driveSlots: 'Motherboard has ports for the drives',
  gpuSlots: 'Motherboard has slots for the cards', coolerHeaders: 'Motherboard has headers for the cooler', ramHeight: 'Memory clears the cooler',
  cpuPower: "Power supply has the board's CPU plugs", sataPower: "Power supply has the drives' plugs", psuFit: 'Power supply fits the case',
  radiator: 'Radiator fits the case', driveBays: 'Drives fit the case',
}
const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
/** A count where 0 means the source did not record it, as for plugs and slots every part of its kind has. */
const some = (v: unknown) => ((n) => (n ? n : null))(num(v))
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

/** How many sticks a memory kit is, from "2 x 16 GB". */
const sticksOf = (r: IndexProduct): number | null => ((m) => (m ? Number(m[1]) : null))(str(r.specs.modules)?.match(/^(\d+)\s*x/))
/** Where a drive plugs in: an M.2 slot, or a SATA port with a 2.5" or 3.5" bay (size null when not known). */
function driveOf(d: IndexProduct): { kind: 'm2' } | { kind: 'sata'; size: '2.5"' | '3.5"' | null } | null {
  const form = str(d.specs.formFactor), link = str(d.specs.interface)
  if (form?.startsWith('M.2') || link?.startsWith('M.2')) return { kind: 'm2' }
  const size = form === '2.5"' || form === '3.5"' ? form : null
  if (size || link?.startsWith('SATA')) return { kind: 'sata', size: size ?? (d.specs.type === 'HDD' ? '3.5"' : null) }
  return null
}
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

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
  const drives = (parts.storage ?? []).map(driveOf)
  const m2Drives = drives.filter((d) => d?.kind === 'm2').length
  const sataDrives = drives.filter((d) => d?.kind === 'sata') as { kind: 'sata'; size: '2.5"' | '3.5"' | null }[]
  const drivesShops = (key: string) => (parts.storage ?? []).map((d): [IndexProduct, string] => [d, key])

  if (cpu && !cooler) {
    const own = cpu.specs.cooler === true ? true : cpu.specs.cooler === false || cpu.specs.packaging === 'Tray' ? false : null
    const shops = fromShops([cpu, 'cooler'], [cpu, 'packaging'])
    if (own === null) add('cpuCooler', 'unknown', 'Whether the CPU comes with a cooler is not on record', shops)
    else if (own) add('cpuCooler', 'pass', 'The CPU comes with its own cooler', shops)
    else add('cpuCooler', 'fail', 'This CPU comes without a cooler: add one', shops)
  }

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

  if (board && rams.length) {
    const slots = some(board.specs.memorySlots)
    const sticks = rams.map(sticksOf)
    const shops = fromShops([board, 'memorySlots'], ...rams.map((r): [IndexProduct, string] => [r, 'modules']))
    const n = sticks.reduce<number>((s, k) => s + (k ?? 0), 0)
    if (slots === null || sticks.includes(null)) add('memorySlots', 'unknown', `The ${slots === null ? "board's memory slots are" : "memory's stick count is"} not on record`, shops)
    else if (n <= slots) add('memorySlots', 'pass', `${plural(n, 'stick')} in ${plural(slots, 'slot')}`, shops)
    else add('memorySlots', 'fail', `The memory is ${plural(n, 'stick')}; this board has ${plural(slots, 'slot')}`, shops)
  }

  if (board && drives.length) {
    const m2 = some(board.specs.m2), sata = some(board.specs.sata)
    const shops = fromShops([board, 'm2'], [board, 'sata'], ...drivesShops('formFactor'), ...drivesShops('interface'))
    if (drives.includes(null)) add('driveSlots', 'unknown', "A drive's connection is not on record", shops)
    else if ((m2Drives && m2 === null) || (sataDrives.length && sata === null)) add('driveSlots', 'unknown', `The board's ${m2Drives && m2 === null ? 'M.2 slots are' : 'SATA ports are'} not on record`, shops)
    else if (m2Drives > (m2 ?? 0)) add('driveSlots', 'fail', `The build has ${plural(m2Drives, 'M.2 drive')}; this board has ${plural(m2!, 'M.2 slot')}`, shops)
    else if (sataDrives.length > (sata ?? 0)) add('driveSlots', 'fail', `The build has ${plural(sataDrives.length, 'SATA drive')}; this board has ${plural(sata!, 'SATA port')}`, shops)
    else add('driveSlots', 'pass', [m2Drives ? `${plural(m2Drives, 'M.2 drive')} in ${plural(m2!, 'M.2 slot')}` : '',
      sataDrives.length ? `${plural(sataDrives.length, 'SATA drive')} on ${plural(sata!, 'SATA port')}` : ''].filter(Boolean).join('; '), shops)
  }

  if (board && gpus.length) {
    const x16 = some(board.specs.pcieX16)
    const shops = fromShops([board, 'pcieX16'])
    if (x16 === null) add('gpuSlots', 'unknown', "The board's x16 slots are not on record", shops)
    else if (gpus.length <= x16) add('gpuSlots', 'pass', `${plural(gpus.length, 'card')} in ${plural(x16, 'x16 slot')}`, shops)
    else add('gpuSlots', 'fail', `The build has ${plural(gpus.length, 'card')}; this board has ${plural(x16, 'x16 slot')}`, shops)
  }

  if (board && cooler) {
    const fans = some(board.specs.fanHeaders), pump = num(board.specs.pumpHeaders)
    const liquid = cooler.specs.type === 'Liquid'
    if (fans === null) add('coolerHeaders', 'unknown', "The board's fan headers are not on record")
    else if (!liquid) add('coolerHeaders', 'pass', `The cooler's fan goes on the CPU fan header (${plural(fans, 'fan header')})`)
    else if (pump) add('coolerHeaders', 'pass', `The pump has its own header; ${plural(fans, 'fan header')} in all`)
    else add('coolerHeaders', 'unknown', "The board has no pump header: the pump goes on the CPU fan header or a SATA plug, as the cooler's manual says")
  }

  if (rams.length && cooler) {
    const heights = rams.map((r) => some(r.specs.height))
    const tallest = Math.max(...heights.map((h) => h ?? 0))
    const shops = fromShops(...rams.map((r): [IndexProduct, string] => [r, 'height']))
    if (cooler.specs.type === 'Liquid') add('ramHeight', 'pass', 'A liquid cooler leaves the memory clear')
    else if (cooler.specs.type !== 'Air') add('ramHeight', 'unknown', "The cooler's type is not on record")
    else if (heights.includes(null)) add('ramHeight', 'unknown', "The memory's height is not on record", shops)
    else if (tallest <= LOW_PROFILE_RAM) add('ramHeight', 'pass', `${tallest} mm memory clears air coolers`, shops)
    else add('ramHeight', 'unknown', `The memory is ${tallest} mm tall; air coolers do not list how much they clear, so check the cooler's memory clearance`, shops)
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
  if (board && psu) {
    const plugs = str(board.specs.cpuPower)
    const need = plugs ? plugs.split(' + ').length : 0
    const eps = some(psu.specs.eps)
    const shops = fromShops([psu, 'eps'])
    if (!plugs || eps === null) add('cpuPower', 'unknown', `The ${plugs ? "supply's CPU plugs are" : "board's CPU power plugs are"} not on record`, shops)
    else if (eps >= need) add('cpuPower', 'pass', `The board takes ${plugs}; the supply has ${plural(eps, 'CPU plug')}`, shops)
    else add('cpuPower', 'unknown', `The board takes ${plugs}; the supply has ${plural(eps, 'CPU plug')}: most boards run on one, as the board's manual says`, shops)
  }

  if (psu && sataDrives.length) {
    const plugs = some(psu.specs.sataPower)
    const shops = fromShops([psu, 'sataPower'])
    if (plugs === null) add('sataPower', 'unknown', "The supply's SATA plugs are not on record", shops)
    else if (sataDrives.length <= plugs) add('sataPower', 'pass', `${plural(sataDrives.length, 'SATA drive')}; the supply has ${plural(plugs, 'SATA plug')}`, shops)
    else add('sataPower', 'fail', `The build has ${plural(sataDrives.length, 'SATA drive')}; the supply has ${plural(plugs, 'SATA plug')}`, shops)
  }

  if (psu && box) {
    const form = str(psu.specs.formFactor)
    const sizes = str(box.specs.psuSizes)?.split(' / ') ?? null
    // Tower cases that list no sizes take ATX supplies.
    const takes = sizes ?? (/^(Mid|Full) Tower$/.test(String(box.specs.size)) ? ['ATX'] : null)
    const length = num(psu.specs.length), max = num(box.specs.psuLength)
    const shops = fromShops([psu, 'formFactor'], [psu, 'length'], [box, 'psuLength'])
    if (!form || !takes) add('psuFit', 'unknown', `The ${form ? "case's supply sizes are" : "supply's size is"} not on record`, shops)
    else if (!takes.includes(form)) {
      if (/^SFX/.test(form) && takes.includes('ATX')) add('psuFit', 'unknown', `The case takes ATX supplies; an ${form} supply needs an adapter bracket`, shops)
      else add('psuFit', 'fail', `This case takes ${takes.join(', ')} supplies; this one is ${form}`, shops)
    } else if (max !== null && length === null) add('psuFit', 'unknown', "The supply's length is not on record", shops)
    else if (max !== null && length! > max) add('psuFit', 'fail', `The supply is ${length} mm; this case takes up to ${max} mm`, shops)
    else add('psuFit', 'pass', max !== null ? `${length} mm ${form} supply; the case takes up to ${max} mm` : `The case takes ${form} supplies`, shops)
  }

  if (box && cooler?.specs.type === 'Liquid') {
    const size = num(cooler.specs.radiator)
    add('radiator', 'unknown', `The case's radiator mounts are not on record: check it takes ${size ? `a ${size} mm radiator` : "the cooler's radiator"}`)
  }

  if (box && sataDrives.length) {
    const want = { big: sataDrives.filter((d) => d.size === '3.5"').length, small: sataDrives.filter((d) => d.size === '2.5"').length }
    const big = num(box.specs.bays35), small = num(box.specs.bays25)
    // A 3.5" bay left free also takes a 2.5" drive.
    const shops = fromShops(...drivesShops('formFactor'))
    if (sataDrives.some((d) => d.size === null)) add('driveBays', 'unknown', "A drive's size is not on record", shops)
    else if ((want.big && big === null) || (want.small && small === null && big === null)) add('driveBays', 'unknown', "The case's drive bays are not on record", shops)
    else if (want.big > (big ?? 0)) add('driveBays', 'fail', `The build has ${want.big} 3.5" ${want.big === 1 ? 'drive' : 'drives'}; this case has ${plural(big!, '3.5" bay')}`, shops)
    else if (want.small > (small ?? 0) + (big ?? 0) - want.big) add('driveBays', 'fail', `The build has ${want.small} 2.5" ${want.small === 1 ? 'drive' : 'drives'}; this case has ${plural((small ?? 0) + (big ?? 0) - want.big, 'free bay')} for them`, shops)
    else add('driveBays', 'pass', `${plural(sataDrives.length, 'drive')} in the case's bays`, shops)
  }
  return out
}
