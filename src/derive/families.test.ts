import test from 'node:test'
import assert from 'node:assert/strict'
import { assignFamilies } from './families.ts'

const psu = (model: string, source: string, filters: Record<string, string[]> = {}, wattage = 750) =>
  ({ category: 'psu' as const, brand: 'Corsair', specs: { wattage }, filters, model, source }) as {
    category: 'psu'; brand: string; specs: { wattage: number }; filters: Record<string, string[]>; model: string; source: string
    family?: string; familyCore?: string; version?: string
  }

test('versions of one supply share a family and are labelled by what sets them apart', () => {
  const list = [
    psu('RM750x', 'Corsair RM750x (2018) 750W Fully Modular 80+ Gold Certified'),
    psu('RM750x', 'Corsair RM750x (2024) ATX 750W Fully Modular'),
    psu('RM750x SHIFT White Side Interface', 'Corsair RM750x SHIFT White Side Interface 750W'),
    psu('RM750x Black', 'Corsair RM750x Black 750W'),
    psu('RM750x', 'Corsair RM750x 750W', {}, 850),
    psu('RM650x', 'Corsair RM650x 750W'),
  ]
  assignFamilies(list, (p) => p.source)
  const [a, b, c, d, other, alone] = list
  assert.ok(a!.family && [b, c, d].every((p) => p!.family === a!.family))
  assert.equal(a!.familyCore, 'RM750x')
  assert.deepEqual([a, b, c, d].map((p) => p!.version), ['2018', '2024', 'SHIFT White Side Interface', 'Standard'])
  // Another wattage or model is not the same family, and a family needs two versions.
  assert.equal(other!.family, undefined)
  assert.equal(alone!.family, undefined)
})

test('a fact that differs within the family goes in the label; one not stated does not', () => {
  const list = [psu('CX550', 'Corsair CX550', { efficiency: ['80+ Bronze'] }), psu('CX550', 'Corsair CX550', { efficiency: ['80+ Silver'] }), psu('CX550', 'Corsair CX550')]
  assignFamilies(list, (p) => p.source)
  assert.deepEqual(list.map((p) => p.version), ['80+ Bronze', '80+ Silver', 'Standard'])
})

test('a wattage is not taken for a year', () => {
  const list = [psu('HX', 'Corsair HX 2000W'), psu('HX', 'Corsair HX (2023) 2000W')]
  for (const p of list) p.specs.wattage = 2000
  assignFamilies(list, (p) => p.source)
  assert.deepEqual(list.map((p) => p.version), ['Standard', '2023'])
})
