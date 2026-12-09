import test from 'node:test'
import assert from 'node:assert/strict'
import { runBuilder, weights, type BuilderInput } from './builder.ts'
import { toRows, type Row } from './rows.ts'
import type { Bench, ChipScore } from '../bench/bench.ts'
import type { IndexProduct, Manifest } from '../publish/bundle.ts'
import { CATEGORIES, type Category } from '../shared/types.ts'

const NOW = Date.parse('2026-12-05T12:00:00Z')
const none = { '24h': null, '7d': null, '30d': null, '90d': null }
const manifest: Manifest = {
  buildId: 'b', builtAt: '', counts: {} as Manifest['counts'], rates: { '2026-12-05': 1.2 }, runs: [], priceRows: 0,
  shops: [{ id: 'a', name: 'Shop A', country: 'DE', host: 'a.test', currency: 'EUR' }, { id: 'b', name: 'Shop B', country: 'DE', host: 'b.test', currency: 'EUR' }],
}
const all: IndexProduct[] = []
const p = (category: Category, id: string, name: string, euro: number, specs: IndexProduct['specs'], shop = 'a') => {
  all.push({
    id, category, name, brand: name.split(' ')[0]!, specs, filters: {},
    offers: [{ shop, sku: id, url: `https://${shop}.test/${id}`, price: euro * 100, currency: 'EUR', inStock: true, lastSeen: '2026-12-05T11:00:00Z', drops: none, low: null, since: '2026-12-01T00:00:00Z', trend: [] }],
  })
}
p('cpu', 'c1', 'AMD Ryzen 5 7600', 180, { socket: 'AM5', tdp: 65, cooler: true })
p('cpu', 'c2', 'AMD Ryzen 7 9800X3D', 450, { socket: 'AM5', tdp: 120, cooler: false })
p('cpu', 'c3', 'Intel Core i5 14600K', 230, { socket: 'LGA 1700', tdp: 125, ppt: 181, cooler: false })
p('cpu', 'c4', 'AMD Ryzen 5 5600', 90, { socket: 'AM4', tdp: 65, ppt: 65, cooler: true })
p('cpu', 'c5', 'AMD Ryzen 7 7700', 300, { socket: 'AM5', tdp: 65, cooler: true })
const card = (power: string, length: number, tdp: number, chipset: string, vram = 8) => ({ chipset, vram, length, tdp, power })
p('gpu', 'g0', 'Intel Arc A380', 110, card('1 x 8-pin', 200, 75, 'Arc A380', 6))
p('gpu', 'g1', 'MSI RTX 4060', 300, card('1 x 8-pin', 240, 115, 'GeForce RTX 4060'))
p('gpu', 'g1b', 'ASUS RTX 4060', 320, card('1 x 8-pin', 240, 115, 'GeForce RTX 4060'), 'b')
p('gpu', 'g2', 'Sapphire RX 7800 XT', 480, card('2 x 8-pin', 280, 263, 'Radeon RX 7800 XT', 16))
p('gpu', 'g3', 'Zotac RTX 4080', 1000, card('1 x 12VHPWR', 330, 320, 'GeForce RTX 4080', 16))
p('gpu', 'g9', 'Mystery GT 9999', 20, card('1 x 8-pin', 200, 50, 'GeForce GT 9999', 4))
/** Slots, ports and headers every fixture board has (T-306). */
const BOARD_PORTS = { memorySlots: 4, sata: 4, pcieX16: 1, cpuPower: '8-pin', fanHeaders: 5, pumpHeaders: 1 }
p('motherboard', 'b1', 'ASUS B650 ATX', 150, { socket: 'AM5', formFactor: 'ATX', memoryType: 'DDR5', chipset: 'B650', m2: 3, wifi: true, ...BOARD_PORTS })
p('motherboard', 'b2', 'MSI B650M', 110, { socket: 'AM5', formFactor: 'Micro ATX', memoryType: 'DDR5', chipset: 'B650', m2: 2, ...BOARD_PORTS })
p('motherboard', 'b3', 'MSI B760 ATX', 130, { socket: 'LGA 1700', formFactor: 'ATX', memoryType: 'DDR5', chipset: 'B760', m2: 2, ...BOARD_PORTS })
p('motherboard', 'b4', 'ASRock B550M', 70, { socket: 'AM4', formFactor: 'Micro ATX', memoryType: 'DDR4', chipset: 'B550', m2: 2, ...BOARD_PORTS })
p('motherboard', 'b5', 'ASUS ROG X870E Hero', 300, { socket: 'AM5', formFactor: 'ATX', memoryType: 'DDR5', chipset: 'X870E', m2: 4, wifi: true, ...BOARD_PORTS })
p('motherboard', 'b6', 'ASRock A620M', 80, { socket: 'AM5', formFactor: 'Micro ATX', memoryType: 'DDR5', chipset: 'A620', m2: 1, ...BOARD_PORTS })
p('motherboard', 'b7', 'MSI X870 no WiFi', 200, { socket: 'AM5', formFactor: 'ATX', memoryType: 'DDR5', chipset: 'X870', m2: 4, wifi: null, ...BOARD_PORTS })
const kit = (type: string, sticks: number, gb: number, speed: number) => ({ type, speed, capacity: sticks * gb, modules: `${sticks} x ${gb} GB` })
p('ram', 'r1', 'Kingston DDR5 32', 100, kit('DDR5', 2, 16, 6000))
p('ram', 'r2', 'Kingston DDR5 16', 60, kit('DDR5', 2, 8, 6000))
p('ram', 'r3', 'Corsair DDR4 16', 40, kit('DDR4', 2, 8, 3200))
p('ram', 'r4', 'Corsair DDR4 32', 60, kit('DDR4', 2, 16, 3200))
p('ram', 'r5', 'Cheap DDR5 16', 40, kit('DDR5', 2, 8, 4800))
p('ram', 'r6', 'Single DDR5 16', 30, kit('DDR5', 1, 16, 6000))
p('storage', 's1', 'Crucial MX500 1TB', 40, { type: 'SSD', capacity: 1000, nvme: false, formFactor: '2.5"', interface: 'SATA 6.0 Gb/s' })
p('storage', 's2', 'WD SN770 1TB', 60, { type: 'SSD', capacity: 1000, nvme: true, formFactor: 'M.2-2280', interface: 'M.2 PCIe 4.0 x4' })
p('storage', 's5', 'Old NVMe 1TB', 50, { type: 'SSD', capacity: 1000, nvme: true, formFactor: 'M.2-2280', interface: 'M.2 PCIe 3.0 x4' })
p('storage', 's3', 'WD SN770 2TB', 110, { type: 'SSD', capacity: 2000, nvme: true, formFactor: 'M.2-2280', interface: 'M.2 PCIe 4.0 x4' })
p('storage', 's4', 'Seagate 2TB HDD', 30, { type: 'HDD', capacity: 2000, nvme: false, formFactor: '3.5"' })
p('cooler', 'k0', 'Arctic Alpine 23 LP', 10, { type: 'Air', height: 54, sockets: 'AM4 / AM5 / LGA 1700', fans: 1 })
p('cooler', 'k1', 'Arctic Freezer 36', 30, { type: 'Air', height: 155, sockets: 'AM4 / AM5 / LGA 1700', fans: 1 })
p('cooler', 'k2', 'Thermalright PA120', 50, { type: 'Air', height: 157, sockets: 'AM4 / AM5 / LGA 1700', fans: 2 })
p('cooler', 'k3', 'Arctic Liquid 240', 90, { type: 'Liquid', radiator: 240, sockets: 'AM4 / AM5 / LGA 1700' })
p('case', 'x1', 'Fractal Pop Air', 70, { boards: 'ATX / Micro ATX / Mini-ITX', gpuLength: 340, coolerHeight: 165, size: 'Mid Tower', psuSizes: 'ATX', bays35: 2, bays25: 2 })
p('case', 'x2', 'Cooler Master Q300L', 50, { boards: 'Micro ATX / Mini-ITX', gpuLength: 300, coolerHeight: 158, size: 'Mini Tower', psuSizes: 'ATX', bays35: 2, bays25: 2 })
p('psu', 'p0', 'Tiny TFX 500', 30, { wattage: 500, efficiency: '80+ Gold', pcie8: 2, pcie16: 0, formFactor: 'TFX', splTier: 'B', eps: 2, sataPower: 6 })
p('psu', 'p1', 'Corsair CV550', 45, { wattage: 550, efficiency: '80+ Bronze', pcie8: 2, pcie16: 0, formFactor: 'ATX', splTier: 'B', eps: 2, sataPower: 6 })
p('psu', 'p2', 'Corsair RM650e', 70, { wattage: 650, efficiency: '80+ Gold', pcie8: 2, pcie16: 0, formFactor: 'ATX', splTier: 'B', eps: 2, sataPower: 6 })
p('psu', 'p3', 'Corsair RM850e', 110, { wattage: 850, efficiency: '80+ Gold', pcie8: 4, pcie16: 1, formFactor: 'ATX', splTier: 'B', modular: 'Full', eps: 2, sataPower: 6 })
p('psu', 'p8', 'Fixed 850 Gold', 90, { wattage: 850, efficiency: '80+ Gold', pcie8: 4, pcie16: 1, formFactor: 'ATX', splTier: 'B', modular: 'Non-Modular', eps: 2, sataPower: 6 })
p('psu', 'pj', 'Junk 1000 Gold', 20, { wattage: 1000, efficiency: '80+ Gold', pcie8: 4, pcie16: 1, formFactor: 'ATX', splTier: 'E', eps: 2, sataPower: 6 })
p('psu', 'pn', 'Unrated 1000 Gold', 21, { wattage: 1000, efficiency: '80+ Gold', pcie8: 4, pcie16: 1, formFactor: 'ATX', eps: 2, sataPower: 6 })
p('psu', 'p4', 'Corsair RM1000e', 150, { wattage: 1000, efficiency: '80+ Gold', pcie8: 4, pcie16: 1, formFactor: 'ATX', splTier: 'B', modular: 'Full', eps: 2, sataPower: 6 })

