import test from 'node:test'
import assert from 'node:assert/strict'
import { nameParts, partName } from './naming.ts'

test('CPU: maker, series, name', () => {
  assert.equal(partName('cpu', 'AMD', 'AMD Ryzen 7 9800X3D 8-Core Processor', {}, {}), 'AMD Ryzen 7 9800X3D')
  assert.equal(partName('cpu', 'Intel', 'Intel Core i5 14400F', {}, {}), 'Intel Core i5-14400F')
  assert.equal(partName('cpu', 'Intel', 'Intel Core Ultra 7 265K Desktop Processor', {}, {}), 'Intel Core Ultra 7 265K')
  assert.equal(partName('cpu', 'Intel', 'Intel Core i9 13900T OEM/Tray', {}, {}), 'Intel Core i9-13900T')
})

test('motherboard: maker, chipset, memory, WiFi, model', () => {
  assert.equal(
    partName('motherboard', 'MSI', 'MSI B850 PRO B850M-VC WIFI6E AM5 DDR5 Micro ATX', {}, { chipset: ['B850'], memoryType: ['DDR5'], wifi: ['Wi-Fi 6E'] }),
    'MSI B850 DDR5 WiFi 6E PRO B850M-VC',
  )
  assert.equal(
    partName('motherboard', 'Gigabyte', 'GIGABYTE B550 AORUS ELITE V2 AM4 DDR4 ATX', {}, { chipset: ['B550'], memoryType: ['DDR4'], wifi: ['None'] }),
    'Gigabyte B550 DDR4 AORUS ELITE V2',
  )
  assert.equal(
    partName('motherboard', 'ASUS', 'ASUS B760M-AYW WIFI D4 LGA1700 DDR4 Micro-ATX', {}, { chipset: ['B760'], memoryType: ['DDR4'], wifi: ['Wi-Fi, version not stated'] }),
    'ASUS B760 DDR4 WiFi B760M-AYW',
  )
})

test('motherboard: the catalogue\'s "A520 M K" keeps the model as A520M K', () => {
  const board = (source: string, chipset: string) => partName('motherboard', 'Gigabyte', source, {}, { chipset: [chipset], memoryType: ['DDR4'], wifi: ['None'] })
  assert.equal(board('Gigabyte A520 M K V2 AM4 DDR4 Micro ATX', 'A520'), 'Gigabyte A520 DDR4 A520M K V2')
  assert.equal(board('Gigabyte X570 I AORUS PRO WIFI Mini ITX AM4', 'X570'), 'Gigabyte X570 DDR4 X570I AORUS PRO')
  assert.equal(board('Gigabyte A320 M-A PRO AM4 DDR4 Micro ATX', 'A320'), 'Gigabyte A320 DDR4 A320M-A PRO')
  assert.equal(board('Gigabyte B650 M.2 Edition', 'B650'), 'Gigabyte B650 DDR4 M.2')
})

test('RAM: maker, modules x size, type, speed, model', () => {
  assert.equal(
    partName('ram', 'TEAMGROUP', 'TEAMGROUP T-Create Expert Black / Gold DDR5-6400 CL32 48GB (2x24GB)', { modules: '2 x 24 GB', capacity: 48, speed: 6400 }, { type: ['DDR5'] }),
    'TEAMGROUP 2x24GB DDR5 6400MHz T-Create Expert Black / Gold',
  )
  assert.equal(
    partName('ram', 'Corsair', 'Corsair Vengeance RGB Pro 32 GB (2 x 16 GB) DDR4-3200 CL16', { capacity: 32, speed: 3200 }, { type: ['DDR4'], sticks: ['2'] }),
    'Corsair 2x16GB DDR4 3200MHz Vengeance RGB Pro',
  )
})

test('storage: maker, capacity, form factor, type, model', () => {
  assert.equal(
    partName('storage', 'Patriot', 'Patriot P300 512GB M.2-2280 PCIe 3.0 x4 NVMe', { capacity: 512, formFactor: 'M.2-2280', type: 'SSD', interface: 'M.2 PCIe 3.0 x4' }, {}),
    'Patriot 512GB M.2-2280 SSD P300',
  )
  assert.equal(
    partName('storage', 'Western Digital', 'Western Digital SE 2TB HDD 3.5" 7200RPM SATA 6.0 Gb/s Internal', { capacity: 2000, formFactor: '3.5"', type: 'HDD' }, {}),
    'Western Digital 2TB 3.5" HDD SE',
  )
  assert.equal(
    partName('storage', 'Inland', 'Inland Premium 512GB SSD M.2 2280 PCIe NVMe 3.0 x4 3D NAND Internal Solid State Drive, High-Speed Read/Write', { capacity: 512, formFactor: 'M.2-2280', type: 'SSD' }, {}),
    'Inland 512GB M.2-2280 SSD Premium',
  )
  assert.equal(partName('storage', 'Western Digital', 'Western Digital RE3 750GB HDD 3.5" 7200RPM SATA 3.0 Gb/s', { capacity: 750, formFactor: '3.5"', type: 'HDD' }, {}), 'Western Digital 750GB 3.5" HDD RE3')
})

