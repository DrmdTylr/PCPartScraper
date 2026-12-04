// Rows are worded as the shops word them (labels from real pages), with invented values.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readShopSpecs, splitBarcodes, titleExtras } from './shop-specs.ts'

test('a CPU page in English: cores, threads, clocks, TDP, graphics, cooler, packaging and model', () => {
  const r = readShopSpecs('cpu', {
    'CPU Type': 'AMD Ryzen™ 5', 'CPU Model': '5600Q', Socket: 'AM4', Architecture: 'Zen 3', 'No. of Cores': '6 Core', 'No. of Threads': '12',
    'Clock Speed': '3.1 GHz', 'Turbo Speed': '4.5 GHz', 'Turbo Speed (On 1 Core)': '4.6 GHz', 'ECC Memory Support': 'No',
    'Features Integrated Graphics': 'No', TDP: '65W', 'Heatsink/Cooler Included?': 'Wraith Stealth Active Fan Air Cooler', 'Package Type': 'Retail',
    GTIN: '730143315289',
  })
  assert.deepEqual(r.specs, {
    line: 'Ryzen 5', socket: 'AM4', microarchitecture: 'Zen 3', cores: 6, threads: 12, baseClock: 3.1, boostClock: 4.5, ecc: false,
    igpu: 'None', tdp: 65, cooler: true, packaging: 'Boxed', smt: true,
  })
  assert.equal(r.model, '5600Q')
  assert.deepEqual(r.barcodes, ['00730143315289'])
})

test('a CPU page in German: cache levels in one row, no cooler, boxed note', () => {
  const r = readShopSpecs('cpu', {
    'CPU-Typ': 'Ryzen 7', Sockel: 'AM5', Cache: 'Level 1: 512 KB, Level 2: 8192 KB, Level 3: 32768 KB',
    'Lüfter': 'Kein Lüfter im Lieferumfang enthalten', 'Stromverbrauch (TDP)': '105 Watt', Hinweis: 'Boxed-Version ohne Kühler',
  })
  assert.deepEqual(r.specs, { line: 'Ryzen 7', socket: 'AM5', l2: 8, l3: 32, cooler: false, tdp: 105, packaging: 'Boxed' })
})

test("Amazon's CPU rows: a line is not a model, and the overview's first answer stands", () => {
  const r = readShopSpecs('cpu', {
    'CPU model': 'Athlon', 'CPU socket': 'Socket AM4', 'Secondary cache': '1 MB', Wattage: '35 watts',
    'Processor Number of Concurrent Threads': '4', 'Processor Core Count': '2', 'Processor Socket': 'Socket AM5',
  })
  assert.deepEqual(r.specs, { line: 'Athlon', socket: 'AM4', l2: 1, tdp: 35, threads: 4, cores: 2, smt: true })
  assert.equal(r.model, undefined)
})

test('a graphics card page: chip, memory, bus, outputs, slots, length, cooling, colour and variant', () => {
  const de = readShopSpecs('gpu', {
    'GPU-Serienname': 'NVIDIA GeForce RTX 5080', 'GPU-Speichergröße': '16GB', 'GPU-Speichertyp': 'GDDR7',
    'GPU-Speicherschnittstelle (Bit)': '256', 'Displayanschlüsse': 'Display Port (3x), HDMI (1x)',
    'benötigte Erweiterungssteckplätze': '2 Slots', Modellvariante: 'Workstation Edition',
  })
  assert.deepEqual(de.specs, { chipset: 'GeForce RTX 5080', vram: 16, vramType: 'GDDR7', bus: 256, displayPort: 3, hdmi: 1, slots: 2, maker: 'NVIDIA' })
  assert.equal(de.variant, 'Workstation Edition')
  const en = readShopSpecs('gpu', {
    'Primary Colour': 'Black', 'Length / Depth': '30.5cm', 'GPU Model': 'AMD Radeon RX 9070 XT', 'Interface Type': 'PCI-E 5.0',
    'Cooling type': 'Tri Fan', 'Boost Clock': '2.97 GHz', 'Memory bus': '192bit',
  })
  assert.deepEqual(en.specs, {
    color: 'Black', length: 305, chipset: 'Radeon RX 9070 XT', interface: 'PCIe 5.0 x16', cooling: '3 Fans', boostClock: 2970, bus: 192, maker: 'AMD',
  })
})

test('supplies, memory, drives and boards read their own rows', () => {
  assert.deepEqual(readShopSpecs('psu', { Leistung: '850 Watt', Effizienz: '80 PLUS Gold', Kabelmanagement: 'Vollmodular', Formfaktor: 'ATX 3.1' }).specs,
    { wattage: 850, efficiency: '80+ Gold', modular: 'Full', formFactor: 'ATX' })
  assert.deepEqual(readShopSpecs('ram', { 'Memory Type': 'DDR5', Capacity: '32GB (2 x 16GB)', Kit: '2 x 16GB', Speed: '6000MHz', 'CAS Latency': 'CL30', Height: '44 mm' }).specs,
    { type: 'DDR5', capacity: 32, modules: '2 x 16 GB', speed: 6000, cl: 30, height: 44 })
  assert.deepEqual(readShopSpecs('storage', { Capacity: '2TB', 'Form Factor': 'M.2 2280', Interface: 'PCIe Gen 4.0 x4 NVMe', 'Rotational Speed': '7,200 RPM' }).specs,
    { capacity: 2000, formFactor: 'M.2-2280', interface: 'M.2 PCIe 4.0 x4', rpm: 7200 })
  assert.deepEqual(readShopSpecs('motherboard', { Chipsatz: 'AMD B850', Formfaktor: 'Micro-ATX', 'Memory Slots': '4', LAN: '2.5 Gbit/s', WLAN: 'Wi-Fi 7' }).specs,
    { chipset: 'B850', formFactor: 'Micro ATX', memorySlots: 4, ethernet: '2.5 Gb/s', wireless: 'Wi-Fi 7' })
})