const chip = (key: string, gaming: number, work: number): ChipScore =>
  ({ key, name: key, gaming, work, gamingFrom: { name: 'R', url: 'https://r.test' }, workFrom: { name: 'B', url: 'https://b.test' } })
const bench: Bench = {
  builtAt: '',
  cpu: [chip('ryzen 5 7600', 80, 50), chip('ryzen 7 9800x3d', 100, 70), chip('core i5 14600k', 85, 75), chip('ryzen 5 5600', 60, 35), chip('ryzen 7 7700', 82, 62)],
  gpu: [chip('arc a380', 20, 10), chip('rtx 4060', 60, 30), chip('rx 7800 xt', 100, 35), chip('rtx 4080', 140, 80)],
  gpuFacts: {},
}
const rowsBy = (products = all) => Object.fromEntries(CATEGORIES.map((c) => [c, toRows(products.filter((x) => x.category === c), manifest, NOW)])) as Record<Category, Row[]>
const input = (budget: number, o: Partial<BuilderInput> = {}): BuilderInput => ({
  budget: budget * 100, use: 'gaming', resolution: '1440p', cpuBrand: 'any', gpuBrand: 'any', memoryGb: null, storageTb: null,
  caseSize: 'any', cooling: 'any', countries: [], owned: {}, skip: [], keep: {}, ...o,
})
const run = (budget: number, o: Partial<BuilderInput> = {}, rows = rowsBy()) => runBuilder(input(budget, o), rows, bench, manifest, NOW)
const pick = (r: ReturnType<typeof run>, c: Category) => r.best?.picks.find((x) => x.category === c)
/** The smallest budget, in euro steps of 5, that gives a build at all. */
const leastFor = (o: Partial<BuilderInput>, from = 500) => {
  for (let b = from; b <= 5000; b += 5) if (run(b, o).best) return b
  throw new Error('no budget gives a build')
}

