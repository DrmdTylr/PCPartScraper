import test from 'node:test'
import assert from 'node:assert/strict'
import { checkBuild, compatSummary, estimatedWattage, psuNeeded, type Check, type Parts } from './compat.ts'
import type { IndexProduct } from '../publish/bundle.ts'
import type { Category } from '../shared/types.ts'
import type { Bench } from '../bench/bench.ts'

const part = (category: Category, name: string, specs: IndexProduct['specs'], o: Partial<IndexProduct> = {}): IndexProduct =>
  ({ id: name, category, name, brand: 'X', specs, filters: {}, offers: [], ...o })
const cpu = part('cpu', 'AMD Ryzen 7 7700', { socket: 'AM5', tdp: 65, cooler: true })
const am5 = part('motherboard', 'B650 board', { socket: 'AM5', formFactor: 'ATX', memoryType: 'DDR5', memorySlots: 4 })
const lga = part('motherboard', 'B760 board', { socket: 'LGA 1700', formFactor: 'Micro ATX', memoryType: 'DDR4', memorySlots: 2 })
const ddr5 = part('ram', 'DDR5 kit', { type: 'DDR5', modules: '2 x 16 GB' })
const ddr4 = part('ram', 'DDR4 kit', { type: 'DDR4', modules: '2 x 16 GB' })
const gpu = (length: number | null, o: IndexProduct['specs'] = {}) => part('gpu', `card ${length}`, { chipset: 'GeForce RTX 4070', vram: 12, length, tdp: 200, power: '1 x 8-pin', ...o })
const pc = (o: IndexProduct['specs'] = {}, from?: Record<string, string>) =>
  part('case', 'case', { boards: 'ATX / Micro ATX / Mini-ITX', gpuLength: 330, coolerHeight: 165, ...o }, from ? { specFrom: from } : {})
const air = (height: number) => part('cooler', `air ${height}`, { type: 'Air', height, sockets: 'AM4 / AM5' })
const psu = (wattage: number, pcie8: number, pcie16 = 0) => part('psu', `psu ${wattage}`, { wattage, pcie8, pcie16 })
const noBench: Bench | null = null
const one = (checks: Check[], id: Check['id']) => checks.find((c) => c.id === id)

test('an AM5 CPU on an LGA 1700 board fails socket', () => {
  const c = one(checkBuild({ cpu: [cpu], motherboard: [lga] }, noBench), 'socket')
  assert.equal(c?.status, 'fail')
  assert.equal(c?.why, 'AMD Ryzen 7 7700 needs AM5; this board is LGA 1700')
  assert.equal(one(checkBuild({ cpu: [cpu], motherboard: [am5] }, noBench), 'socket')?.status, 'pass')
})

test('memory must match the board, and kits must match each other', () => {
  assert.equal(one(checkBuild({ motherboard: [am5], ram: [ddr5] }, noBench), 'memoryType')?.status, 'pass')
  assert.equal(one(checkBuild({ motherboard: [am5], ram: [ddr5, ddr4] }, noBench), 'memoryType')?.status, 'fail')
})

test('board size must be one the case takes', () => {
  assert.equal(one(checkBuild({ motherboard: [am5], case: [pc()] }, noBench), 'boardSize')?.status, 'pass')
  assert.equal(one(checkBuild({ motherboard: [am5], case: [pc({ boards: 'Micro ATX / Mini-ITX' })] }, noBench), 'boardSize')?.status, 'fail')
})

test('a 340 mm card in a 330 mm case fails, 320 passes', () => {
  assert.equal(one(checkBuild({ gpu: [gpu(340)], case: [pc()] }, noBench), 'gpuLength')?.status, 'fail')
  assert.equal(one(checkBuild({ gpu: [gpu(320)], case: [pc()] }, noBench), 'gpuLength')?.status, 'pass')
})

test("TechPowerUp's facts give a card's missing power, never its length (partner cards are longer)", () => {
  const bench: Bench = { builtAt: '', cpu: [], gpu: [], gpuFacts: { 'rtx 4070': { length: 240, tdp: 200, plugs: '1x 16-pin' } } }
  assert.equal(one(checkBuild({ gpu: [gpu(null)], case: [pc()] }, bench), 'gpuLength')?.status, 'unknown')
  const noTdp = gpu(300, { tdp: null })
  assert.equal(one(checkBuild({ cpu: [cpu], gpu: [noTdp], psu: [psu(550, 2)] }, bench), 'psuWattage')?.status, 'pass')
  assert.equal(one(checkBuild({ cpu: [cpu], gpu: [noTdp], psu: [psu(550, 2)] }, noBench), 'psuWattage')?.status, 'unknown')
})

