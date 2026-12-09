import { FILTER_SETS } from '../../shared/filters.ts'
import type { Category } from '../../shared/types.ts'
import type { FilterDef } from '../facets.ts'

const choice = (key: string, label: string, unit?: string): FilterDef => ({ key, label, kind: 'choice', ...(unit ? { unit } : {}) })
const range = (key: string, label: string, unit?: string): FilterDef => ({ key, label, kind: 'range', ...(unit ? { unit } : {}) })

/** The specifications on a part's page, in the order shown. */
export const SPECS: Record<Category, FilterDef[]> = {
  cpu: [
    choice('socket', 'Socket'), choice('line', 'Model line'), choice('microarchitecture', 'Microarchitecture'), choice('family', 'Core family'),
    choice('cores', 'Cores'), choice('threads', 'Threads'), range('baseClock', 'Base clock', 'GHz'), range('boostClock', 'Boost clock', 'GHz'),
    range('l2', 'L2 cache', 'MB'), range('l3', 'L3 cache', 'MB'), range('tdp', 'TDP', 'W'), choice('igpu', 'Integrated graphics'),
    choice('smt', 'Multithreading'), choice('ecc', 'ECC support'), choice('cooler', 'Cooler included'), choice('packaging', 'Packaging'),
  ],
  motherboard: [
    choice('socket', 'Socket'), choice('chipset', 'Chipset'), choice('formFactor', 'Form factor'), choice('memoryType', 'Memory type'),
    choice('memoryMax', 'Maximum memory', 'GB'), choice('memorySlots', 'Memory slots'), choice('pcieX16', 'PCIe x16 slots'), choice('m2', 'M.2 slots'),
    choice('sata', 'SATA ports'), choice('cpuPower', 'CPU power connectors'), choice('fanHeaders', 'Fan headers'),
    choice('pumpHeaders', 'Pump / AIO headers'), range('usbHeaders', 'USB headers'), choice('ethernet', 'Ethernet'), choice('wifi', 'WiFi'),
    choice('raid', 'RAID'), choice('ecc', 'ECC support'), choice('flashback', 'BIOS Flashback'), choice('clearCmos', 'Clear CMOS button'),
    choice('backConnect', 'Back-connect'), choice('wireless', 'Wireless'), choice('color', 'Colour'),
  ],
  ram: [
    choice('type', 'Type'), choice('capacity', 'Total capacity', 'GB'), choice('modules', 'Modules'), choice('speed', 'Speed', 'MT/s'),
    choice('cl', 'CAS latency'), choice('formFactor', 'Form factor'), range('height', 'Height', 'mm'), choice('ecc', 'ECC'),
    choice('registered', 'Registered'), choice('heatSpreader', 'Heat spreader'), choice('rgb', 'RGB'), choice('color', 'Colour'),
    range('perUnit', 'Price per GB', '€'),
  ],
  storage: [
    choice('type', 'Type'), choice('capacity', 'Capacity', 'GB'), choice('formFactor', 'Form factor'), choice('interface', 'Interface'),
    choice('nvme', 'NVMe'), choice('rpm', 'Speed', 'RPM'), range('perUnit', 'Price per TB', '€'),
  ],
  gpu: [
    choice('chipset', 'Chipset'), choice('maker', 'Chip maker'), choice('vram', 'Memory', 'GB'), choice('vramType', 'Memory type'), choice('interface', 'Interface'),
    choice('bus', 'Memory bus', 'bit'), range('baseClock', 'Base clock', 'MHz'), range('boostClock', 'Boost clock', 'MHz'), range('tdp', 'TDP', 'W'),
    range('length', 'Length', 'mm'), range('slots', 'Slot width'), choice('cooling', 'Cooling'), choice('power', 'Power connectors'),
    choice('hdmi', 'HDMI outputs'), choice('displayPort', 'DisplayPort outputs'), choice('color', 'Colour'),
  ],
  psu: [
    range('wattage', 'Wattage', 'W'), choice('efficiency', 'Efficiency'), choice('modular', 'Modularity'), choice('formFactor', 'Form factor'),
    range('length', 'Length', 'mm'), choice('fanless', 'Fanless'), choice('pcie16', '12VHPWR / 12V-2x6'), choice('pcie8', 'PCIe 6+2-pin'),
    choice('eps', 'EPS connectors'), choice('sataPower', 'SATA connectors'), choice('color', 'Colour'), choice('splTier', 'SPL tier'),
  ],
  cooler: [
    choice('type', 'Type'), choice('radiator', 'Radiator size', 'mm'), range('height', 'Height', 'mm'), choice('sockets', 'Sockets'),
    choice('fanSize', 'Fan size', 'mm'), choice('fans', 'Fans'), range('maxRpm', 'Fan speed', 'RPM'), range('noise', 'Noise', 'dB'),
    range('maxNoise', 'Noise at full speed', 'dB'), choice('fanless', 'Fanless'), choice('rgb', 'RGB'), choice('color', 'Colour'),
  ],
  case: [
    choice('formFactor', 'Form factor'), choice('size', 'Size'), choice('boards', 'Motherboards'), choice('sidePanel', 'Side panel'),
    range('gpuLength', 'Max graphics card length', 'mm'), range('coolerHeight', 'Max CPU cooler height', 'mm'), range('psuLength', 'Max PSU length', 'mm'), choice('psuSizes', 'Power supply sizes'),
    choice('slots', 'Expansion slots'), choice('bays35', 'Internal 3.5" bays'), choice('bays25', 'Internal 2.5" bays'), choice('frontUsbC', 'Front USB-C'),
    choice('psu', 'Power supply included'), range('volume', 'Volume', 'L'), choice('rgb', 'RGB'), choice('color', 'Colour'),
  ],
}

