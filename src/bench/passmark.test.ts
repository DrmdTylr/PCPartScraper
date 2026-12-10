import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { blend, fitBlend, parsePassmark, passmarkBench, rdna4Factor, x3dFactor } from './passmark.ts'

const fixture = (name: string) => readFileSync(new URL(`../../fixtures/bench/${name}`, import.meta.url), 'utf8')
const cpuRows = parsePassmark(fixture('passmark-cpu.html'), 'https://www.cpubenchmark.net/singleThread.html')
const gpuRows = parsePassmark(fixture('passmark-gpu.html'), 'https://www.videocardbenchmark.net/high_end_gpus.html')

test('PassMark chart lists give name, score and the chip page; every score list is read, value lists are not', () => {
  assert.deepEqual(cpuRows[0], { name: 'AMD Ryzen 7 9800X3D', score: 4000, url: 'https://www.cpubenchmark.net/cpu.php?cpu=AMD+Ryzen+7+9800X3D&id=6344' })
  assert.equal(cpuRows.filter((r) => r.name === 'AMD Ryzen 7 9800X3D').length, 1, 'the value list and the second score list do not add it again')
  assert.ok(cpuRows.some((r) => r.name === 'Intel Pentium 4 2.80GHz'), 'a later score list is read')
  assert.equal(cpuRows.length, 4)
  assert.deepEqual(gpuRows[0], { name: 'GeForce RTX 4070', score: 26850, url: 'https://www.videocardbenchmark.net/gpu.php?gpu=GeForce+RTX+4070&id=4795' })
})

test('X3D factor: median of review gaming gap over single-thread gap, pairs PassMark lacks skipped', () => {
  const single = new Map([['ryzen 7 9800x3d', 4000], ['ryzen 7 9700x', 4400], ['ryzen 7 7800x3d', 3500], ['ryzen 7 7700x', 4000]])
  const { factor, pairs } = x3dFactor(single)
  assert.equal(pairs.length, 2)
  // 9800X3D: (100 / 77.9) / (4000 / 4400) = 1.412; 7800X3D: (87.8 / 72.8) / (3500 / 4000) = 1.378
  assert.equal(factor, 1.395)
})

test('a dual-cache X3D2 games 2% above its single-cache twin, even where PassMark has its single thread lower (T-332)', () => {
  const row = (name: string, score: number) => ({ name, score, url: `https://www.cpubenchmark.net/cpu.php?cpu=${name}` })
  const { bench } = passmarkBench({
    single: [row('AMD Ryzen 9 9950X3D', 4700), row('AMD Ryzen 9 9950X3D2', 4630)],
    multi: [row('AMD Ryzen 9 9950X3D', 68000), row('AMD Ryzen 9 9950X3D2', 70000)],
    g3d: [], x3d: 1.2, w: 0, cap: 8, rdna4: 1, gpuWork: new Map(), gpuFacts: {},
    cpuChips: [{ key: 'ryzen 9 9950x3d', name: 'AMD Ryzen 9 9950X3D' }, { key: 'ryzen 9 9950x3d2', name: 'AMD Ryzen 9 9950X3D2' }],
    gpuChips: [], builtAt: '2026-12-10',
  })
  const cpu = (k: string) => bench.cpu.find((c) => c.key === k)!
  assert.equal(cpu('ryzen 9 9950x3d2').gaming, 100)
  assert.equal(cpu('ryzen 9 9950x3d').gaming, 98, '1 / 1.02')
  assert.match(cpu('ryzen 9 9950x3d2').gamingFrom!.name, /9950X3D × 1\.02 for the second cache/)
})