test('the cooler must fit the socket and the case height', () => {
  assert.equal(one(checkBuild({ cpu: [cpu], cooler: [air(150)] }, noBench), 'coolerSocket')?.status, 'pass')
  const intel = part('cpu', 'Intel Core i5 14600K', { socket: 'LGA 1700', tdp: 125 })
  assert.equal(one(checkBuild({ cpu: [intel], cooler: [air(150)] }, noBench), 'coolerSocket')?.status, 'fail')
  assert.equal(one(checkBuild({ cooler: [air(170)], case: [pc()] }, noBench), 'coolerHeight')?.status, 'fail')
})

test('a case with no cooler height takes a 150 mm air cooler with a note, refuses 160 mm', () => {
  const c = one(checkBuild({ cooler: [air(150)], case: [pc({ coolerHeight: null })] }, noBench), 'coolerHeight')
  assert.equal(c?.status, 'unknown')
  assert.match(c!.why, /Cooler height not listed for this case: check before buying/)
  assert.equal(one(checkBuild({ cooler: [air(160)], case: [pc({ coolerHeight: null })] }, noBench), 'coolerHeight')?.status, 'fail')
  const liquid = part('cooler', 'aio', { type: 'Liquid', radiator: 240, sockets: 'AM5' })
  assert.equal(one(checkBuild({ cooler: [liquid], case: [pc({ coolerHeight: null })] }, noBench), 'coolerHeight'), undefined)
})

test('psuNeeded rounds up to the next size', () => {
  assert.equal(psuNeeded(120, 250), 650)
  assert.equal(psuNeeded(65, 0), 450)
  assert.equal(psuNeeded(400, 600), 1600)
})

test('the PSU must be big enough and have the plugs', () => {
  assert.equal(one(checkBuild({ cpu: [cpu], gpu: [gpu(300)], psu: [psu(550, 2)] }, noBench), 'psuWattage')?.status, 'pass')
  assert.equal(one(checkBuild({ cpu: [cpu], gpu: [gpu(300)], psu: [psu(450, 2)] }, noBench), 'psuWattage')?.status, 'fail')
  assert.equal(one(checkBuild({ gpu: [gpu(300, { power: '2 x 8-pin' })], psu: [psu(750, 1)] }, noBench), 'psuPlugs')?.status, 'fail')
  assert.equal(one(checkBuild({ gpu: [gpu(300, { power: '1 x 12V-2x6' })], psu: [psu(750, 2)] }, noBench), 'psuPlugs')?.status, 'pass', 'two 8-pins and an adapter')
  assert.equal(one(checkBuild({ gpu: [gpu(300, { power: '1 x 12V-2x6' })], psu: [psu(750, 0, 1)] }, noBench), 'psuPlugs')?.status, 'pass')
  assert.equal(one(checkBuild({ gpu: [gpu(300)], psu: [psu(750, 0, 0)] }, noBench), 'psuPlugs')?.status, 'unknown', 'no plugs listed at all')
})

test('a fact read from a shop names the shop', () => {
  const c = one(checkBuild({ gpu: [gpu(320)], case: [pc({}, { gpuLength: 'scan' })] }, noBench), 'gpuLength')
  assert.deepEqual(c?.shops, ['scan'])
  assert.deepEqual(one(checkBuild({ gpu: [gpu(320)], case: [pc()] }, noBench), 'gpuLength')?.shops, [])
})

test('a partial build checks only filled pairs', () => {
  assert.deepEqual(checkBuild({ cpu: [cpu] }, noBench).map((c) => c.id), ['cpuCooler'], 'a CPU alone is checked only for its cooler')
  assert.deepEqual(checkBuild({}, noBench), [])
  const twoCards = checkBuild({ gpu: [gpu(300), gpu(340)], case: [pc()] }, noBench).filter((c) => c.id === 'gpuLength')
  assert.deepEqual(twoCards.map((c) => c.status), ['pass', 'fail'], 'each card is checked')
})