test('weights follow use and resolution', () => {
  assert.deepEqual(weights('gaming', '4k'), { cpuGaming: 0.15, gpuGaming: 0.85, cpuWork: 0, gpuWork: 0 })
  assert.deepEqual(weights('gaming', '1080p'), { cpuGaming: 0.35, gpuGaming: 0.65, cpuWork: 0, gpuWork: 0 })
  assert.deepEqual(weights('work', '1440p'), { cpuGaming: 0, gpuGaming: 0, cpuWork: 0.7, gpuWork: 0.3 })
  assert.deepEqual(weights('both', '1440p'), { cpuGaming: 0.125, gpuGaming: 0.375, cpuWork: 0.35, gpuWork: 0.15 })
})

test('picks the highest score within budget, cheaper on a tie', () => {
  const big = run(5000)
  assert.equal(pick(big, 'gpu')?.row.id, 'g3')
  assert.equal(pick(big, 'cpu')?.row.id, 'c2')
  const mid = run(1000)
  assert.notEqual(pick(mid, 'gpu')?.row.id, 'g1b', 'the same chip for more is never chosen')
})

test('never returns a build over budget', () => {
  for (let b = 400; b <= 3000; b += 50) {
    const r = run(b)
    if (r.best) assert.ok(r.best.total <= b * 100, `€${b}: ${r.best.total}`)
    for (const alt of r.alternatives) assert.ok(alt.total <= b * 100)
  }
})

