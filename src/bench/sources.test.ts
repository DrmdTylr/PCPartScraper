import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fromBlender, fromTpu } from './sources.ts'

const fixture = (name: string) => new URL(`../../fixtures/bench/${name}`, import.meta.url)
const tpu = fromTpu(JSON.parse(readFileSync(fixture('tpu-4070.json'), 'utf8')))
const blender = fromBlender(readFileSync(fixture('blender-sample.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as unknown), 3)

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