test('a missing value is unknown, not pass', () => {
  const c = one(checkBuild({ cpu: [cpu], motherboard: [part('motherboard', 'b', { socket: null })] }, noBench), 'socket')
  assert.equal(c?.status, 'unknown')
  assert.match(c!.why, /socket/)
})

test('the build page line: estimated wattage and a compatibility summary (T-240)', () => {
  const gpu = part('gpu', 'Card', { tdp: 220 })
  assert.equal(estimatedWattage({ cpu: [cpu] }, null), 165)
  assert.equal(estimatedWattage({ cpu: [cpu], gpu: [gpu] }, null), 385)
  assert.equal(estimatedWattage({ gpu: [gpu] }, null), null)
  const check = (status: Check['status']): Check => ({ id: 'socket', label: '', status, why: '', shops: [] })
  assert.equal(compatSummary([]), 'Add a CPU and a motherboard to check they fit')
  assert.equal(compatSummary([check('pass'), check('pass')]), 'No problems found')
  assert.equal(compatSummary([check('pass'), check('unknown')]), 'No problems found; 1 thing to check yourself')
  assert.equal(compatSummary([check('fail'), check('fail'), check('unknown')]), '2 problems found')
})

const ssd = part('storage', 'nvme', { type: 'SSD', formFactor: 'M.2-2280', interface: 'M.2 PCIe 4.0 x4' })
const hdd = part('storage', 'hdd', { type: 'HDD', formFactor: '3.5"', interface: 'SATA 6.0 Gb/s' })
const sata25 = part('storage', 'sata ssd', { type: 'SSD', formFactor: '2.5"', interface: 'SATA 6.0 Gb/s' })
const board = (o: IndexProduct['specs'] = {}) => part('motherboard', 'board', { socket: 'AM5', formFactor: 'ATX', memoryType: 'DDR5', memorySlots: 4, m2: 2, sata: 4, pcieX16: 1, cpuPower: '8-pin + 4-pin', fanHeaders: 6, pumpHeaders: 1, ...o })
const supply = (o: IndexProduct['specs'] = {}) => part('psu', 'supply', { wattage: 750, pcie8: 2, pcie16: 1, eps: 2, sataPower: 6, formFactor: 'ATX', length: 160, ...o })
const aio = part('cooler', 'aio 360', { type: 'Liquid', radiator: 360, sockets: 'AM5' })
const status = (parts: Parts, id: Check['id']) => one(checkBuild(parts, noBench), id)?.status

test('the CPU needs a cooler: its own, or one chosen (T-306)', () => {
  assert.equal(status({ cpu: [cpu] }, 'cpuCooler'), 'pass')
  assert.equal(status({ cpu: [part('cpu', 'tray', { socket: 'AM5', cooler: false })] }, 'cpuCooler'), 'fail')
  assert.equal(status({ cpu: [part('cpu', 'tray', { socket: 'AM5', packaging: 'Tray' })] }, 'cpuCooler'), 'fail', 'a tray CPU has no cooler')
  assert.equal(status({ cpu: [part('cpu', 'x', { socket: 'AM5' })] }, 'cpuCooler'), 'unknown')
  assert.equal(status({ cpu: [part('cpu', 'tray', { cooler: false })], cooler: [air(150)] }, 'cpuCooler'), undefined, 'a chosen cooler settles it')
})

test('the board has slots and ports for the memory, drives and cards (T-306)', () => {
  assert.equal(status({ motherboard: [board()], ram: [ddr5] }, 'memorySlots'), 'pass')
  assert.equal(status({ motherboard: [board({ memorySlots: 2 })], ram: [ddr5, ddr5] }, 'memorySlots'), 'fail')
  assert.equal(status({ motherboard: [board()], ram: [part('ram', 'kit', { type: 'DDR5' })] }, 'memorySlots'), 'unknown')
  assert.equal(status({ motherboard: [board()], storage: [ssd, ssd, hdd] }, 'driveSlots'), 'pass')
  assert.equal(one(checkBuild({ motherboard: [board()], storage: [ssd, hdd] }, noBench), 'driveSlots')?.why, '1 M.2 drive in 2 M.2 slots; 1 SATA drive on 4 SATA ports')
  assert.equal(status({ motherboard: [board()], storage: [ssd, ssd, ssd] }, 'driveSlots'), 'fail')
  assert.equal(status({ motherboard: [board({ sata: 0 })], storage: [hdd] }, 'driveSlots'), 'unknown', '0 SATA ports means not recorded')
  assert.equal(status({ motherboard: [board()], gpu: [gpu(300)] }, 'gpuSlots'), 'pass')
  assert.equal(status({ motherboard: [board()], gpu: [gpu(300), gpu(300)] }, 'gpuSlots'), 'fail')
})