test('parts in the build pass every check', () => {
  for (const b of [500, 800, 1200, 2000, 3000]) {
    const r = run(b)
    assert.ok(r.best, `€${b} has a build`)
    // No source says how much an air cooler clears over the memory or what radiators a case takes (T-306).
    for (const c of r.best!.checks) assert.ok(c.status === 'pass' || (c.status === 'unknown' && ['ramHeight', 'radiator'].includes(c.id)), `€${b} ${c.id}: ${c.why}`)
  }
})

test('storage and PSU floors follow the budget (T-189: as the build guides)', () => {
  const low = run(450)
  assert.equal(pick(low, 'storage')?.row.id, 's1', 'under €500 a SATA SSD will do')
  assert.equal(pick(low, 'psu')?.row.id, 'p1', 'under €1,000 80+ Bronze is allowed')
  const mid = run(leastFor({ keep: { cpu: 'c1', gpu: 'g2' } }, 1000), { keep: { cpu: 'c1', gpu: 'g2' } })
  assert.equal(pick(mid, 'storage')?.row.id, 's2')
  assert.equal(pick(mid, 'psu')?.row.id, 'p2', 'from €1,000: Gold and 650 W or more')
  assert.equal(pick(run(2000), 'psu')?.row.id, 'p3', 'from €2,000: 850 W or more')
  // With nothing left over: the floor itself.
  const top = { keep: { cpu: 'c2', gpu: 'g3' } }
  const tight = leastFor(top, 2000)
  assert.ok(tight < 2500)
  assert.equal(pick(run(tight, top), 'storage')?.row.id, 's2', '1 TB up to €2,500')
  assert.ok(Number(pick(run(2600), 'storage')?.row.product.specs.capacity) >= 2000, '2 TB from €2,500')
  for (let b = 450; b <= 3000; b += 250) assert.ok(!['pj', 'pn'].includes(pick(run(b), 'psu')?.row.id ?? ''), 'tier B or better only, not an unrated one')
})

test('memory floors: speed by platform, size by budget, two sticks', () => {
  const am5 = run(leastFor({ keep: { cpu: 'c1', gpu: 'g2' } }, 1005), { keep: { cpu: 'c1', gpu: 'g2' } })
  assert.equal(pick(am5, 'ram')?.row.product.specs.type, 'DDR5')
  assert.ok(Number(pick(am5, 'ram')?.row.product.specs.speed) >= 6000)
  assert.equal(pick(am5, 'ram')?.row.id, 'r2', '16 GB under €2,000')
  assert.equal(pick(run(2000, { keep: { cpu: 'c1' } }), 'ram')?.row.id, 'r1', '32 GB from €2,000')
  const am4 = run(800, { keep: { cpu: 'c4' } })
  assert.equal(pick(am4, 'ram')?.row.product.specs.type, 'DDR4', 'DDR4 under €1,000')
  assert.ok(run(1000, { keep: { cpu: 'c4' } }).best, 'DDR4 up to €1,000 (T-190)')
  assert.equal(run(1200, { keep: { cpu: 'c4' } }).best, null, 'above €1,000 only DDR5 platforms')
  for (const b of [1001, 1500, 2500]) assert.equal(pick(run(b), 'motherboard')?.row.product.specs.memoryType, 'DDR5', `€${b}`)
  for (const b of [1000, 1500, 2500]) assert.ok(!/^(A\d{3}|H610)$/.test(String(pick(run(b), 'motherboard')?.row.product.specs.chipset)), `€${b}: no entry chipset`)
  for (let b = 450; b <= 3000; b += 250) assert.notEqual(pick(run(b), 'ram')?.row.id, 'r6', 'one stick is never chosen')
})