test('values that make no sense for the field are dropped', () => {
  assert.deepEqual(readShopSpecs('gpu', { 'Memory bus': '200bit', Slots: '12', 'Graphics Card Memory': '512MB', Length: '12 inch' }).specs, {})
  assert.deepEqual(readShopSpecs('cpu', { 'No. of Cores': 'many', Socket: 'Socket 7' }).specs, {})
})

test('titles give cores, threads, both clocks and TDP', () => {
  assert.deepEqual(titleExtras('cpu', 'AMD Ryzen 5 5600Q 6 Core 12 Thread 3.1GHz 4.5GHz Turbo AM4 65W CPU'),
    { cores: 6, threads: 12, baseClock: 3.1, boostClock: 4.5, tdp: 65 })
  assert.deepEqual(titleExtras('cpu', 'AMD AM4 Athlon X4 950 Prozessor (3,80GHz, 4 x Core, 2MB, 65W)'), { cores: 4, tdp: 65 })
  assert.deepEqual(titleExtras('gpu', 'Card 12GB 200W'), {})
})

test('barcodes split into 12-digit UPCs and 13-digit EANs', () => {
  assert.deepEqual(splitBarcodes(['00810152850206', '05056636425774', '05056636425774', '14711081722912']),
    { ean: ['5056636425774'], upc: ['810152850206'] })
})

test("rows that look alike but say something else: a bare socket number, Amazon.de's junk wattage, peak power, mixed clocks, a board name as edition", () => {
  assert.deepEqual(readShopSpecs('cpu', {
    'CPU Socket': '1851', Wattzahl: '3600', 'max. Stromverbrauch (TDP)': '253 Watt', 'CPU-Taktfrequenz': '3.2, 3.7 GHz',
    Prozessortyp: 'AMD Ryzen 9 5950Q', 'Cooling Method': 'None (without cooler)',
  }).specs, { socket: 'LGA 1851', line: 'Ryzen 9', cooler: false })
  const board = readShopSpecs('motherboard', {
    Edition: 'B650M AORUS ELITE AX', 'CPU Socket': '1700', 'Memory Type (ECC)': 'ECC/Non-ECC', 'SATA 6G (internal)': '4',
    'PCIe x16 slots (total)': '2', 'Network Interface Type': '802.11ax Wi-Fi Wired 2.5 Gigabit LAN (10/100/1000/2500)', 'Max. Memory Capacity': '128GB (4x32GB)',
  })
  assert.equal(board.variant, undefined)
  assert.deepEqual(board.specs, { socket: 'LGA 1700', ecc: true, sata: 4, pcieX16: 2, ethernet: '2.5 Gb/s', wifi: true, memoryMax: 128 })
  assert.deepEqual(readShopSpecs('psu', { Effizienzklasse: '80PLUS Standard', Verkabelung: 'Halbmodulare' }).specs, { efficiency: '80+', modular: 'Semi-Modular' })
  assert.deepEqual(readShopSpecs('psu', { Verkabelung: 'Feste Kabel' }).specs, { modular: 'Non-Modular' })
  assert.deepEqual(readShopSpecs('ram', { 'Data integrity check': 'Non-ECC', 'Registered/Buffered': 'Unbuffered', 'Form Factor': 'DIMM 288-pin' }).specs,
    { ecc: false, registered: 'Unbuffered', formFactor: '288-pin DIMM' })
})

test("Paradigit's rows: a drive's size in inches is its form factor, not its capacity; a card's depth is its length", () => {
  assert.deepEqual(readShopSpecs('storage', {
    'Hard disk capacity': '2 TB', 'Hard disk size': '2.5"', 'Hard drive speed': '5400 RPM', Interface: 'Serial ATA III', 'Storage media type': 'HDD, Internal HDD',
  }).specs, { capacity: 2000, formFactor: '2.5"', rpm: 5400, interface: 'SATA 6.0 Gb/s', type: 'HDD' })
  assert.equal(readShopSpecs('storage', { 'Hard disk size': '4 TB' }).specs.capacity, 4000)
  const card = readShopSpecs('gpu', {
    'Graphics processor': 'GeForce RTX 3060', 'Graphics adapter memory': '12 GB', 'Graphics adapter memory type': 'GDDR6', Depth: '200 mm',
    'Number of slots': '2', 'Number of fan(s)': '2 fan(s)', 'Processor clock speed (Boost)': '1837 MHz, 1867 MHz', 'Supplementary power connectors': '1x 8-pin',
  }).specs
  assert.deepEqual([card.chipset, card.vram, card.vramType, card.length, card.slots, card.cooling, card.boostClock, card.power],
    ['GeForce RTX 3060', 12, 'GDDR6', 200, 2, '2 Fans', 1837, '1x 8-pin'])
})

test("AWD-IT's rows: socket type, CPU clocks and GPU core clock", () => {
  assert.deepEqual(readShopSpecs('cpu', { 'Socket Type': 'Socket AM4', 'CPU Base Clock': '3.4GHz', 'CPU Boost Clock': '4.9GHz' }).specs,
    { socket: 'AM4', baseClock: 3.4, boostClock: 4.9 })
  assert.equal(readShopSpecs('gpu', { 'GPU Core Clock': '954 MHz' }).specs.baseClock, 954)
})