test("the board's headers take the cooler; a pumpless board is left to the reader (T-306)", () => {
  assert.equal(status({ motherboard: [board()], cooler: [air(150)] }, 'coolerHeaders'), 'pass')
  assert.equal(status({ motherboard: [board()], cooler: [aio] }, 'coolerHeaders'), 'pass')
  assert.equal(status({ motherboard: [board({ pumpHeaders: 0 })], cooler: [aio] }, 'coolerHeaders'), 'unknown')
  assert.equal(status({ motherboard: [board({ fanHeaders: null })], cooler: [aio] }, 'coolerHeaders'), 'unknown')
})

test('memory under an air cooler: low-profile passes, taller is for the reader to check (T-306)', () => {
  const ram = (height: number | null) => part('ram', `ram ${height}`, { type: 'DDR5', modules: '2 x 16 GB', height })
  assert.equal(status({ ram: [ram(31)], cooler: [air(150)] }, 'ramHeight'), 'pass')
  assert.equal(status({ ram: [ram(44)], cooler: [air(150)] }, 'ramHeight'), 'unknown')
  assert.equal(status({ ram: [ram(null)], cooler: [air(150)] }, 'ramHeight'), 'unknown')
  assert.equal(status({ ram: [ram(44)], cooler: [aio] }, 'ramHeight'), 'pass')
})

test("the supply has the board's CPU plugs and the drives' SATA plugs (T-306)", () => {
  assert.equal(status({ motherboard: [board()], psu: [supply()] }, 'cpuPower'), 'pass')
  assert.equal(status({ motherboard: [board()], psu: [supply({ eps: 1 })] }, 'cpuPower'), 'unknown', 'one plug often runs a board with two')
  assert.equal(status({ motherboard: [board()], psu: [supply({ eps: 0 })] }, 'cpuPower'), 'unknown', '0 means not recorded')
  assert.equal(status({ psu: [supply()], storage: [hdd, sata25] }, 'sataPower'), 'pass')
  assert.equal(status({ psu: [supply({ sataPower: 1 })], storage: [hdd, sata25] }, 'sataPower'), 'fail')
  assert.equal(status({ psu: [supply()], storage: [ssd] }, 'sataPower'), undefined, 'M.2 drives take no SATA plug')
})

test('the case takes the supply, the radiator and the drives (T-306)', () => {
  assert.equal(status({ psu: [supply()], case: [pc({ size: 'Mid Tower' })] }, 'psuFit'), 'pass', 'towers take ATX')
  assert.equal(status({ psu: [supply()], case: [pc({ psuSizes: 'SFX / SFX-L' })] }, 'psuFit'), 'fail')
  assert.equal(status({ psu: [supply({ formFactor: 'SFX' })], case: [pc({ psuSizes: 'ATX' })] }, 'psuFit'), 'unknown', 'SFX in ATX needs a bracket')
  assert.equal(status({ psu: [supply({ length: 200 })], case: [pc({ psuSizes: 'ATX', psuLength: 180 })] }, 'psuFit'), 'fail')
  assert.equal(status({ psu: [supply()], case: [pc()] }, 'psuFit'), 'unknown', 'no sizes and not a tower')
  assert.equal(status({ cooler: [aio], case: [pc()] }, 'radiator'), 'unknown')
  assert.equal(status({ cooler: [air(150)], case: [pc()] }, 'radiator'), undefined)
  assert.equal(status({ storage: [hdd, sata25], case: [pc({ bays35: 2, bays25: 0 })] }, 'driveBays'), 'pass', 'a free 3.5" bay takes a 2.5" drive')
  assert.equal(status({ storage: [hdd, hdd], case: [pc({ bays35: 1, bays25: 2 })] }, 'driveBays'), 'fail')
  assert.equal(status({ storage: [ssd], case: [pc()] }, 'driveBays'), undefined)
})