test('bench from PassMark: gaming and work scaled to 100, X3D raised, sizes kept apart, unknowns listed', () => {
  const { bench, unmatched } = passmarkBench({
    single: cpuRows, multi: [{ name: 'AMD Ryzen 7 9800X3D', score: 40000, url: 'https://www.cpubenchmark.net/cpu.php?id=6344' }, { name: 'AMD Ryzen 7 9700X', score: 36000, url: 'https://www.cpubenchmark.net/cpu.php?id=6200' }, { name: 'Intel Core i5-12400F', score: 20000, url: 'https://www.cpubenchmark.net/cpu.php?id=5000' }],
    g3d: gpuRows, x3d: 1.2, w: 0, cap: 8, rdna4: 1.5, gpuWork: new Map([['rtx 4070', 4000]]), gpuFacts: { 'rtx 4070': { length: 240, tdp: 200, plugs: '1x 16-pin' } },
    cpuChips: [{ key: 'ryzen 7 9800x3d', name: 'AMD Ryzen 7 9800X3D' }, { key: 'ryzen 7 9700x', name: 'AMD Ryzen 7 9700X' }, { key: 'core i5 12400f', name: 'Intel Core i5 12400F' }, { key: 'core i3 12100', name: 'Intel Core i3 12100' }],
    gpuChips: [{ key: 'rtx 4070', name: 'GeForce RTX 4070' }, { key: 'rtx 3060|8', name: 'GeForce RTX 3060 8 GB' }, { key: 'rtx 3060|12', name: 'GeForce RTX 3060 12 GB' }, { key: 'arc a770|16', name: 'Arc A770 16 GB' }, { key: 'arc a770|8', name: 'Arc A770 8 GB' }, { key: 'rx 9060', name: 'Radeon RX 9060' }, { key: 'rx 9070 xt', name: 'Radeon RX 9070 XT' }],
    builtAt: '2026-12-06',
  })
  const cpu = (k: string) => bench.cpu.find((c) => c.key === k)!
  const gpu = (k: string) => bench.gpu.find((c) => c.key === k)!
  assert.equal(cpu('ryzen 7 9800x3d').gaming, 100, '4000 × 1.2 = 4800 is the best')
  assert.equal(cpu('ryzen 7 9700x').gaming, 91.7, '4400 / 4800')
  assert.equal(cpu('core i5 12400f').gaming, 72.9)
  assert.equal(cpu('ryzen 7 9700x').work, 90)
  assert.equal(cpu('core i5 12400f').work, 50)
  assert.equal(cpu('ryzen 7 9800x3d').gamingFrom!.name, 'PassMark single-thread × (CPU Mark ÷ single-thread, at most 8)^0 × 1.2 for the X3D cache')
  assert.equal(cpu('ryzen 7 9700x').gamingFrom!.name, 'PassMark single-thread × (CPU Mark ÷ single-thread, at most 8)^0')
  assert.equal(cpu('ryzen 7 9700x').gamingFrom!.url, 'https://www.cpubenchmark.net/cpu.php?cpu=AMD+Ryzen+7+9700X&id=6200')
  assert.equal(gpu('rtx 4070').gaming, 100)
  assert.equal(gpu('rtx 3060|8').gaming, 55.9, 'the 8 GB card, not the 12 GB one')
  assert.equal(gpu('rtx 3060|12').gaming, 63.3, 'PassMark lists the 12 GB card without its size')
  assert.equal(gpu('arc a770|16').gaming, 52.1, '"Graphics" after the name is ignored')
  assert.equal(gpu('arc a770|8').gaming, 52.1, 'PassMark lists the A770 once, without a size, so both sizes take it')
  assert.equal(gpu('rtx 4070').work, 100)
  assert.deepEqual(bench.gpuFacts, { 'rtx 4070': { length: 240, tdp: 200, plugs: '1x 16-pin' } })
  assert.equal(gpu('rx 9070 xt').gaming, 89.4, '16,000 × 1.5 = 24,000 of 26,850')
  assert.match(gpu('rx 9070 xt').gamingFrom!.name, /× 1\.5 for RX 9000/)
  assert.deepEqual(unmatched, { cpu: ['Intel Core i3 12100'], gpu: ['Radeon RX 9060'] })
})

test('RX 9000 factor: each card against its 5 nearest other cards by TechPowerUp score, median of the cards', () => {
  // G3D equal to TechPowerUp's score for every other card (ratio 1); the RX 9070 XT and RX 9070 scored 20% and 30% low.
  const tpu: [string, number][] = [['rtx 5070 ti', 147.1], ['rtx 4080', 149.3], ['rtx 4080 super', 150.6], ['rx 7900 xtx', 149.2], ['rx 7900 xt', 128.5], ['rtx 4070 ti super', 126], ['rtx 5070', 114.2]]
  const g3d = new Map<string, number>(tpu)
  g3d.set('rx 9070 xt', 140.5 / 1.2)
  g3d.set('rx 9070', 125.9 / 1.3)
  const { factor, cards } = rdna4Factor((k) => g3d.get(k))
  assert.deepEqual(cards.map((c) => [c.key, Math.round(c.ratio * 100) / 100]), [['rx 9070', 1.3], ['rx 9070 xt', 1.2]])
  assert.equal(factor, 1.25)
})

test('CPU blend: the weight and core cap that best match the review scores, whatever their scale', () => {
  // Reviews made as 2 × single × min(multi / single, 6)^0.3, with chips from 2 to 13 cores' worth: the fit finds both.
  const chips = Array.from({ length: 12 }, (_, i) => [`chip ${i}`, 3000 + 150 * i, (3000 + 150 * i) * (2 + ((i * 7) % 12))] as const)
  const single = new Map(chips.map(([k, s]) => [k, s]))
  const multi = new Map(chips.map(([k, , m]) => [k, m]))
  const reviews = chips.map(([k, s, m]) => [k, 2 * blend(s, m, 0.3, 6)] as [string, number])
  assert.deepEqual(fitBlend(single, multi, reviews), { w: 0.3, cap: 6, chips: 12, spread: 0 })
  assert.equal(blend(1000, 20000, 0.5, 4), 2000, 'twenty cores worth count as four')
  assert.throws(() => fitBlend(single, multi, reviews.slice(0, 3)), /only 3/)
})