test('GPU: maker, chipset, memory, memory type, model', () => {
  assert.equal(
    partName('gpu', 'Gigabyte', 'Gigabyte AORUS MASTER GeForce RTX 5090 32 GB', { chipset: 'GeForce RTX 5090', vram: 32, vramType: 'GDDR7' }, {}),
    'Gigabyte GeForce RTX 5090 32GB GDDR7 AORUS MASTER',
  )
  assert.equal(
    partName('gpu', 'MSI', 'MSI GeForce RTX 4070 VENTUS 2X WHITE 12G OC GDDR6X', { chipset: 'GeForce RTX 4070', vram: 12, vramType: 'GDDR6X' }, {}),
    'MSI GeForce RTX 4070 12GB GDDR6X VENTUS 2X WHITE OC',
  )
  assert.equal(
    partName('gpu', 'XFX', 'XFX Quicksilver AMD Radeon RX 9070 XT White Magnetic Air Edition 16GB GDDR6', { chipset: 'Radeon RX 9070 XT', vram: 16, vramType: 'GDDR6' }, {}),
    'XFX Radeon RX 9070 XT 16GB GDDR6 Quicksilver White Magnetic Air',
  )
})

test('PSU: maker, wattage, efficiency, modularity, model', () => {
  assert.equal(
    partName('psu', 'Montech', 'Montech CENTURY 850W 80+ Gold Certified Fully Modular', { wattage: 850 }, { efficiency: ['80+ Gold'], modular: ['Full'] }),
    'Montech 850W 80+ Gold Fully Modular CENTURY',
  )
  assert.equal(
    partName('psu', 'Cougar', 'Cougar GEX X2 Black 1000W Fully Modular 80+ Gold Certified', { wattage: 1000 }, { efficiency: ['80+ Gold'], modular: ['Full'] }),
    'Cougar 1000W 80+ Gold Fully Modular GEX X2 Black',
  )
  assert.equal(
    partName('psu', 'Antec', 'Antec Earthwatts 550W 80 PLUS Bronze Non-Modular ATX Power Supply', { wattage: 550 }, { efficiency: ['80+ Bronze'], modular: ['Non-Modular'] }),
    'Antec 550W 80+ Bronze Non-Modular Earthwatts',
  )
  assert.equal(partName('psu', 'Apevia', 'Apevia ATX-AS680W-BL 680W Non-Modular', { wattage: 680 }, { modular: ['Non-Modular'] }), 'Apevia 680W Non-Modular ATX-AS680W-BL')
})

test('missing facts are left out, and a long shop title keeps only the first few model words', () => {
  assert.equal(partName('psu', 'Corsair', 'Corsair RM850x', {}, {}), 'Corsair RM850x')
  assert.equal(
    partName('gpu', 'ASUS', 'ASUS TUF Gaming GeForce RTX 5070 Ti OC Edition 16GB GDDR7 Graphics Card with extra long words here', { chipset: 'GeForce RTX 5070 Ti', vram: 16, vramType: 'GDDR7' }, {}),
    'ASUS GeForce RTX 5070 Ti 16GB GDDR7 TUF Gaming OC',
  )
})

test('shop-title noise is left out of the model', () => {
  assert.equal(partName('ram', 'ADATA', 'ADATA XPG LANCER 32GB DDR5 6000MHz EXPO/XMP C30 Dual-Channel Kit', { capacity: 32, speed: 6000 }, { type: ['DDR5'], sticks: ['2'] }), 'ADATA 2x16GB DDR5 6000MHz XPG LANCER')
  assert.equal(partName('storage', 'Samsung', 'Samsung 990 PRO 4TB NVMe 7450MB/s Read 6900MB/s Write', { capacity: 4000, type: 'SSD' }, {}), 'Samsung 4TB SSD 990 PRO')
  assert.equal(partName('gpu', 'MSI', 'MSI GeForce RTX 5080 16GB GDDR7 Ventus 3X OC White PCI-Express 5.0', { chipset: 'GeForce RTX 5080', vram: 16, vramType: 'GDDR7' }, {}), 'MSI GeForce RTX 5080 16GB GDDR7 Ventus 3X OC White')
})