test('only ATX supplies are chosen: TFX and SFX do not fit a tower case', () => {
  for (let b = 450; b <= 3000; b += 250) assert.equal(pick(run(b), 'psu')?.row.product.specs.formFactor, 'ATX', `€${b}`)
})

test('a card with no length of its own is left out', () => {
  const rows = rowsBy(all.map((x) => (x.id === 'g2' ? { ...x, specs: { ...x.specs, length: null } } : x)))
  for (let b = 800; b <= 3000; b += 200) assert.notEqual(pick(run(b, {}, rows), 'gpu')?.row.id, 'g2')
})

test('a budget too small says the cheapest found', () => {
  const r = run(200)
  assert.equal(r.best, null)
  assert.match(r.problem ?? '', /^No compatible build fits €200; the cheapest found costs €\d/)
})

test('a chip with no score is not used', () => {
  for (let b = 400; b <= 3000; b += 100) assert.notEqual(pick(run(b), 'gpu')?.row.id, 'g9')
})

test('an owned GPU with no score costs nothing and is noted', () => {
  const r = run(600, { owned: { gpu: 'g9' } })
  const g = pick(r, 'gpu')
  assert.equal(g?.row.id, 'g9')
  assert.equal(g?.owned, true)
  assert.equal(g?.each, 0)
  assert.ok(r.best!.notes.some((n) => /no score on record/.test(n)))
})

test('a slot with nothing in stock at the chosen shops is named', () => {
  const r = run(1000, { countries: ['GB'] })
  assert.equal(r.best, null)
  assert.match(r.problem ?? '', /^No CPU in stock at the chosen shops/)
})

test('keep pins a part and the rest is chosen around it', () => {
  const r = run(1200, { keep: { cpu: 'c3' } })
  assert.equal(pick(r, 'cpu')?.row.id, 'c3')
  assert.equal(pick(r, 'motherboard')?.row.product.specs.socket, 'LGA 1700')
})

test('skip leaves a slot out of the total and the checks', () => {
  const r = run(1000, { skip: ['case', 'storage'] })
  assert.equal(pick(r, 'case'), undefined)
  assert.equal(pick(r, 'storage'), undefined)
  assert.ok(!r.best!.checks.some((c) => c.id === 'boardSize' || c.id === 'gpuLength'))
})

test('reasons name the next step up and its cost', () => {
  const r = run(1300)
  assert.equal(pick(r, 'gpu')?.row.id, 'g2')
  assert.match(pick(r, 'gpu')!.reason, /^Gaming 100\. Fastest card that fits the budget\. Next up, Zotac RTX 4080 \(\+40%\), would put you €\d+ over\.$/)
  assert.match(pick(r, 'case')!.reason, /^Takes an ATX board and a \d+ mm card\.$/)
  assert.match(pick(r, 'psu')!.reason, /^Estimated draw \d+ W; \d+ W leaves headroom/)
  assert.match(pick(r, 'motherboard')!.reason, /^Cheapest (AM5|LGA 1700) board with DDR5(, a \w+ chipset and \d M\.2 slots)? that fits a mid tower case\.$/)
})

test('top CPUs get an enthusiast chipset with Wi-Fi and 3+ M.2; others the cheapest board that fits (T-181)', () => {
  const top = run(2000, { keep: { cpu: 'c2' } })
  assert.equal(pick(top, 'motherboard')?.row.id, 'b5', 'not the cheaper X870 without Wi-Fi, nor a B650')
  assert.match(pick(top, 'motherboard')!.reason, /X870E chipset, Wi-Fi and 4 M.2 slots, as a top CPU needs/)
  assert.equal(pick(run(leastFor({ keep: { cpu: 'c1' } }), { keep: { cpu: 'c1' } }), 'motherboard')?.row.id, 'b6', 'a Ryzen 5 takes the cheapest board')
  const upper = run(leastFor({ keep: { cpu: 'c5' } }), { keep: { cpu: 'c5' } })
  assert.equal(pick(upper, 'motherboard')?.row.id, 'b2', 'a Ryzen 7 skips the A620 board')
  assert.match(pick(upper, 'motherboard')!.reason, /B650 chipset and 2 M.2 slots/)
})

