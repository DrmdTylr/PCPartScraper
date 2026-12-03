import test from 'node:test'
import assert from 'node:assert/strict'
import { classify, FILTER_SETS, plainText } from './filters.ts'
import type { Category } from './types.ts'

/** Each filter's options joined with " | ", and the numbers read for range filters. */
const place = (category: Category, specs: Record<string, string | number | boolean | null>, ...titles: string[]): Record<string, string | number> => {
  const { choices, numbers } = classify(category, { specs, texts: titles.map(plainText) })
  return { ...Object.fromEntries(Object.entries(choices).map(([k, v]) => [k, v.join(' | ')])), ...numbers }
}

test('every rule only gives one of its own options', () => {
  for (const [category, sets] of Object.entries(FILTER_SETS)) {
    for (const set of sets) if (set.kind !== 'range') assert.equal(new Set(set.options).size, set.options.length, `${category} ${set.key} repeats an option`)
  }
})

test('psu: the catalogue first, then titles', () => {
  assert.deepEqual(place('psu', { wattage: 850 }, 'Lian Li Edge Gold 850 PC Netzteil Schwarz, ATX 3.1 PSU | 80 Plus Gold, modular, 12VHPWR'), {
    brand: 'Lian Li', wattage: 850, efficiency: '80+ Gold', formFactor: 'ATX', fanless: 'No', colour: 'Black',
  })
  assert.equal(place('psu', { wattage: 750 }, 'Tacens Valeo 750W, Vollmodular, 80Plus Silver').modular, 'Full')
  assert.equal(place('psu', { wattage: 750 }, 'ASUS Prime 750W Bronze White Edition (80 PLUS Bronze, Non-modular ATX)').modular, 'Non-Modular')
  assert.equal(place('psu', { wattage: 750 }, 'ASUS Prime 750W Bronze White Edition').colour, 'White')
  assert.equal(place('psu', { wattage: 400 }, 'Seasonic Prime Fanless TX-700').fanless, 'Yes')
  assert.equal(place('psu', { wattage: 400 }, 'Corsair SF750 SFX-L').formFactor, 'SFX-L')
  assert.equal(place('psu', { wattage: 500 }, 'Kolink Core 500W 80 PLUS').efficiency, '80+')
  // The catalogue outranks the title, and keeps its own names.
  assert.equal(place('psu', { wattage: 650, efficiency: '80+ Platinum', modular: 'Semi-Modular' }, 'X 650W 80+ Gold fully modular').efficiency, '80+ Platinum')
  assert.equal(place('psu', { wattage: 650, formFactor: 'ATX/EPS', efficiency: '80+ Standard' }, 'x').formFactor, 'ATX/EPS')
  // Common words that are also makers do not count mid-title.
  assert.equal(place('psu', { wattage: 650 }, 'Antec high power 650W').brand, 'Antec')
})

test('brand: the earliest known name; another maker is misc; never a wattage or a size', () => {
  assert.equal(place('psu', { wattage: 1000 }, '1000W Seasonic Focus GX-1000').brand, 'SeaSonic')
  assert.equal(place('psu', { wattage: 1000 }, '1000W Unknownco Power Supply').brand, undefined)
  assert.equal(place('psu', { wattage: 1000 }, '1000W Unknownco Power Supply').misc, 'Yes')
  assert.equal(place('psu', { wattage: 1000 }, 'Seasonic Focus 1000W').misc, undefined)
  assert.equal(place('ram', {}, '32GB (2x16GB) Corsair Vengeance DDR5 6000').brand, 'Corsair')
  assert.equal(place('motherboard', {}, 'PRO B650-A WIFI').brand, 'MSI')
  assert.equal(place('gpu', {}, 'NVIDIA GeForce RTX 5070 Ti MSI Ventus 3X').brand, 'MSI')
  assert.equal(place('gpu', {}, 'NVIDIA GeForce RTX 5090 Founders Edition').brand, 'NVIDIA')
})