test('RAM that does not say how many sticks is one stick', () => {
  assert.equal(partName('ram', 'G.SKILL', 'G.SKILL Value 4GB DDR4 2133MHz', { capacity: 4, speed: 2133 }, { type: ['DDR4'] }), 'G.SKILL 1x4GB DDR4 2133MHz Value')
})

test('the model is kept apart so the site can show it plain; CPUs have none', () => {
  assert.deepEqual(nameParts('psu', 'Montech', 'Montech CENTURY 850W', { wattage: 850 }, { efficiency: ['80+ Gold'], modular: ['Full'] }),
    { lead: 'Montech 850W 80+ Gold Fully Modular', model: 'CENTURY' })
  assert.deepEqual(nameParts('cpu', 'Intel', 'Intel Core i3-12100F Boxed Processor 4 Cores', {}, {}), { lead: 'Intel Core i3-12100F', model: '' })
})

test('"PC" and "PSU" are not part of a supply model', () => {
  assert.equal(partName('psu', 'be quiet!', 'be quiet! Pure Power 12 750W 80+ Gold Gaming PSU', { wattage: 750 }, { efficiency: ['80+ Gold'] }), 'be quiet! 750W 80+ Gold Pure Power 12')
  assert.equal(partName('psu', 'Thermaltake', 'Thermaltake Toughpower GT 850W PC', { wattage: 850 }, {}), 'Thermaltake 850W Toughpower GT')
})

test('PSU: "ATX 3.1-1200W" leaves nothing behind in the model', () => {
  assert.equal(partName('psu', 'NZXT', 'NZXT C1200 Gold ATX 3.1-1200W Fully Modular Power Supply', { wattage: 1200 }, { efficiency: ['80+ Gold'], modular: ['Full'] }),
    'NZXT 1200W 80+ Gold Fully Modular C1200')
})

test('CPUs outside Ryzen and Core keep their line and model number (T-103)', () => {
  assert.equal(partName('cpu', 'AMD', 'Prozessor AMD Athlon 3000G Socket AM4%283%2C5 Ghz%29', {}, {}), 'AMD Athlon 3000G')
  assert.equal(partName('cpu', 'AMD', 'Amd Athlon 3000g 3.5GHz 2-Color, 4-Threads, 5mb Cache, Am4 Processor - Yd3000c6fhsbx', {}, {}), 'AMD Athlon 3000G')
  assert.equal(partName('cpu', 'AMD', 'AMD AM4 Athlon X4 950 Prozessor (3,80GHz, 4 x Core, 2MB, 65W)', {}, {}), 'AMD Athlon X4 950')
  assert.equal(partName('cpu', 'Intel', 'Intel® Pentium® Gold G7400, Prozessor Boxed-Version', {}, {}), 'Intel Pentium Gold G7400')
  assert.equal(partName('cpu', 'Intel', 'Intel Celeron G6900, S 1700, Alder Lake, 2 Cores, 2 Threads, 3.4GHz, 4MB Cache, 46W, Retail', {}, {}), 'Intel Celeron G6900')
})

test('a title that starts with a describing word still gives a model', () => {
  assert.equal(partName('gpu', 'ASUS', 'Grafikkarte ASUS Dual GeForce RTX 5060 8GB', { chipset: 'GeForce RTX 5060', vram: 8 }, {}), 'ASUS GeForce RTX 5060 8GB Dual')
})

