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
  assert.deepEqual(list.map((p) => p.version), ['Standard', 'Standard'])
})

test('a year is in the label only when the family has versions of different years', () => {
  const one = [psu('Focus GX V4', 'SeaSonic Focus GX V4 (2024) 750W'), psu('FOCUS GX-750 V4', 'Seasonic FOCUS GX-750 V4 750W')]
  assignFamilies(one, (p) => p.source)
  assert.deepEqual(one.map((p) => p.version), ['V4', 'V4'])
  const two = [psu('CX', 'Corsair CX (2023) 650W', {}, 650), psu('CX', 'Corsair CX (2026) 650W', {}, 650), psu('CX', 'Corsair CX 650W', {}, 650)]
  assignFamilies(two, (p) => p.source)
  assert.deepEqual(two.map((p) => p.version), ['2023', '2026', 'Standard'])
})

test('an unmarked listing next to a white one from the same shop is the black one', () => {
  const at = (shop: string, model: string, colour?: string) =>
    Object.assign(psu(model, model, colour ? { colour: [colour] } : {}, 1000), { offers: [{ shop }] })
  const list = [at('oc', 'RS Hub'), at('oc', 'RS Hub', 'White'), at('scan', 'RS Hub')]
  assignFamilies(list, (p) => p.source)
  assert.deepEqual(list.map((p) => p.version), ['Black', 'White', 'Standard'])
})

test('one supply written several ways is one family: wattage in the model, hyphens, repeated words, stray marks', () => {
  const family = (models: [string, number][]) => {
    const list = models.map(([m, w]) => psu(m, `Maker ${m}`, {}, w))
    assignFamilies(list, (p) => p.source)
    return list
  }
  const focus = family([['FOCUS GX-750 V4 White', 750], ['Focus GX V4', 750], ['FOCUS GX', 750]])
  assert.ok(focus[0]!.family && focus.every((p) => p.family === focus[0]!.family))
  assert.deepEqual(focus.map((p) => p.version), ['V4 White', 'V4', 'Standard'])
  const core = family([['CORE GX-850-V2', 850], ['CORE GX', 850]])
  assert.equal(core[0]!.family, core[1]!.family)
  assert.deepEqual(core.map((p) => p.version), ['V2', 'Standard'])
  const tuf = family([['TUF Gaming', 1000], ['TUF Gaming Gaming', 1000], ['TUF Gaming 1000G', 1000]])
  assert.ok(tuf[0]!.family && tuf.every((p) => p.family === tuf[0]!.family))
  assert.equal(tuf[0]!.familyCore, 'TUF Gaming')
  const nzxt = family([['C1200 .1-', 1200], ['C1200', 1200]])
  assert.equal(nzxt[0]!.family, nzxt[1]!.family)
  // The wattage in a name is not a year, and the family keeps its full name.
  const mighty = family([['X Mighty 2000', 2000], ['X Mighty', 2000]])
  assert.equal(mighty[0]!.family, mighty[1]!.family)
  assert.deepEqual(mighty.map((p) => p.version), ['Standard', 'Standard'])
  const rm = family([['RM750x', 750], ['RM750x SHIFT', 750]])
  assert.equal(rm[0]!.familyCore, 'RM750x')
  // Different series stay apart.
  const pp = family([['Pure Power 13 M', 750], ['Pure Power 12 M', 750]])
  assert.equal(pp[0]!.family, undefined)
})

test('a version that only says 80+ takes the grade the other versions in its family share', () => {
  const list = [psu('PF600', 'PF600 White', { efficiency: ['80+'] }, 600), psu('PF600', 'PF600', { efficiency: ['80+ Bronze'] }, 600)]
  assignFamilies(list, (p) => p.source)
  assert.deepEqual(list.map((p) => p.filters.efficiency), [['80+ Bronze'], ['80+ Bronze']])
  assert.deepEqual(list.map((p) => p.version), ['Standard', 'Standard'])
})

test('versions that differ only in colour say so; a colour already in the name is not repeated', () => {
  const list = [
    psu('GX-850W Pro', 'GameMax GX-850W Pro - Black', { colour: ['Black'] }, 850),
    psu('GX-850W Pro', 'GameMax GX-850W Pro - White', { colour: ['White'] }, 850),
    psu('GX-850W Pro Snow', 'GameMax GX-850W Pro Snow', { colour: ['White'] }, 850),
    psu('GX-850W Pro', 'GameMax GX-850W Pro', {}, 850),
  ]
  assignFamilies(list, (p) => p.source)
  assert.deepEqual(list.map((p) => p.version), ['Black', 'White', 'Snow', 'Standard'])
  const caps = [psu('CORE GX V2 WHITE', 'x', {}, 850), psu('CORE GX V2', 'y', {}, 850)]
  assignFamilies(caps, (p) => p.source)
  assert.equal(caps[0]!.version, 'V2 White')
  const lit = [psu('VP700', 'VP700 Black', { colour: ['Black', 'RGB'] }, 700), psu('VP700', 'VP700 White', { colour: ['White', 'RGB'] }, 700), psu('VP700', 'VP700 RGB', { colour: ['RGB'] }, 700)]
  assignFamilies(lit, (p) => p.source)
  assert.deepEqual(lit.map((p) => p.version), ['Black', 'White', 'Standard'])
})
