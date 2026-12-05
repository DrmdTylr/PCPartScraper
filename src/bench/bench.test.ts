import test from 'node:test'
import assert from 'node:assert/strict'
import { benchFor, cpuKey, gpuKey, readHandTable, type Bench } from './bench.ts'

test('cpuKey reads the model from shop and catalogue names', () => {
  assert.equal(cpuKey('AMD Ryzen 7 9800X3D'), 'ryzen 7 9800x3d')
  assert.equal(cpuKey('Intel Core i5-14600K'), 'core i5 14600k')
  assert.equal(cpuKey('Intel Core Ultra 7 265K'), 'core ultra 7 265k')
  assert.equal(cpuKey('Ryzen 5 7600X Processor'), 'ryzen 5 7600x')
  assert.equal(cpuKey('Intel Core i9 13900T OEM/Tray'), 'core i9 13900t')
  assert.equal(cpuKey('AMD Ryzen 5 7600X 4.7 GHz 6-Core AM5 Processor, Boxed'), 'ryzen 5 7600x')
  assert.equal(cpuKey('AMD Ryzen Threadripper 9980X'), 'ryzen threadripper 9980x')
  assert.equal(cpuKey('AMD Ryzen 9 PRO 7945 OEM/Tray'), 'ryzen 9 pro 7945')
  assert.equal(cpuKey('Some cooler'), null)
})

test('gpuKey keeps memory size only where a chip comes in two', () => {
  assert.equal(gpuKey('GeForce RTX 5060 Ti', 16), 'rtx 5060 ti|16')
  assert.equal(gpuKey('GeForce RTX 4070', 12), 'rtx 4070')
  assert.equal(gpuKey('Radeon RX 9060 XT 16 GB', null), 'rx 9060 xt|16', 'the size in the chipset counts')
  assert.equal(gpuKey('GeForce RTX 3060 8 GB', 8), 'rtx 3060|8')
  assert.equal(gpuKey('Arc B580', 12), 'arc b580')
})

const score = (key: string, gaming: number) => ({ key, name: key, gaming, work: null, gamingFrom: { name: 's', url: 'https://s.test' }, workFrom: null })
const bench: Bench = { builtAt: '', cpu: [score('ryzen 7 9800x3d', 100)], gpu: [score('rtx 5060 ti|16', 89.3), score('rtx 5060 ti', 88.7)], gpuFacts: {} }

test('benchFor falls back from chip and size to chip', () => {
  assert.equal(benchFor(bench, { category: 'gpu', name: 'x', specs: { chipset: 'GeForce RTX 5060 Ti', vram: 16 } })?.gaming, 89.3)
  assert.equal(benchFor(bench, { category: 'gpu', name: 'x', specs: { chipset: 'GeForce RTX 5060 Ti', vram: null } })?.gaming, 88.7)
  assert.equal(benchFor(bench, { category: 'cpu', name: 'AMD Ryzen 7 9800X3D', specs: {} })?.gaming, 100)
  assert.equal(benchFor(bench, { category: 'gpu', name: 'x', specs: { chipset: 'GeForce RTX 4090', vram: 24 } }), null)
  assert.equal(benchFor(bench, { category: 'case', name: 'x', specs: {} }), null)
})

test('a hand table entry without a url is refused', () => {
  assert.throws(() => readHandTable([{ name: 'x', score: 1, source: 'y', date: '2025-01-01' }]), /url/)
  assert.throws(() => readHandTable([{ name: 'x', score: 'a', source: 'y', url: 'https://y.test', date: '2025-01-01' }]), /score/)
  assert.throws(() => readHandTable({}), /list/)
  assert.deepEqual(readHandTable([{ name: 'x', score: 1, source: 'y', url: 'https://y.test', date: '2025-01-01' }])[0]?.score, 1)
})