test('cpu: series, architecture, graphics, cooler and memory from the model', () => {
  const x3d = place('cpu', { socket: 'AM5' }, 'AMD Ryzensets 7 7800X3D Processor (8 cores/16 threads, 120W TDP, AM5 Socket, no cooler)')
  assert.deepEqual([x3d.brand, x3d.series, x3d.microarchitecture, x3d.igpu, x3d.cooler, x3d.memoryType, x3d.cores, x3d.tdp],
    ['AMD', 'Ryzen 7 7000', 'Zen 4', 'AMD Radeon Graphics', 'No', 'DDR5', 8, 120])
  const intel = place('cpu', { socket: 'LGA 1700' }, 'Intel Core i5-14600KF 3.5GHz Processor')
  assert.deepEqual([intel.series, intel.microarchitecture, intel.igpu, intel.cooler, intel.memoryType],
    ['Core i5 14th Gen', 'Raptor Lake Refresh', 'None', 'No', 'DDR5 | DDR4'])
  assert.equal(place('cpu', {}, 'Intel Core i5-13400').igpu, 'Intel UHD Graphics 730')
  assert.equal(place('cpu', {}, 'Intel Core i7-12700K').igpu, 'Intel UHD Graphics 770')
  assert.equal(place('cpu', {}, 'Intel Core Ultra 7 265K').series, 'Core Ultra 7 200')
  assert.equal(place('cpu', {}, 'Intel Core Ultra 7 265K').microarchitecture, 'Arrow Lake')
  assert.equal(place('cpu', {}, 'AMD Ryzen 5 5600X').igpu, 'None')
  assert.equal(place('cpu', {}, 'AMD Ryzen 5 5600G').igpu, 'AMD Radeon Vega')
  assert.equal(place('cpu', {}, 'AMD Ryzen 7 8700G').igpu, 'AMD Radeon 780M')
  assert.equal(place('cpu', {}, 'AMD Ryzen 5 8400F').igpu, 'None')
  assert.equal(place('cpu', {}, 'AMD Ryzen 3 3200G').microarchitecture, 'Zen+')
  // The catalogue's many spellings become one option.
  assert.equal(place('cpu', { igpu: 'Intel UHD 770' }, 'x').igpu, 'Intel UHD Graphics 770')
  assert.equal(place('cpu', { igpu: '0' }, 'x').igpu, undefined)
  assert.equal(place('cpu', { microarchitecture: '2x Zen 4 , 4x Zen 4c' }, 'x').microarchitecture, 'Zen 4')
  assert.equal(place('cpu', { socket: 'LGA1700' }, 'x').socket, 'LGA 1700')
  // The catalogue's numbers outrank the title's.
  assert.equal(place('cpu', { cores: 16 }, 'AMD Ryzen 9 8 cores').cores, 16)
})

test("motherboard: the owner's makers, WiFi version, size, colours and catalogue features", () => {
  assert.equal(place('motherboard', {}, 'Colorful CVN B760M Frozen').brand, 'Colorful')
  assert.equal(place('motherboard', {}, 'Raspberry Pi board').misc, 'Yes')
  assert.equal(place('motherboard', { socket: 'AM5' }, 'x').memoryType, 'DDR5')
  assert.equal(place('motherboard', { socket: 'LGA 1700' }, 'MSI PRO B760M-A DDR4').memoryType, 'DDR4')
  assert.equal(place('motherboard', {}, 'MSI PRO B650M-A WIFI').formFactor, 'Micro ATX')
  assert.equal(place('motherboard', { wireless: 'Wifi 6E Bluetooth 5.3' }, 'x').wifi, 'Wi-Fi 6E')
  assert.equal(place('motherboard', { wireless: 'None' }, 'x').wifi, 'None')
  assert.equal(place('motherboard', { chipset: 'X870E' }, 'ASUS ROG STRIX X870E-E GAMING WIFI').wifi, 'Wi-Fi 7')
  assert.equal(place('motherboard', {}, 'GIGABYTE B650 AORUS ELITE AX').wifi, 'Wi-Fi, version not stated')
  assert.equal(place('motherboard', {}, 'ASUS PRIME B650M-A II').wifi, 'None')
  assert.equal(place('motherboard', { color: 'Black / Grey', lighting: true }, 'x').colour, 'Black | Grey | RGB')
  assert.equal(place('motherboard', { formFactor: 'Mini-ITX' }, 'x').memorySlots, 2)
  assert.deepEqual([place('motherboard', { flashback: true, clearCmos: false }, 'x').flashback, place('motherboard', { flashback: true, clearCmos: false }, 'x').clearCmos], ['Yes', 'No'])
})