test('drive names keep no title scraps (T-093)', () => {
  const drive = (brand: string, title: string, gb: number, ff: string | null, type = 'SSD') =>
    partName('storage', brand, title, { capacity: gb, ...(ff ? { formFactor: ff } : {}), type }, {})
  assert.equal(drive('Samsung', 'Samsung 870 EVO 4TB SATA 2.5in SSD 560MB/s Read 530MB/s Write - MZ-77E4T0B/EU', 4000, '2.5"'), 'Samsung 4TB 2.5" SSD 870 EVO')
  assert.equal(drive('Samsung', 'Samsung 870 Evo 2,5 Zoll 500 GB Serie ATA III V-NAND MLC', 500, '2.5"'), 'Samsung 500GB 2.5" SSD 870 Evo')
  assert.equal(drive('Lexar', 'Lexar 2,5 Zoll SATA III SSD, 1TB', 1000, '2.5"'), 'Lexar 1TB 2.5" SSD')
  assert.equal(drive('Western Digital', 'WD Red Plus NAS-Festplatte 4 TB SATA 6 Gb/s, 3,5", 24/7', 4000, '3.5"', 'HDD'), 'Western Digital 4TB 3.5" HDD WD Red Plus')
  assert.equal(drive('Western Digital', '12TB WD Red Plus WD120EFGX Hard Disk Drive, 3.5", SATA III (6Gb/s), CMR', 12000, '3.5"', 'HDD'), 'Western Digital 12TB 3.5" HDD WD Red Plus WD120EFGX')
  assert.equal(drive('Western Digital', 'WD Blue SA510 2,5”/7mm SATA SSD interner Speicher 1 TB (bis zu 560 MB/s', 1000, '2.5"'), 'Western Digital 1TB 2.5" SSD WD Blue SA510')
  assert.equal(drive('Patriot', 'Patriot Burst Elite 1,92 TB, SSD schwarz, SATA 6 Gb/s, 2,5"', 1920, '2.5"'), 'Patriot 1.92TB 2.5" SSD Burst Elite')
  assert.equal(drive('Western Digital', 'WD WD40EZRZ 8,9 cm (3,5 Zoll), SATA 6 Gb/s Desktop-Festplatte, 4 TB, Blau', 4000, '3.5"', 'HDD'), 'Western Digital 4TB 3.5" HDD WD WD40EZRZ')
  assert.equal(drive('Seagate', 'SEAGATE 1000 GB Disk Drive', 1000, null, 'HDD'), 'Seagate 1TB HDD')
  assert.equal(drive('Toshiba', '4TB Toshiba MQ04ABB400 Hard Disk Drive, 2.5", SATA III (6Gb/s)', 4000, '2.5"', 'HDD'), 'Toshiba 4TB 2.5" HDD MQ04ABB400')
  assert.equal(drive('OWC', 'OWC Aura Pro 3 1 TB, SSD PCIe 3.1 x4, NVMe 1.3, M.2 2242', 1000, 'M.2-2242'), 'OWC 1TB M.2-2242 SSD Aura Pro 3')
})

test('"2.5-Inch" and a bracket left open leave nothing behind', () => {
  assert.equal(partName('storage', 'Integral', 'Integral V Series 2 120GB SATA III 2.5-Inch Internal Solid State Drive (SSD)', { capacity: 120, type: 'SSD' }, {}), 'Integral 120GB SSD V Series 2')
  assert.equal(partName('storage', 'Intel', 'Intel SSD 660P Series (2.0TB, m.2 80mm PCIe 3.0 X4, 3D2, Qlc)', { capacity: 2000, type: 'SSD' }, {}), 'Intel 2TB SSD 660P Series')
})

test('a capacity with three decimals keeps them: 1.024TB (T-136)', () => {
  assert.equal(partName('storage', 'Kingston', 'Kingston KC600 1.024TB SATA 2.5in SSD', { capacity: 1024, formFactor: '2.5"', type: 'SSD' }, {}), 'Kingston 1.024TB 2.5" SSD KC600')
})

test('CPU cooler: maker, radiator and type, model', () => {
  const liquid = { type: 'Liquid', radiator: 360 }
  assert.equal(partName('cooler', 'ARCTIC', 'ARCTIC Liquid Freezer III Pro 360 - All-in-One CPU Water Cooler', liquid, {}), 'ARCTIC 360mm AIO Liquid Freezer III Pro')
  assert.equal(partName('cooler', 'Vetroo', 'Vetroo V360 Water 360mm White / Gray', liquid, {}), 'Vetroo 360mm AIO V360 White / Gray')
  assert.equal(partName('cooler', 'Noctua', 'Noctua NH-D15 G2 Air 168mm Brown', { type: 'Air' }, {}), 'Noctua Air Cooler NH-D15 G2 Brown')
})

test('case: maker, largest board, size, model', () => {
  assert.equal(
    partName('case', 'Lian Li', 'Lian Li LANCOOL 216 EATX Mid Tower White Tempered Glass RGB w/Controller', {}, { board: ['EATX', 'ATX'], size: ['Mid Tower'] }),
    'Lian Li EATX Mid Tower LANCOOL 216 White RGB',
  )
  assert.equal(
    partName('case', 'In Win', 'In Win 303 ATX Mid Tower White Tempered Glass Side Panel and USB 3.2 Gen 1 Type-A', {}, { board: ['ATX'], size: ['Mid Tower'] }),
    'In Win ATX Mid Tower 303 White',
  )
  assert.equal(partName('case', 'iBUYPOWER', 'iBUYPOWER Trace 7 Mesh Pro ARGB Gaming Case - Black', {}, {}), 'iBUYPOWER Trace 7 Mesh Pro ARGB')
})
