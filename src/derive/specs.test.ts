import test from 'node:test'
import assert from 'node:assert/strict'
import { brandOf, flattenSpecs, inScope, titleSpecs } from './specs.ts'
import type { Category } from '../shared/types.ts'

const has = (category: Category, title: string, expected: Record<string, unknown>) =>
  test(`${category}: ${title}`, () => {
    const specs = titleSpecs(category, title)
    for (const [k, v] of Object.entries(expected)) assert.equal(specs[k] ?? null, v, k)
  })

has('cpu', 'Intel® Core™ i7-12700F, Prozessor Boxed-Version', { line: 'Core i7', socket: 'LGA 1700', packaging: 'Boxed' })
has('cpu', 'AMD Ryzen 7 9800X3D Eight Core 5.20GHz (Socket AM5) Processor - Retail', { line: 'Ryzen 7', socket: 'AM5', cores: 8 })
has('cpu', 'AMD Ryzen 5 5600X Tray', { socket: 'AM4', packaging: 'Tray' })
has('cpu', 'Intel Core Ultra 9 285K, Prozessor', { line: 'Core Ultra 9', socket: 'LGA 1851', packaging: null })
has('cpu', 'AMD Ryzen Threadripper 9980X', { socket: null })
has('cpu', 'Intel Core i9-10900K', { socket: null })
has('motherboard', 'MSI MAG B850 TOMAHAWK MAX WIFI (Socket AM5) DDR5 ATX Motherboard', { chipset: 'B850', socket: 'AM5', memoryType: 'DDR5', formFactor: 'ATX', wifi: true })
has('motherboard', 'ASUS PRIME B760M-A D4', { chipset: 'B760', socket: 'LGA 1700', memoryType: 'DDR4', formFactor: 'Micro ATX' })
has('motherboard', 'Gigabyte X870I AORUS PRO ICE Mini ITX', { chipset: 'X870', formFactor: 'Mini-ITX' })
has('motherboard', 'ASRock X870E Taichi', { chipset: 'X870E', formFactor: null })
has('motherboard', 'ASUS ROG STRIX X870E-E GAMING WIFI', { chipset: 'X870E', wifi: true })
has('ram', 'Corsair DIMM 32 GB DDR5-6000 (2x 16 GB) Dual-Kit, CMH32, Vengeance RGB', { type: 'DDR5', capacity: 32, speed: 6000, modules: '2 x 16 GB', rgb: true })
has('ram', 'Kingston 16GB (1x16GB) DDR4 C16 3200MHz', { type: 'DDR4', capacity: 16, speed: 3200, cl: 16 })
has('storage', 'Samsung 990 PRO 2 TB, SSD PCIe 4.0 x4, NVMe 2.0, M.2 2280', { type: 'SSD', capacity: 2000, formFactor: 'M.2-2280', interface: 'M.2 PCIe 4.0 x4', nvme: true })
has('storage', 'WD Red Plus 4 TB Festplatte SATA 6 Gb/s, 3,5", 5400RPM', { type: 'HDD', capacity: 4000, formFactor: '3.5"', rpm: 5400, interface: 'SATA 6.0 Gb/s' })
has('gpu', 'MSI GeForce RTX 5070 Ti 16G VENTUS 3X OC, GDDR7', { chipset: 'GeForce RTX 5070 Ti', vram: 16, vramType: 'GDDR7', maker: 'NVIDIA' })
has('gpu', 'XFX Swift 9060 XT Gaming OC 16GB', { chipset: 'Radeon RX 9060 XT', maker: 'AMD' })
has('gpu', 'ASRock Intel® Arc B580 Challenger 12GB OC', { chipset: 'Arc B580', maker: 'Intel', vram: 12 })
has('gpu', 'Gigabyte RTX4070SUPER WINDFORCE', { chipset: 'GeForce RTX 4070 SUPER' })
has('storage', 'Synology HAT3310-16T, Festplatte SATA 6 Gb/s, 3,5"', { capacity: 16000 })
has('storage', 'WD Purple 3.5" SATA 6Gb/s 3TB 5400rpm HDD', { capacity: 3000 })
has('storage', 'Western Digital WD Red Plus 2To SATA 6Gb/s HDD', { capacity: 2000 })
has('psu', 'Seasonic Core GX-650-V2 650W ATX 3.1 80 Plus Gold Modular', { wattage: 650, efficiency: '80+ Gold' })
has('psu', 'be quiet! System Power, 450 Watt', { wattage: 450, efficiency: null })
// A white supply is not an 80+ White one: the grade is the word after "80 Plus", and White counts only there.
has('psu', 'MSI MAG A850GL PCIE5 WHITE - 850W 80 Plus Gold Netzteil', { wattage: 850, efficiency: '80+ Gold' })
has('psu', '1000W Thermaltake Dockpower FI Snow PSU, White, Fully Modular, 80PLUS Gold, Single Rail', { efficiency: '80+ Gold' })
has('psu', 'Seasonic CORE GX White ATX3.1, Gold 850W, 80 Plus certified', { efficiency: '80+ Gold' })
// "80 Plus White" is the plain 80 Plus rating, not a grade of its own.
has('psu', 'MSI MAG A600DN 600W 80 Plus White', { efficiency: '80+' })
has('psu', 'MSI MAG A650BNL White 650W 80+ Bronze', { efficiency: '80+ Bronze' })

