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

test('the same label words in another order are one version, written the way most of the family writes it', () => {
  const list = [
    psu('RM750x', 'Corsair RM750x', { efficiency: ['80+ Gold'], colour: ['White'] }),
    psu('RM750x', 'Corsair RM750x', { efficiency: ['80+ Gold'], colour: ['White'] }),
    psu('RM750x White', 'Corsair RM750x White', { efficiency: ['80+ Gold'] }),
    psu('RM750x', 'Corsair RM750x', { efficiency: ['80+ Gold'], colour: ['Black'] }),
    psu('RM750x', 'Corsair RM750x', { efficiency: ['80+ Platinum'], colour: ['Black'] }),
  ]
  assignFamilies(list, (p) => p.source)
  assert.deepEqual(list.map((p) => p.version), ['80+ Gold White', '80+ Gold White', '80+ Gold White', '80+ Gold Black', '80+ Platinum Black'])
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

type Any = { category: 'gpu' | 'ram' | 'storage'; brand: string; specs: Record<string, unknown>; filters: Record<string, string[]>; model: string; family?: string; familyCore?: string; version?: string }
const make = (category: Any['category'], brand: string, specs: Record<string, unknown>) =>
  (model: string, filters: Record<string, string[]> = {}): Any => ({ category, brand, specs: { ...specs }, filters, model })
const run = (list: Any[]) => {
  assignFamilies(list, (p) => p.model)
  return list
}

test('versions of one graphics card are one family: OC, colour and revision tell them apart, title filler does not', () => {
  const ventus = make('gpu', 'MSI', { chipset: 'GeForce RTX 5070 Ti', vram: 16 })
  const list = run([
    ventus('VENTUS 3X OC'), ventus('Ventus 3X OC White'), ventus('VENTUS 3X OC Ray-Tracing Graphics'), ventus('Gaming Ventus 3X'),
    ventus('VENTUS 3X OC PLUS'), ventus('White OC VENTUS 3X V2'),
  ])
  const [oc, white, filler, plain, plus, v2] = list
  assert.ok(oc!.family && [white, filler, plain, v2].every((p) => p!.family === oc!.family))
  assert.equal(oc!.familyCore, 'VENTUS 3X')
  // PLUS is another card; the label words come in one order whatever order the shop wrote them in.
  assert.equal(plus!.family, undefined)
  assert.deepEqual([oc, white, filler, plain, v2].map((p) => p!.version), ['OC', 'OC White', 'OC', 'Standard', 'OC White V2'])
  // Another chip or memory size, or a maker's line named only by "Gaming", is another family.
  const gaming = make('gpu', 'Gigabyte', { chipset: 'Radeon RX 9070 XT', vram: 16 })
  const g = run([gaming('GAMING OC'), gaming('Gaming OC ICE'), gaming('AORUS ELITE')])
  assert.equal(g[0]!.family, g[1]!.family)
  assert.deepEqual(g.map((p) => p.version), ['OC', 'OC Ice', undefined])
  const other = run([make('gpu', 'MSI', { chipset: 'GeForce RTX 5070 Ti', vram: 16 })('VENTUS 3X OC'), make('gpu', 'MSI', { chipset: 'GeForce RTX 5070', vram: 12 })('VENTUS 3X')])
  assert.equal(other[0]!.family, undefined)
})

test('a card family states the fan count when its versions differ in it', () => {
  const swift = make('gpu', 'XFX', { chipset: 'Radeon RX 9060 XT', vram: 16 })
  const list = run([swift('Swift OC Triple Fan Gaming', { cooling: ['3 Fans'] }), swift('Swift OC Gaming', { cooling: ['2 Fans'] })])
  assert.deepEqual(list.map((p) => p.version), ['OC 3 Fans', 'OC 2 Fans'])
})

test('versions of one memory kit are one family: colour and lighting; a different speed, latency or line is not', () => {
  const kit = (speed: number, cl: number) => make('ram', 'Corsair', { type: 'DDR5', capacity: 32, modules: '2 x 16 GB', speed, cl })
  const k = kit(6000, 30)
  const list = run([k('Vengeance Black'), k('Vengeance RGB White'), k('VENGEANCE RGB Black / Gray'), k('Vengeance PC5-48000'), k('Dominator Titanium Black'), kit(6000, 36)('Vengeance White')])
  const [black, rgbWhite, rgbGray, plain, dominator, slower] = list
  assert.ok(black!.family && [rgbWhite, rgbGray, plain].every((p) => p!.family === black!.family))
  assert.equal(black!.familyCore, 'Vengeance')
  // Black is said: black and white kits are both everyday choices.
  assert.deepEqual([black, rgbWhite, rgbGray, plain].map((p) => p!.version), ['Black', 'RGB White', 'RGB Black Gray', 'Standard'])
  assert.equal(dominator!.family, undefined)
  assert.equal(slower!.family, undefined)
  const gskill = make('ram', 'G.SKILL', { type: 'DDR5', capacity: 64, modules: '2 x 32 GB', speed: 6400, cl: 32 })
  const z5 = run([gskill('Trident Z5 RGB Black Matte'), gskill('Trident Z5 RGB Matte White'), gskill('Trident Z5 Royal Silver')])
  assert.deepEqual(z5.map((p) => p.version), ['RGB Matte Black', 'RGB Matte White', undefined])
})

test('versions of one drive are one family: heatsink and PS5 editions; wording that names no version is ignored', () => {
  const drive = make('storage', 'Samsung', { type: 'SSD', capacity: 2000 })
  const list = run([drive('990 PRO'), drive('990 Pro w/Heatsink'), drive('990 PRO with Heatsink'), drive('990 EVO Plus')])
  assert.ok(list[0]!.family && list.slice(0, 3).every((p) => p.family === list[0]!.family))
  assert.deepEqual(list.map((p) => p.version), ['Standard', 'Heatsink', 'Heatsink', undefined])
  const wd = make('storage', 'Western Digital', { type: 'HDD', capacity: 4000 })
  const red = run([wd('WD Red Plus NAS'), wd('Red Plus WD40EFZZ'), wd('Red Pro')])
  assert.equal(red[0]!.family, red[1]!.family)
  assert.equal(red[2]!.family, undefined)
  // Another capacity is another drive.
  const sizes = run([drive('MP600 ELITE'), make('storage', 'Samsung', { type: 'SSD', capacity: 1000 })('MP600 ELITE PS5')])
  assert.equal(sizes[0]!.family, undefined)
})

test('a white card is labelled White when only its title says so, but an ICE card is not white twice', () => {
  const titles = new Map<Any, string>()
  const card = (model: string, title: string) => {
    const p = make('gpu', 'ASUS', { chipset: 'GeForce RTX 5060', vram: 8 })(model)
    titles.set(p, title)
    return p
  }
  const list = [card('DUAL OC', 'ASUS GeForce RTX 5060 DUAL OC 8GB GDDR7 Graphics Card - Black'), card('DUAL OC', 'ASUS GeForce RTX 5060 DUAL OC 8GB GDDR7 Graphics Card - White')]
  assignFamilies(list, (p) => titles.get(p)!)
  assert.deepEqual(list.map((p) => p.version), ['OC', 'OC White'])
  const ice = [card('GAMING OC', 'Gigabyte RX 9070 XT GAMING OC'), card('GAMING OC ICE', 'Gigabyte RX 9070 XT GAMING OC ICE - White')]
  assignFamilies(ice, (p) => titles.get(p)!)
  assert.deepEqual(ice.map((p) => p.version), ['OC', 'OC Ice'])
})

test('a graphene label is no heatsink, and one drive made in two sizes says which', () => {
  const team = make('storage', 'TEAMGROUP', { type: 'SSD', capacity: 1000 })
  const g50 = [team('T-FORCE G50'), team('T-FORCE G50 Graphen-Kühlkörper'), team('T-FORCE G50 Graphene Heatsink'), team('T-FORCE G50 Heatsink')]
  assignFamilies(g50, (p) => p.model)
  assert.deepEqual(g50.map((p) => p.version), ['Standard', 'Standard', 'Standard', 'Heatsink'])
  const p310 = make('storage', 'Crucial', { type: 'SSD', capacity: 2000 })
  const sizes = run([p310('P310', { formFactor: ['M.2-2230'] }), p310('P310', { formFactor: ['M.2-2280'] })])
  assert.deepEqual(sizes.map((p) => p.version), ['M.2-2230', 'M.2-2280'])
})