test('ram: the catalogue first, then titles; unlisted values make the kit misc', () => {
  assert.deepEqual(place('ram', { type: 'DDR5', capacity: 32, speed: 6000, cl: 30, modules: '2 x 16 GB', color: 'Black', rgb: true, ecc: false,
    registered: 'Unbuffered', formFactor: '288-pin DIMM', height: 44, heatSpreader: true }, 'g.skill trident z5 rgb'), {
    brand: 'G.SKILL', type: 'DDR5', capacity: '32 GB', sticks: '2', speed: 6000, colour: 'Black | RGB', rgb: 'Yes', cl: 30,
    formFactor: '288-pin DIMM', height: 44, ecc: 'Non-ECC', registered: 'Unbuffered', heatSpreader: 'Yes',
  })
  // A shop listing: desktop, unbuffered and non-ECC unless the title says otherwise.
  const listing = place('ram', { type: 'DDR4', capacity: 16 }, 'Kingston FURY Beast 16GB (2x8GB) DDR4 3200MHz CL16 White')
  assert.deepEqual([listing.brand, listing.sticks, listing.speed, listing.cl, listing.colour, listing.rgb, listing.formFactor, listing.ecc, listing.registered],
    ['Kingston', '2', 3200, 16, 'White', 'No', '288-pin DIMM', 'Non-ECC', 'Unbuffered'])
  assert.equal(place('ram', {}, 'VENGEANCE RGB PRO 32GB (2x16GB) DDR4 3600 CL18 Black').brand, 'Corsair')
  assert.equal(place('ram', { capacity: 40 }, 'kingston x').misc, 'Yes')
  assert.equal(place('ram', { capacity: 32 }, 'integral 32gb ddr5').misc, 'Yes')
  assert.equal(place('ram', { capacity: 32 }, 'kingston 32gb ddr5').misc, undefined)
})

test('gpu: maker and memory type from Amazon-style titles', () => {
  for (const t of ['GeForce RTX 5070 12G GAMING TRIO OC', 'GeForce RTX 3050 VENTUS 2X E 6G OC', 'GeForce RTX 3050 LP E 6G OC',
    'GeForce RTX 5050 8G GAMING OC', 'GeForce RTX 5080 16G INSPIRE 3X OC BLACK']) assert.equal(place('gpu', {}, t).brand, 'MSI', t)
  assert.equal(place('gpu', {}, 'GIGABYTE GeForce RTX 5050 GAMING OC 8G').brand, 'Gigabyte')
  assert.equal(place('gpu', {}, 'NVIDIA GeForce RTX 5060 DUAL OC 8GB GDDR7').brand, 'ASUS')
  assert.equal(place('gpu', {}, 'Palit GeForce RTX 4060 Dual OC 8GB').brand, 'Palit')
  assert.equal(place('gpu', {}, 'Intel Arc A750 8GB Graphics Card').brand, 'Intel')
  assert.equal(place('gpu', {}, 'ASUS DUAL RX7600 EVO OC, 8GB DDR6, HDMI').vramType, 'GDDR6')
  assert.equal(place('gpu', {}, 'ASUS DUAL RTX5070 OC, 12GB DDR7').vramType, 'GDDR7')
  assert.equal(place('gpu', { vramType: 'GDDR1' }, 'ASUS GeForce RTX 5060 Ti 8GB GDDR16').vramType, undefined)
  assert.equal(place('gpu', { vramType: 'GDDR1' }, 'ASUS GeForce RTX 5060 Ti 8GB GDDR16').misc, undefined)
})

test('gpu: the catalogue first, then titles; unlisted values make the card misc', () => {
  assert.deepEqual(place('gpu', { chipset: 'GeForce RTX 5070 Ti', maker: 'NVIDIA', vram: 16, vramType: 'GDDR7', interface: 'PCIe 5.0 x16',
    cooling: '3 Fans', color: 'Black / Grey', tdp: 300, length: 304 }, 'msi geforce rtx 5070 ti ventus 3x oc'), {
    maker: 'NVIDIA', brand: 'MSI', colour: 'Black | Grey', chipset: 'GeForce RTX 5070 Ti', vram: 16, tdp: 300, length: 304,
    vramType: 'GDDR7', interface: 'PCIe 5.0 x16', cooling: '3 Fans',
  })
  const fromTitle = place('gpu', {}, 'ASUS Dual GeForce RTX 4060 8GB GDDR6 White Edition, PCIe 4.0 x8, 227 mm, ARGB')
  assert.deepEqual([fromTitle.cooling, fromTitle.interface, fromTitle.vramType, fromTitle.length, fromTitle.colour], ['2 Fans', 'PCIe 4.0 x8', 'GDDR6', 227, 'White | RGB'])
  assert.equal(place('gpu', {}, 'Palit RTX 5080 GamingPro triple fan').cooling, '3 Fans')
  // An old chip or an unknown maker is kept out of the lists and marks the card misc; an unknown value does not.
  assert.equal(place('gpu', { chipset: 'GeForce GTX 1650' }, 'zotac gtx 1650').misc, 'Yes')
  assert.equal(place('gpu', { chipset: 'GeForce RTX 4070' }, 'unknownco rtx 4070').misc, 'Yes')
  assert.equal(place('gpu', { chipset: 'GeForce RTX 4070' }, 'zotac rtx 4070').misc, undefined)
  assert.equal(place('gpu', { color: 'Rgb / White' }, 'x').colour, 'RGB | White')
})