for (const [category, title, expected] of [
  ['cpu', 'AMD Ryzen 5 7600 Boxed', true], ['cpu', 'AMD EPYC 9554 Tray', false], ['cpu', 'AMD Ryzen Threadripper 7960X', false],
  ['cpu', 'Intel Core i9-10900K', false],
  ['cpu', 'AMD Ryzen 7 2700X', false], ['cpu', 'AMD Ryzen 5 1500X 3,5GHz 16MB L3 Prozessor (AMD Ryzen 5, 3,5GHz, AM4, PC, 14nm, 1500x)', false],
  ['cpu', 'AMD Ryzen 3 1200 3.1GHz Prozessor', false], ['cpu', 'AMD Ryzen 5 3600', true], ['cpu', 'AMD Ryzen 5 5600X', true],
  ['motherboard', 'ASUS B650-PLUS', true], ['motherboard', 'ASUS Pro WS TRX50-SAGE', false], ['motherboard', 'Raspberry Pi 5', false],
  ['gpu', 'Palit RTX 5060', true], ['gpu', 'MSI GeForce RTX 3060 Ventus 2X 12G', true], ['gpu', 'Sapphire Pulse Radeon RX 6600 8GB', true], ['gpu', 'ASUS GeForce GTX 1650 4GB', false],
  ['gpu', 'Palit GeForce RTX 4060 Dual 8GB', true], ['gpu', 'Sapphire Pulse Radeon RX 7600 8GB', true], ['gpu', 'Intel Arc B580 Limited Edition', true], ['gpu', 'NVIDIA RTX 4000 Ada 20GB', false], ['gpu', 'ASUS GT 710', false], ['gpu', 'Riser cable RTX 5090', false],
  ['storage', '3.84TB Phison Pascari X200P NVMe SSD, U.2 (15mm), PCIe 5.0 (x4)', false],
  ['storage', '3.84TB Phison Pascari X201P EDSFF SSD, E3.S, PCIe 5.0', false],
  ['storage', 'WD Ultrastar DC HC570 22TB, Festplatte SATA 6 Gb/s, 3,5", SE', false],
  ['storage', 'StarTech.com PEX4SFF8639 U.2 to PCIe Adapter, 2.5" U.2 SFF-8639 NVMe SSD', false],
  ['storage', 'Samsung 990 PRO 2TB M.2 2280 NVMe PCIe 4.0', true],
  ['psu', 'Verbessertes 180W TFX PC-Netzteil HK280-72PP Kompatibel mit Lenovo M410', false],
  ['psu', 'S-Union 240W Power Supply Unit PSU for DELL Optiplex 390', false],
  ['psu', 'GIGABYTE P650G PCIE 5.1 Netzteil, 650W, 80 Plus Silver, kompatibel mit ATX 3.1', true],
  ['gpu', 'SOYO GeForce RTX 3050 GDDR6 6GB Low Profile', false], ['gpu', 'Khadas Mind Graphics GeForce RTX 4060 Ti Desktop GPU 8GB GDDR6', false],
  ['ram', 'Corsair 32GB DDR5 6000', true], ['ram', 'Crucial 8GB DDR3', false], ['ram', 'RAM cooler', false],
  ['ram', 'V-Color OC R-DIMM EXPO 768GB (8x96GB) DDR5 5600MHz Octa-Channel Workstation Memory', false],
  ['ram', 'Kingston Server Premier 32GB DDR5 RDIMM ECC Reg', false],
  ['storage', 'Samsung 990 2TB', true], ['storage', 'AXAGON SATA 6G 2.5" External Hard Drive enclosure', false],
  ['storage', 'Samsung T7 Portable SSD 2TB', false], ['storage', 'Synology DiskStation DS925+ 4-Bay Desktop NAS 4GB DDR4 Diskless', false],
  ['storage', 'OWC Express 4M2, 4 x NVMe M.2 SSD Slots, 40 Gb/s USB4 Interface', false], ['storage', 'WD Red Plus 4TB NAS Hard Drive', true], ['storage', 'Seagate Exos 20 TB SAS 12 Gb/s', false],
  ['psu', 'Corsair RM850x 850W', true], ['psu', 'CableMod kit', false], ['psu', 'Inter-Tech Mini-ITX PSU 160W, Adapter ohne Netzteil', false],
  ['gpu', 'Powercolor Radeon RX 7900 XTX Red Devil Switchable Back Plate', false],
  // Sold under power supplies by real shops (03 Dec), but not one.
  ['psu', 'CORSAIR Elite Premium PSU Cable, 8-pin to 12V-2x6 600W, Type-4, Individually Sleeved, Black', false],
  ['psu', 'CORSAIR Elite Premium PSU Universal PCIe Cable, 12V-2x6 600W, Two-Tone Connector, Individually Sleeved, Black', false],
  ['psu', 'Akasa G-Nexus P16, 90 Degree 12VHPWR Adapter, 12+4-Pin Male to 12+4-Pin Female, upto 600W of Power', false],
  ['psu', '620mm Xclio 6-pin to PCIE 8-pin (6+2) Power Supply Cable, Male to Male, 18AWG, 150W Power Delivery', false],
  ['psu', '2m Tower Mains Extension Lead, Black, 4x UK Outlets, Switched, Surge Protected, 3120W / 13A', false],
  ['psu', '1500VA APC SMT1500IC Line-Interactive Smart-UPS, 8x IEC Outputs, 1000W, 98.7% Efficiency', false],
  ['psu', '12V 50A 600W DC Switching Power supply Adapter PSU AC-DC 12Volt Industrial Transformer', false],
  ['psu', 'KFD 54V 3.9A 210W Power Supply for Ubiquiti Networks Flex 2.5G PoE Switch', false],
  ['psu', 'Conceptronic 100W GaN USB-PD-Ladegerät, integriertes USB-C-Kabel', false],
  // Supplies that mention their cables are still supplies.
  ['psu', 'CORSAIR CX (2026) 650 Watt ATX 3.1 Power Supply with 12v-2x6 Cable – Black', true],
  ['psu', 'Corsair RM1000e ThermalProtect 1000W Platinum, PC-Netzteil schwarz, ThermalProtect 12V-2x6-Kabel, Kabel-Management', true],
  ['psu', 'GameMax 750W Rampage Power Supply (No Power Cable inc.), Semi-Modular, 80 Plus Bronze', true],
  ['psu', 'Mars Gaming MPB850PSI, Vollmodulares ATX-Netzteil 850W, 80Plus Gold, DC-DC und SMD', true],
  ['psu', 'EVGA Supernova 1000 GT, 80 Plus Gold 1000W, Fully Modular, Includes Power ON Self Tester', true],
  ['cpu', 'Thermalright AM5 CPU Contact Frame V2', false],
  ['cpu', 'Scythe Mugen 6 Dual Fan Black Edition CPU Air Cooler, Intel LGA1700, AMD AM5, AM4 Support', false],
  ['cpu', '20PCS Computer CPU Case Tray Packaging Clamshell for Intel LGA1700 i3 i5 i7 i9 CPU Protector Cover', false],
  ['cpu', 'AMD Ryzensets 7 7800X3D Processor (8 cores/16 threads, 120W TDP, AM5 Socket', true],
  ['cpu', 'AMD Ryzen 5 5600 processor (6 Cores/12 Threads, AM4 Socket, wraith stealth cooler)', true],
] as const) {
  test(`scope ${category}: ${title} is ${expected}`, () => assert.equal(inScope(category, title, titleSpecs(category, title)), expected))
}