/** The filters, each with its fixed options (shared/filters.ts), then the price per GB or TB. */
export const FILTERS = Object.fromEntries(Object.entries(FILTER_SETS).map(([category, sets]) => [category, [
  ...sets.map((set): FilterDef => (set.kind === 'range'
    ? { key: set.key, label: set.label, kind: 'range', ...(set.unit ? { unit: set.unit } : {}), ...(set.help ? { help: set.help } : {}), ...(set.display ? { display: set.display } : {}) }
    : {
      key: set.key, label: set.label, kind: 'choice', options: set.options, ...(set.help ? { help: set.help } : {}),
      ...(set.display ? { display: set.display } : {}), ...(set.tiles ? { tiles: set.tiles } : {}), ...(set.order ? { order: set.order } : {}),
    })),
  ...SPECS[category as Category].filter((d) => d.key === 'perUnit'),
]])) as Record<Category, FilterDef[]>

/** Extra columns in the parts table: keys of SPECS. */
export const COLUMNS: Record<Category, string[]> = {
  cpu: ['socket', 'cores', 'boostClock'],
  motherboard: ['socket', 'chipset', 'formFactor'],
  ram: ['type', 'capacity', 'speed'],
  storage: ['type', 'capacity', 'interface'],
  gpu: ['chipset', 'vram'],
  psu: ['wattage', 'efficiency', 'modular'],
  cooler: ['type', 'radiator', 'height'],
  case: ['size', 'boards', 'gpuLength'],
}
export const UNIT_NAMES: Partial<Record<Category, string>> = { ram: 'Per GB', storage: 'Per TB' }
/** The specifications on a part's card: keys of SPECS, or 'brand' for the maker. The price per GB or TB follows on RAM and storage. */
export const CARD_SPECS: Record<Category, string[]> = {
  cpu: ['socket', 'cores', 'boostClock'],
  motherboard: ['socket', 'chipset', 'formFactor', 'memoryType'],
  ram: ['type', 'capacity', 'speed'],
  storage: ['capacity', 'type'],
  gpu: ['brand', 'vram'],
  psu: ['wattage', 'splTier', 'efficiency'],
  cooler: ['brand', 'type', 'radiator'],
  case: ['brand', 'size', 'sidePanel'],
}