test('coolers have 1.2x the CPU peak power and 25 W to spare; an included one only when it does (T-183)', () => {
  const top = run(2000, { keep: { cpu: 'c2' } })
  assert.equal(pick(top, 'cooler')?.row.id, 'k1', 'a 120 W Ryzen 7 (PPT 162 W) needs 194 W: a 155 mm tower, not the €10 low-profile one')
  assert.match(pick(top, 'cooler')!.reason, /about 200 W for a 162 W CPU/)
  assert.equal(pick(run(2000, { keep: { cpu: 'c3' } }), 'cooler')?.row.id, 'k2', 'a 181 W i5 needs 217 W: the two-fan tower')
  const r7600 = run(1200, { keep: { cpu: 'c1' } })
  assert.ok(pick(r7600, 'cooler'), 'the included cooler (about 95 W) is too small for a 88 W peak with headroom')
  const r5600 = run(800, { keep: { cpu: 'c4' } })
  assert.equal(pick(r5600, 'cooler'), undefined, 'a 65 W peak keeps the included cooler')
  assert.ok(r5600.best!.notes.some((n) => /comes with one/.test(n)))
})

test('money left after the CPU and card buys a better board, then an ATX board in a mid tower (owner, 05 Dec)', () => {
  const least = leastFor({ keep: { cpu: 'c1', gpu: 'g1' } })
  const r = run(least + 200, { keep: { cpu: 'c1', gpu: 'g1' } })
  assert.equal(pick(r, 'motherboard')?.row.id, 'b1', 'the ATX B650, not the A620')
  assert.equal(pick(r, 'case')?.row.product.specs.size, 'Mid Tower')
  assert.ok(r.best!.notes.some((n) => /money left .* bought an ATX board in a mid or full tower case/.test(n)))
  assert.ok(r.best!.total <= (least + 200) * 100)
  // Just enough for the CPU and card: the cheapest that fits, as before.
  const tight = run(least, { keep: { cpu: 'c1', gpu: 'g1' } })
  assert.equal(pick(tight, 'motherboard')?.row.id, 'b6')
  assert.ok(!tight.best!.notes.some((n) => /money left/.test(n)))
})