test('catalogue specs use the same names and drop unknown zeros', () => {
  const gpu = flattenSpecs({
    id: 'a', category: 'gpu', name: 'MSI RTX 3080', brand: 'MSI', mpns: [], eans: [], shopIds: {},
    specs: {
      chipset: 'GeForce RTX 3080 10 GB', chipset_manufacturer: 'NVIDIA', memory: 10, memory_type: 'GDDR6X', memory_bus: 0, tdp: 320,
      color: ['BLACK'], video_outputs: { hdmi_2_1: 1, displayport_1_4a: 3, vga: 0 }, power_connectors: { pcie_8_pin: 2, pcie_12VHPWR: 0 },
    },
  })
  assert.equal(gpu.chipset, 'GeForce RTX 3080')
  assert.equal(gpu.bus, null)
  assert.equal(gpu.hdmi, 1)
  assert.equal(gpu.displayPort, 3)
  assert.equal(gpu.power, '2 x 8-pin')
  assert.equal(gpu.color, 'Black')
  const ram = flattenSpecs({
    id: 'b', category: 'ram', name: 'X', brand: 'X', mpns: [], eans: [], shopIds: {},
    specs: { ram_type: 'DDR5', capacity: 32, speed: 6000, modules: { quantity: 2, capacity_gb: 16 }, cas_latency: 30, rgb: false },
  })
  assert.deepEqual([ram.type, ram.modules, ram.cl, ram.rgb], ['DDR5', '2 x 16 GB', 30, false])
})

