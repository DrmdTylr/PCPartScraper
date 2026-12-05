import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fromBlender, fromTpu, mergeBench } from './sources.ts'
import type { HandEntry } from './bench.ts'

const fixture = (name: string) => new URL(`../../fixtures/bench/${name}`, import.meta.url)
const tpu = fromTpu(JSON.parse(readFileSync(fixture('tpu-4070.json'), 'utf8')))
const blender = fromBlender(readFileSync(fixture('blender-sample.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as unknown), 3)
const hand = (name: string, score: number, o: Partial<HandEntry> = {}): HandEntry =>
  ({ name, score, source: 'TechSpot', url: 'https://www.techspot.com/review/x/', date: '2025-01-01', ...o })

test('TechPowerUp cards give score, length, TDP and plugs; withheld entries are skipped', () => {
  const card = tpu.find((c) => c.key === 'rtx 4070')
  assert.deepEqual(card, {
    key: 'rtx 4070', name: 'GeForce RTX 4070', score: 102.6, url: 'https://www.techpowerup.com/gpu-specs/geforce-rtx-4070.c3924',
    facts: { length: 240, tdp: 200, plugs: '1x 16-pin' },
  })
  assert.equal(tpu.length, 4)
  const mobile = fromTpu({ results: [{ name: 'GeForce RTX 4070 Mobile', mobile: true, workstation: false, igp: false }] })
  assert.deepEqual(mobile, [])
})

test('Blender takes the median on the newest version with enough results, best backend per card', () => {
  assert.equal(blender.cpu.get('ryzen 7 9800x3d'), 200, '5.0.0 has one run only, so 4.5.0 counts')
  assert.equal(blender.cpu.get('core i5 14600k'), 150)
  assert.equal(blender.gpu.get('rtx 4070'), 4000, 'OptiX beats CUDA')
  assert.equal(blender.cpu.size + blender.gpu.size, 3, 'old rows without samples per minute are skipped')
})

test('merge scales work to 100, prefers the API over hand entries, and leaves unknowns null', () => {
  const bench = mergeBench({
    tpu, blender, builtAt: '2026-12-05',
    cpuGaming: [hand('AMD Ryzen 7 9800X3D', 100)],
    gpuExtra: [hand('GeForce RTX 4070', 99), hand('GeForce RTX 3060', 60, { vram: 12, source: 'TechPowerUp', url: 'https://www.techpowerup.com/review/y/' })],
    cpuChips: [{ key: 'ryzen 7 9800x3d', name: 'AMD Ryzen 7 9800X3D' }, { key: 'core i5 14600k', name: 'Intel Core i5 14600K' }, { key: 'core i3 12100', name: 'Intel Core i3 12100' }],
    gpuChips: [{ key: 'rtx 4070', name: 'GeForce RTX 4070' }, { key: 'rtx 3060|12', name: 'GeForce RTX 3060 12 GB' }],
  })
  const cpu = (k: string) => bench.cpu.find((c) => c.key === k)
  const gpu = (k: string) => bench.gpu.find((c) => c.key === k)
  assert.equal(cpu('ryzen 7 9800x3d')?.work, 100)
  assert.equal(cpu('core i5 14600k')?.work, 75)
  assert.equal(cpu('ryzen 7 9800x3d')?.gaming, 100)
  assert.equal(cpu('ryzen 7 9800x3d')?.gamingFrom?.url, 'https://www.techspot.com/review/x/')
  assert.equal(cpu('core i5 14600k')?.gaming, null, 'no source: null, not 0')
  assert.deepEqual([cpu('core i3 12100')?.gaming, cpu('core i3 12100')?.work], [null, null])
  assert.equal(gpu('rtx 4070')?.gaming, 102.6)
  assert.equal(gpu('rtx 4070')?.gamingFrom?.name, 'TechPowerUp')
  assert.equal(gpu('rtx 4070')?.work, 100)
  assert.equal(gpu('rtx 3060|12')?.gaming, 60)
  assert.equal(gpu('rtx 3060|12')?.work, null)
  assert.deepEqual(bench.gpuFacts['rtx 4070'], { length: 240, tdp: 200, plugs: '1x 16-pin' })
})
