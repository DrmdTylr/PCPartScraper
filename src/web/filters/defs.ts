import type { Category } from '../../shared/types.ts'
import type { FilterDef } from '../facets.ts'

const choice = (key: string, label: string, unit?: string): FilterDef => ({ key, label, kind: 'choice', ...(unit ? { unit } : {}) })
const range = (key: string, label: string, unit?: string): FilterDef => ({ key, label, kind: 'range', ...(unit ? { unit } : {}) })

/** In the order shown. Also the order of the specifications on a part's page. */
export const FILTERS: Record<Category, FilterDef[]> = {
  cpu: [
    choice('socket', 'Socket'), choice('line', 'Model line'), choice('microarchitecture', 'Microarchitecture'), choice('family', 'Core family'),
    choice('cores', 'Cores'), choice('threads', 'Threads'), range('baseClock', 'Base clock', 'GHz'), range('boostClock', 'Boost clock', 'GHz'),
    range('l2', 'L2 cache', 'MB'), range('l3', 'L3 cache', 'MB'), range('tdp', 'TDP', 'W'), choice('igpu', 'Integrated graphics'),
    choice('smt', 'Multithreading'), choice('ecc', 'ECC support'), choice('cooler', 'Cooler included'), choice('packaging', 'Packaging'),
  ],
  motherboard: [
    choice('socket', 'Socket'), choice('chipset', 'Chipset'), choice('formFactor', 'Form factor'), choice('memoryType', 'Memory type'),
    choice('memoryMax', 'Maximum memory', 'GB'), choice('memorySlots', 'Memory slots'), choice('pcieX16', 'PCIe x16 slots'), choice('m2', 'M.2 slots'),
    choice('sata', 'SATA ports'), range('usbHeaders', 'USB headers'), choice('ethernet', 'Ethernet'), choice('wifi', 'WiFi'),
    choice('raid', 'RAID'), choice('ecc', 'ECC support'), choice('backConnect', 'Back-connect'), choice('color', 'Colour'),
  ],
  ram: [
    choice('type', 'Type'), choice('capacity', 'Total capacity', 'GB'), choice('modules', 'Modules'), choice('speed', 'Speed', 'MT/s'),
    choice('cl', 'CAS latency'), choice('ecc', 'ECC'), choice('heatSpreader', 'Heat spreader'), choice('rgb', 'RGB'), choice('color', 'Colour'),
    range('perUnit', 'Price per GB', '€'),
  ],
  storage: [
    choice('type', 'Type'), choice('capacity', 'Capacity', 'GB'), choice('formFactor', 'Form factor'), choice('interface', 'Interface'),
    choice('nvme', 'NVMe'), choice('rpm', 'Speed', 'RPM'), range('perUnit', 'Price per TB', '€'),
  ],
  gpu: [
    choice('chipset', 'Chipset'), choice('maker', 'Chip maker'), choice('vram', 'Memory', 'GB'), choice('vramType', 'Memory type'),
    choice('bus', 'Memory bus', 'bit'), range('baseClock', 'Base clock', 'MHz'), range('boostClock', 'Boost clock', 'MHz'), range('tdp', 'TDP', 'W'),
    range('length', 'Length', 'mm'), range('slots', 'Slot width'), choice('cooling', 'Cooling'), choice('power', 'Power connectors'),
    choice('hdmi', 'HDMI outputs'), choice('displayPort', 'DisplayPort outputs'), choice('color', 'Colour'),
  ],
  psu: [
    range('wattage', 'Wattage', 'W'), choice('efficiency', 'Efficiency'), choice('modular', 'Modularity'), choice('formFactor', 'Form factor'),
    range('length', 'Length', 'mm'), choice('fanless', 'Fanless'), choice('pcie16', '12VHPWR / 12V-2x6'), choice('pcie8', 'PCIe 6+2-pin'),
    choice('eps', 'EPS connectors'), choice('sataPower', 'SATA connectors'), choice('color', 'Colour'),
  ],
}

/** Extra columns in the parts table. */
export const COLUMNS: Record<Category, string[]> = {
  cpu: ['socket', 'cores', 'boostClock'],
  motherboard: ['socket', 'chipset', 'formFactor'],
  ram: ['type', 'capacity', 'speed'],
  storage: ['type', 'capacity', 'interface'],
  gpu: ['chipset', 'vram'],
  psu: ['wattage', 'efficiency', 'modular'],
}
export const UNIT_NAMES: Partial<Record<Category, string>> = { ram: 'Per GB', storage: 'Per TB' }