test('storage: "SATA 3.0 Gb/s" in the catalogue is SATA III', () => {
  assert.equal(place('storage', { interface: 'SATA 3.0 Gb/s' }, 'Western Digital WD Blue 6TB HDD').interface, 'SATA 6.0 Gb/s')
})

test('storage: the owner\'s makers with their spellings merged; old connections are misc', () => {
  assert.equal(place('storage', {}, 'WD_BLACK SN850X 2TB').brand, 'Western Digital')
  assert.equal(place('storage', {}, 'HGST Ultrastar He10 10TB').brand, 'Hitachi')
  assert.equal(place('storage', {}, 'Kingston Technology NV3 1TB').brand, 'Kingston')
  assert.equal(place('storage', {}, 'Fikwot FX991 1TB').misc, 'Yes')
  const ssd = place('storage', { type: 'SSD', capacity: 2000, formFactor: 'M.2-2280', interface: 'M.2 PCIe 5.0 x4', nvme: true }, 'Samsung 9100 PRO 2TB')
  assert.deepEqual([ssd.type, ssd.capacity, ssd.formFactor, ssd.interface, ssd.nvme, ssd.misc], ['SSD', 2000, 'M.2-2280', 'M.2 PCIe 5.0 x4', 'Yes', undefined])
  assert.equal(place('storage', { type: 'HDD', interface: 'PATA 100' }, 'Seagate Barracuda 500GB').misc, 'Yes')
  assert.equal(place('storage', { capacity: 6 }, 'Seagate 6TB').capacity, 6000)
})

test('motherboard chipset: catalogue spellings are joined; titles fill gaps; other chipsets are misc', () => {
  assert.equal(place('motherboard', { chipset: 'B650A' }, 'asus b650').chipset, 'B650')
  assert.equal(place('motherboard', { chipset: 'AMD X870E' }, 'asus x870e').chipset, 'X870E')
  assert.equal(place('motherboard', {}, 'msi mag b850 tomahawk wifi').chipset, 'B850')
  assert.equal(place('motherboard', { chipset: 'TRX50' }, 'asus pro ws trx50').misc, 'Yes')
  // A catalogue typo gives way to the name.
  assert.equal(place('motherboard', { chipset: 'B76' }, 'ASUS PRIME B760M-K D4').chipset, 'B760')
  assert.equal(place('motherboard', { chipset: 'B76' }, 'ASUS PRIME B760M-K D4').misc, undefined)
})

test('motherboard maker from Amazon titles that leave it out', () => {
  assert.equal(place('motherboard', {}, 'B860 GAMING PLUS WIFI').brand, 'MSI')
  assert.equal(place('motherboard', {}, 'Z790 GAMING PLUS WIFI').brand, 'MSI')
  assert.equal(place('motherboard', {}, 'Z890 GAMING WIFI').brand, 'MSI')
  assert.equal(place('motherboard', {}, 'AMD B850 Micro-ATX motherboard, Wi-Fi 7, DisplayPort, HDMI, Aura Sync').brand, 'ASUS')
  assert.equal(place('motherboard', {}, 'GIGABYTE B650 GAMING X AX').brand, 'Gigabyte')
})

test('psu: fanless only when the name or a title says so; the catalogue also marks supplies whose fan stops at low load', () => {
  assert.equal(place('psu', { wattage: 1200, fanless: true }, 'be quiet! DARK POWER 14 1200W').fanless, 'No')
  assert.equal(place('psu', { wattage: 700, fanless: true }, 'SeaSonic PRIME Fanless Black 700W').fanless, 'Yes')
  assert.equal(place('psu', { wattage: 500 }, 'FSP Group ZEN 500W passiv gekühlt').fanless, 'Yes')
})

test('psu: 80 Plus White is plain 80+', () => {
  assert.equal(place('psu', { wattage: 500 }, 'DeepCool PF500 500W Non Modular 80 PLUS White Power Supply').efficiency, '80+')
  assert.equal(place('psu', { wattage: 450, efficiency: '80+ White' }, 'VS450').efficiency, '80+')
  assert.ok(!FILTER_SETS.psu.some((s) => s.kind !== 'range' && s.options.includes('80+ White')))
})

test('a misc part says why: the filter, and the value that is not one of its options', () => {
  const why = (category: Category, specs: Record<string, string | number | boolean | null>, title: string) => classify(category, { specs, texts: [plainText(title)] }).why
  assert.deepEqual(why('psu', { wattage: 1000 }, '1000W Unknownco Power Supply'), ['Manufacturer: not on the list or not recognised'])
  assert.deepEqual(why('motherboard', { chipset: 'B76' }, 'ASUS PRIME board'), ['Chipset: "B76" is not one of the options'])
  assert.deepEqual(why('psu', { wattage: 1000 }, 'Seasonic Focus 1000W'), [])
})