test('no card fits: a CPU with its own graphics, said in the notes; not when a card maker was asked for (owner, 05 Dec)', () => {
  const apu: IndexProduct = { ...all.find((x) => x.id === 'c4')!, id: 'c9', name: 'AMD Ryzen 5 5600G', specs: { socket: 'AM4', tdp: 65, ppt: 88, cooler: true, igpu: 'AMD Radeon Vega 7' } }
  apu.offers = apu.offers.map((o) => ({ ...o, sku: 'c9', price: 6000 }))
  const scores: Bench = { ...bench, cpu: [...bench.cpu, chip('ryzen 5 5600g', 55, 30), chip('core i3 13100f', 58, 30)] }
  // A cheaper CPU without graphics is passed over.
  const none: IndexProduct = { ...apu, id: 'c8', name: 'Intel Core i3-13100F', specs: { socket: 'LGA 1700', tdp: 58, ppt: 89, cooler: true, igpu: 'None' } }
  none.offers = apu.offers.map((o) => ({ ...o, sku: 'c8', price: 4000 }))
  const rows = rowsBy([...all, apu, none])
  const r = runBuilder(input(350), rows, scores, manifest, NOW)
  assert.equal(pick(r, 'cpu')?.row.id, 'c9')
  assert.equal(pick(r, 'gpu'), undefined)
  assert.ok(r.best!.notes.some((n) => /CPU's own graphics \(AMD Radeon Vega 7\)/.test(n)))
  assert.ok(r.best!.total <= 35000)
  for (const c of r.best!.checks) assert.notEqual(c.status, 'fail', c.why)
  assert.equal(runBuilder(input(350, { gpuBrand: 'NVIDIA' }), rows, scores, manifest, NOW).best, null)
  // With money for a card, a card.
  assert.ok(pick(runBuilder(input(1000), rows, scores, manifest, NOW), 'gpu'))
})

test('from €1,000: a tower cooler always, no small cards, PCIe 4.0 drives; from €2,000 fully modular supplies (T-191)', () => {
  const lp: IndexProduct = { ...all.find((x) => x.id === 'g2')!, id: 'g2lp', name: 'Sapphire RX 7800 XT Low Profile' }
  lp.offers = lp.offers.map((o) => ({ ...o, sku: 'g2lp', price: 30000 }))
  const fan1: IndexProduct = { ...lp, id: 'g2f1', name: 'Sapphire RX 7800 XT Pulse', specs: { ...lp.specs, cooling: '1 Fan' } }
  fan1.offers = lp.offers.map((o) => ({ ...o, sku: 'g2f1' }))
  const rows = rowsBy([...all, lp, fan1])
  for (const b of [1200, 1600]) {
    const r = run(b, {}, rows)
    assert.ok(!['g2lp', 'g2f1'].includes(pick(r, 'gpu')?.row.id ?? ''), `€${b}: no low-profile or single-fan card`)
    assert.ok(Number(pick(r, 'cooler')?.row.product.specs.height) >= 140 || pick(r, 'cooler')?.row.product.specs.type === 'Liquid', `€${b}: a tower cooler`)
    assert.match(String(pick(r, 'storage')?.row.product.specs.interface), /PCIe [45]\.0/, `€${b}: PCIe 4.0 or newer`)
  }
  // Under €1,000 the cheap card is fine, the CPU's own cooler does, and a PCIe 3.0 drive will do.
  const low = run(leastFor({ keep: { cpu: 'c4' } }, 705), { keep: { cpu: 'c4' } }, rows)
  assert.equal(pick(low, 'cooler'), undefined)
  assert.equal(pick(low, 'storage')?.row.id, 's5')
  const high = run(2500)
  assert.equal(pick(high, 'psu')?.row.product.specs.modular, 'Full', 'not the cheaper non-modular 850 W')
})

test('money left buys, in order, a better board, twice the memory, twice the storage, a tier A supply, a case with USB-C (T-192)', () => {
  const extra: IndexProduct[] = []
  const add = (category: Category, id: string, name: string, euro: number, specs: IndexProduct['specs']) => {
    const base = all.find((x) => x.category === category)!
    extra.push({ ...base, id, name, specs, offers: base.offers.map((o) => ({ ...o, sku: id, price: euro * 100 })) })
  }
  add('psu', 'pa', 'Seasonic Focus 650', 85, { wattage: 650, efficiency: '80+ Gold', pcie8: 2, pcie16: 0, formFactor: 'ATX', splTier: 'A' })
  add('case', 'xc', 'Lian Li Lancool USB-C', 90, { boards: 'ATX / Micro ATX / Mini-ITX', gpuLength: 400, coolerHeight: 170, size: 'Mid Tower', frontUsbC: true })
  const rows = rowsBy([...all, ...extra])
  const o = { keep: { cpu: 'c1', gpu: 'g1' } }
  const r = run(1900, o, rows)
  assert.equal(pick(r, 'motherboard')?.row.id, 'b5', 'X870E with Wi-Fi and 4 M.2')
  assert.equal(pick(r, 'ram')?.row.product.specs.capacity, 32)
  assert.equal(pick(r, 'storage')?.row.product.specs.capacity, 2000)
  assert.equal(pick(r, 'psu')?.row.id, 'pa')
  assert.equal(pick(r, 'case')?.row.id, 'xc')
  assert.ok(r.best!.notes.some((n) => /^Then it bought a board with a better chipset.*, twice the memory, twice the storage, a supply of SPL tier A, a case with a USB-C port at the front\.$/.test(n)))
  // Whatever the money left, the steps bought keep that order and the build stays within budget.
  const words = ['a board', 'twice the memory', 'twice the storage', 'a supply', 'a case']
  for (let b = leastFor(o); b <= 1900; b += 20) {
    const x = run(b, o, rows)
    assert.ok(x.best!.total <= b * 100)
    const note = x.best!.notes.find((n) => n.startsWith('Then it bought')) ?? ''
    const at = words.map((w) => note.indexOf(w)).filter((i) => i >= 0)
    assert.deepEqual(at, [...at].sort((m, n) => m - n), `€${b}: ${note}`)
  }
})

test('€700 and under: one memory stick of any speed, a hard drive beside a small SSD when cheaper (owner, T-192, T-193)', () => {
  const extra: IndexProduct[] = []
  const add = (category: Category, id: string, name: string, euro: number, specs: IndexProduct['specs']) => {
    const base = all.find((x) => x.category === category)!
    extra.push({ ...base, id, name, specs, offers: base.offers.map((o) => ({ ...o, sku: id, price: euro * 100 })) })
  }
  add('ram', 'r7', 'Netac DDR4 16 single', 30, { type: 'DDR4', speed: 2666, capacity: 16, modules: '1 x 16 GB' })
  add('storage', 's6', 'Intenso 256GB', 8, { type: 'SSD', capacity: 256, nvme: false, formFactor: '2.5"', interface: 'SATA 6.0 Gb/s' })
  const rows = rowsBy([...all, ...extra])
  const o = { keep: { cpu: 'c4' } }
  const r = run(leastFor(o, 400), o, rows)
  assert.ok(r.best!.total <= 50000)
  assert.equal(pick(r, 'ram')?.row.id, 'r7')
  const drives = r.best!.picks.filter((x) => x.category === 'storage').map((x) => x.row.id)
  assert.deepEqual(drives, ['s6', 's4'])
  assert.match(r.best!.picks.find((x) => x.row.id === 's4')!.reason, /hard drive/)
  // Above €700: two sticks at the speed floor, one SSD.
  const mid = run(800, o, rows)
  assert.notEqual(pick(mid, 'ram')?.row.id, 'r7')
  assert.equal(mid.best!.picks.filter((x) => x.category === 'storage').length, 1)
})

test('a card at RX 9070 GRE or RTX 5070 level is not paired with a CPU of fewer than 6 cores (owner, T-218)', () => {
  const i3: IndexProduct = {
    id: 'c6', category: 'cpu', name: 'Intel Core i3 14100F', brand: 'Intel', specs: { socket: 'LGA 1700', tdp: 58, ppt: 89, cooler: true, cores: 4 }, filters: {},
    offers: [{ shop: 'a', sku: 'c6', url: 'https://a.test/c6', price: 8000, currency: 'EUR', inStock: true, lastSeen: '2026-12-05T11:00:00Z', drops: none, low: null, since: '2026-12-01T00:00:00Z', trend: [] }],
  }
  const rows = rowsBy([...all, i3])
  const withI3 = { ...bench, cpu: [...bench.cpu, chip('core i3 14100f', 79, 20)] }
  const builds = (b: Bench) => {
    const r = runBuilder(input(1400), rows, b, manifest, NOW)
    return [r.best!, ...r.alternatives].map((x) => [x.picks.find((p) => p.category === 'cpu')!.row.id, x.picks.find((p) => p.category === 'gpu')?.row.id])
  }
  // Without a reference card the floor is off, and the cheap 4-core CPU goes with the RX 7800 XT.
  assert.ok(builds(withI3).some(([c, g]) => c === 'c6' && g === 'g2'))
  // The RTX 5070 at 100 puts the line at the RX 7800 XT (100): it now goes with a 6-core CPU or more.
  const floored = builds({ ...withI3, gpu: [...withI3.gpu, chip('rtx 5070', 100, 40)] })
  assert.ok(floored.every(([c, g]) => !(c === 'c6' && (g === 'g2' || g === 'g3'))), JSON.stringify(floored))
  assert.ok(floored.some(([, g]) => g === 'g2'), 'the fast card is still chosen, with another CPU')
  // A kept 4-core CPU is not held back.
  const kept = runBuilder(input(1400, { keep: { cpu: 'c6' } }), rows, { ...withI3, gpu: [...withI3.gpu, chip('rtx 5070', 100, 40)] }, manifest, NOW)
  assert.equal(kept.best?.picks.find((p) => p.category === 'cpu')?.row.id, 'c6')
})