test('brands are tidied', () => {
  assert.equal(brandOf('Asus ROG Strix'), 'ASUS')
  assert.equal(brandOf('GIGABYTE Z890'), 'Gigabyte')
  assert.equal(brandOf('be quiet! Pure Power'), 'be quiet!')
  assert.equal(brandOf('Intel® Core™ i5'), 'Intel')
  assert.equal(brandOf('WD Red'), 'Western Digital')
  assert.equal(brandOf('Team Group DIMM'), 'TeamGroup')
  assert.deepEqual(['INNO3D X', 'Inno3D X', 'Powercolor X', 'Sandisk X', 'Silverstone X', 'Aorus X'].map(brandOf), ['Inno3D', 'Inno3D', 'PowerColor', 'SanDisk', 'SilverStone', 'Gigabyte'])
  assert.equal(brandOf('Sharkoon X'), 'Sharkoon')
})

test('drive capacity: "1.024TB" is 1024 GB, not 24; "1.000 GB" is 1000 GB (T-136)', () => {
  const gb = (t: string) => titleSpecs('storage', t).capacity
  assert.equal(gb('Kingston KC600 1.024TB SATA 2.5in SSD 550MB/s Read 520MB/s Write - SKC600/1024G'), 1024)
  assert.equal(gb('Samsung 870 EVO 1.000 GB SATA SSD'), 1000)
  assert.equal(gb('Patriot Burst Elite 1,92 TB, SSD'), 1920)
  assert.equal(gb('Crucial BX500 500GB SATA'), 500)
})
