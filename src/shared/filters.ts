import { boardsFrom } from '../derive/specs.ts'
import type { Category } from './types.ts'

/**
 * The filters on the site, chosen up front. A choice filter has a fixed list of options in the order shown and a rule
 * that puts a part into one or more of them; a part the rule cannot place is in none. A range filter has a rule that
 * reads a number, used where the catalogue gives none.
 */
type Value = string | number | boolean | null
export type Facts = {
  specs: Record<string, Value>
  /** The part's name first, then every shop's title for it: lower case, without ™ ® ©. */
  texts: string[]
}
type Common = { key: string; label: string; help?: string }
export type ChoiceSet = Common & {
  kind?: 'choice'; options: string[]; classify: (f: Facts) => string | string[] | null
  /** Large buttons with the maker's name or the option, or colour swatches; then "Show all" past the first few. */
  display?: 'tiles' | 'swatches'
  /** How many tiles or swatches to show before "Show all"; all of them if not set. */
  tiles?: number
  /** Folded, show the options with the most parts first; "Show all" lists them by name. */
  order?: 'popular'
}
export type RangeSet = Common & {
  kind: 'range'; unit?: string; value: (f: Facts) => number | null
  /** Drawn as a row of memory slots over the slider. */
  display?: 'slots'
}
export type FilterSet = ChoiceSet | RangeSet

export const plainText = (s: string) => s.replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()

/** The first text that gives an answer, so the part's own name outranks shop titles. */
function fromText(f: Facts, read: (t: string) => string | null): string | null {
  for (const t of f.texts) {
    const v = read(t)
    if (v) return v
  }
  return null
}
const num = (v: Value | undefined): number | null => (typeof v === 'number' && v > 0 ? v : null)
/** [highest value included, option], in rising order. */
const steps = (n: number | null, list: [number, string][]): string | null =>
  n === null ? null : (list.find(([max]) => n <= max)?.[1] ?? null)
const yesNo = (v: Value | undefined): string | null => (v === true ? 'Yes' : v === false ? 'No' : null)

type Brand = [name: string, pattern: RegExp]
const brand = (name: string, pattern?: RegExp): Brand =>
  [name, pattern ?? new RegExp(`(?<![a-z0-9])${name.toLowerCase().replace(/[.!]/g, (c) => `\\${c}`).replace(/ /g, '[ -]?')}(?![a-z0-9])`)]
/** The brand named earliest in the name, then in each title. */
function brandFilter(list: Brand[], fallback: Brand[] = []): ChoiceSet {
  const earliest = (t: string, among: Brand[]) => among
    .map(([name, re]) => [name, t.search(re)] as const).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1])[0]?.[0] ?? null
  return {
    key: 'brand', label: 'Brand', help: 'Who made the part. Parts from other makers are under Misc at the bottom.',
    options: [...list, ...fallback].map(([name]) => name).sort((a, b) => a.localeCompare(b, 'en')),
    classify: (f) => fromText(f, (t) => earliest(t, list)) ?? fromText(f, (t) => earliest(t, fallback)) ?? 'Other',
  }
}

const colour: ChoiceSet = {
  key: 'colour', label: 'Colour', options: ['Black', 'White'],
  classify: (f) => {
    const said = String(f.specs.color ?? '')
    if (/white/i.test(said) && !/black/i.test(said)) return 'White'
    return fromText(f, (t) => (/\bwhite\b|wei(ß|ss)|\bsnow\b/.test(t) ? 'White' : /\bblack\b|schwarz/.test(t) ? 'Black' : null))
      ?? (/black/i.test(said) ? 'Black' : null)
  },
}

const SOCKETS = ['AM5', 'AM4', 'LGA 1851', 'LGA 1700']
const socket: ChoiceSet = {
  key: 'socket', label: 'Socket', options: SOCKETS,
  classify: (f) => {
    const s = String(f.specs.socket ?? '').toUpperCase().replace(/^LGA\s?/, 'LGA ')
    return SOCKETS.includes(s) ? s : null
  },
}

/** Tier, model number and letters: "ryzen 7 7800x3d" gives 7, 7800, "x3d"; "core i5-14600kf" gives 5, 14600, "kf". */
export type CpuModel = { maker: 'AMD' | 'Intel'; family: 'Ryzen' | 'Core' | 'Ultra'; tier: number; number: number; letters: string }
export function cpuModel(t: string): CpuModel | null {
  const ryzen = t.match(/\bryzen\w*\s?([3579])\s?(?:pro\s)?(\d{4})\s?([a-z0-9]*)/)
  if (ryzen) return { maker: 'AMD', family: 'Ryzen', tier: Number(ryzen[1]), number: Number(ryzen[2]), letters: ryzen[3]! }
  const ultra = t.match(/\bultra\s?([3579])\s?(2\d\d)\s?([a-z]*)/)
  if (ultra) return { maker: 'Intel', family: 'Ultra', tier: Number(ultra[1]), number: Number(ultra[2]), letters: ultra[3]! }
  const core = t.match(/\bi([3579])[ -]?(1[234]\d{3})([a-z]*)/)
  if (core) return { maker: 'Intel', family: 'Core', tier: Number(core[1]), number: Number(core[2]), letters: core[3]! }
  return null
}
const modelOf = (f: Facts) => {
  for (const t of f.texts) {
    const m = cpuModel(t)
    if (m) return m
  }
  return null
}
const RYZEN_GENS = [9000, 8000, 7000, 5000, 4000, 3000]
const INTEL_GENS = [14, 13, 12]
const SERIES = [
  ...RYZEN_GENS.flatMap((g) => [9, 7, 5, 3].map((t) => `Ryzen ${t} ${g}`)),
  ...[9, 7, 5].map((t) => `Core Ultra ${t} 200`),
  ...INTEL_GENS.flatMap((g) => [9, 7, 5, 3].map((t) => `Core i${t} ${g}th Gen`)),
]
function seriesOf(m: CpuModel): string {
  if (m.family === 'Ryzen') return `Ryzen ${m.tier} ${Math.floor(m.number / 1000) * 1000}`
  if (m.family === 'Ultra') return `Core Ultra ${m.tier} 200`
  return `Core i${m.tier} ${Math.floor(m.number / 1000)}th Gen`
}
const ARCHITECTURES = ['Zen 5', 'Zen 4', 'Zen 3', 'Zen 2', 'Zen+', 'Arrow Lake Refresh', 'Arrow Lake', 'Raptor Lake Refresh', 'Raptor Lake', 'Alder Lake']
function architectureOf(m: CpuModel, t: string): string | null {
  if (m.family === 'Ultra') return /\bplus\b/.test(t) || m.number % 10 === 0 ? 'Arrow Lake Refresh' : 'Arrow Lake'
  if (m.family === 'Core') return { 14: 'Raptor Lake Refresh', 13: 'Raptor Lake', 12: 'Alder Lake' }[Math.floor(m.number / 1000)] ?? null
  const gen = Math.floor(m.number / 1000)
  if (gen === 3) return m.letters.startsWith('g') ? 'Zen+' : 'Zen 2'
  return { 9: 'Zen 5', 8: 'Zen 4', 7: 'Zen 4', 5: 'Zen 3', 4: 'Zen 2', 2: 'Zen+' }[gen] ?? null
}
const GRAPHICS = ['None', 'AMD Radeon Graphics', 'AMD Radeon 780M', 'AMD Radeon 760M', 'AMD Radeon 740M', 'AMD Radeon Vega',
  'Intel Graphics', 'Intel UHD Graphics 770', 'Intel UHD Graphics 730', 'Intel UHD Graphics 710']
/** The catalogue writes the same chip several ways: "Intel UHD 770", "Intel UHD Graphics 770". */
function graphicsSaid(s: string): string | null {
  const t = s.toLowerCase()
  if (!t || t === '0') return null
  if (t === 'none') return 'None'
  const m = t.match(/7[468]0m/)
  if (m) return `AMD Radeon ${m[0].toUpperCase()}`
  if (/vega/.test(t)) return 'AMD Radeon Vega'
  if (/uhd/.test(t)) return /770/.test(t) ? 'Intel UHD Graphics 770' : /730/.test(t) ? 'Intel UHD Graphics 730' : /710/.test(t) ? 'Intel UHD Graphics 710' : null
  if (/\bxe\b|xe-lpg|^intel graphics$/.test(t)) return 'Intel Graphics'
  if (/radeon graphics|^amd radeon$/.test(t)) return 'AMD Radeon Graphics'
  return null
}
function graphicsOf(m: CpuModel): string {
  const noGraphics = m.letters.includes('f')
  if (m.maker === 'Intel') {
    if (noGraphics) return 'None'
    if (m.family === 'Ultra') return 'Intel Graphics'
    return m.tier === 3 || (m.tier === 5 && m.number % 1000 < 500) ? 'Intel UHD Graphics 730' : 'Intel UHD Graphics 770'
  }
  const gen = Math.floor(m.number / 1000)
  if (noGraphics) return 'None'
  if (gen === 8 && m.letters.startsWith('g')) return { 7: 'AMD Radeon 780M', 5: 'AMD Radeon 760M' }[m.tier] ?? 'AMD Radeon 740M'
  if (gen === 7 || gen === 9) return 'AMD Radeon Graphics'
  return m.letters.startsWith('g') ? 'AMD Radeon Vega' : 'None'
}

const CPU: FilterSet[] = [
  {
    ...brandFilter([brand('AMD', /\bamd\b|\bryzen|\bathlon/), brand('Intel', /\bintel\b|\bcore\s?(i[3579]|ultra)|\bpentium|\bceleron/)]),
    label: 'Manufacturer', options: ['AMD', 'Intel'], display: 'tiles', help: 'Who made the processor.',
  },
  { ...socket, help: 'The socket on the motherboard the processor fits. AM5 and LGA 1851 are the newest.' },
  {
    kind: 'range', key: 'cores', label: 'Total cores', unit: 'Cores', help: 'All cores, performance and efficiency together.',
    value: (f) => {
      const words = ['two', 'four', 'six', 'eight', 'ten', 'twelve', 'fourteen', 'sixteen']
      const said = fromText(f, (t) => {
        const w = t.match(/\b(two|four|six|eight|ten|twelve|fourteen|sixteen)[ -]core/)?.[1]
        return w ? String((words.indexOf(w) + 1) * 2) : (t.match(/\b(\d{1,2})[ -]?(?:cores?|kerne)\b/)?.[1] ?? null)
      })
      return num(f.specs.cores) ?? num(Number(said))
    },
  },
  {
    kind: 'range', key: 'tdp', label: 'TDP', unit: 'W', help: 'The power the maker designs the cooling for, in watts.',
    value: (f) => num(f.specs.tdp) ?? num(Number(fromText(f, (t) => t.match(/\b(\d{2,3})\s?w\s?(?:tdp|dtp)\b|\btdp:?\s?(\d{2,3})\s?w\b/)?.slice(1).find(Boolean) ?? null))),
  },
  {
    key: 'series', label: 'Series', options: SERIES, help: 'The model line and generation, such as Ryzen 7 9000 or Core i5 14th Gen.',
    classify: (f) => {
      const m = modelOf(f)
      return m ? seriesOf(m) : null
    },
  },
  {
    key: 'microarchitecture', label: 'Microarchitecture', options: ARCHITECTURES, help: 'The core design the processor is built on.',
    classify: (f) => {
      const said = String(f.specs.microarchitecture ?? '')
      const known = ARCHITECTURES.find((a) => said === a) ?? (/zen 4/i.test(said) ? 'Zen 4' : null)
      if (known) return known
      const m = modelOf(f)
      return m ? architectureOf(m, f.texts.join(' ')) : null
    },
  },
  {
    key: 'igpu', label: 'Integrated graphics', options: GRAPHICS, help: 'Graphics built into the processor. None means a graphics card is needed.',
    classify: (f) => {
      const said = typeof f.specs.igpu === 'string' ? graphicsSaid(f.specs.igpu) : null
      if (said) return said
      const m = modelOf(f)
      return m ? graphicsOf(m) : f.texts.some((t) => /\b(pentium|celeron)\b/.test(t)) ? 'Intel UHD Graphics 710' : null
    },
  },
  {
    // 12th to 14th gen Intel works with either; the rest take one.
    key: 'memoryType', label: 'Memory type', options: ['DDR5', 'DDR4'], help: 'The memory the processor works with.',
    classify: (f) => ({ AM5: ['DDR5'], 'LGA 1851': ['DDR5'], AM4: ['DDR4'], 'LGA 1700': ['DDR5', 'DDR4'] })[String(f.specs.socket)] ?? null,
  },
  {
    key: 'cooler', label: 'Includes cooler', options: ['No', 'Yes'], help: 'Whether a cooler comes in the box.',
    classify: (f) => fromText(f, (t) => (/\bno cooler|without cooler|ohne k(ü|ue)hler|\btray\b/.test(t) ? 'No'
      : /wraith|with (a )?cooler|mit k(ü|ue)hler|cooler included/.test(t) ? 'Yes' : null)) ?? yesNo(f.specs.cooler)
      ?? (() => {
        const m = modelOf(f)
        // Intel's K chips and AMD's X3D chips are sold without one.
        return m && ((m.maker === 'Intel' && m.letters.startsWith('k')) || m.letters.includes('x3d')) ? 'No' : null
      })(),
  },
]

/** The owner's list of board makers; any other maker is misc. Shown as tiles in this order, the rest by name. */
const BOARD_MAKERS: Brand[] = [
  // Amazon titles sometimes leave the maker out: "Aura Sync" is ASUS lighting, "B860 GAMING PLUS WIFI" and "Z890 GAMING WIFI" are MSI's naming.
  brand('ASUS', /\basus\b|\brog\b|\btuf\b|aura sync/), brand('Gigabyte', /gigabyte|aorus/),
  brand('MSI', /\bmsi\b|^(pro|mag|mpg|meg) |^[abhxz]\d{3}e? gaming (plus|wifi)\b/), brand('ASRock'),
  brand('Biostar'), brand('Colorful'), brand('ECS'), brand('EVGA'), brand('Foxconn'), brand('Intel'), brand('Jetway'), brand('MAXSUN'), brand('NZXT'),
  brand('Sapphire'), brand('Supermicro'), brand('Zotac'),
]
const FORM_FACTORS = ['ATX', 'Micro ATX', 'EATX', 'Mini-ITX', 'Mini DTX', 'XL ATX', 'Thin Mini-ITX']
/** Colours in the order shown; each part can have several. */
export const COLOURS = ['Black', 'Grey', 'White', 'RGB', 'Silver', 'Red', 'Gold', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Brown', 'Pink']
const WIFI = ['Wi-Fi 7', 'Wi-Fi 6E', 'Wi-Fi 6', 'Wi-Fi 5', 'Wi-Fi, version not stated', 'None']

/** Chipsets for the four sockets the site tracks, newest first within each socket; any other is misc. */
const BOARD_CHIPSETS = ['X870E', 'X870', 'B850', 'B840', 'X670E', 'X670', 'B650E', 'B650', 'A620',
  'Z890', 'B860', 'H810', 'W880', 'Q870',
  'Z790', 'B760', 'H770', 'Z690', 'H670', 'B660', 'H610', 'W680', 'Q670',
  'X570', 'B550', 'A520', 'X470', 'B450', 'X370', 'B350', 'A320']
const MOTHERBOARD: FilterSet[] = [
  {
    ...brandFilter(BOARD_MAKERS), label: 'Manufacturer', options: BOARD_MAKERS.map(([name]) => name), display: 'tiles', tiles: 4,
    help: 'Who made the board. Boards from other makers are under Misc at the bottom.',
  },
  {
    key: 'formFactor', label: 'Form factor', options: FORM_FACTORS, display: 'tiles', tiles: 4,
    help: 'The board size: ATX is full size, Micro ATX smaller, Mini-ITX the smallest; EATX needs a large case.',
    classify: (f) => {
      const read = (t: string) => (/thin mini[ -]?itx/.test(t) ? 'Thin Mini-ITX' : /mini[ -]?itx/.test(t) ? 'Mini-ITX' : /mini[ -]?dtx/.test(t) ? 'Mini DTX'
        : /\bxl[ -]?atx/.test(t) ? 'XL ATX' : /\be-?atx\b|extended atx/.test(t) ? 'EATX'
        : /(micro|[µu]|\bm)[ -]?atx/.test(t) ? 'Micro ATX' : /\batx\b/.test(t) ? 'ATX' : null)
      return read(String(f.specs.formFactor ?? '').toLowerCase()) ?? fromText(f, read)
        ?? fromText(f, (t) => (/\b[abhqwxz]\d{3}e?m\b|\b[abhqwxz]\d{3}e?m-/.test(t) ? 'Micro ATX' : /\b[abhqwxz]\d{3}e?-?i\b/.test(t) ? 'Mini-ITX' : null))
    },
  },
  { ...socket, help: 'The processor socket. AM5 and LGA 1851 take the newest processors.' },
  {
    key: 'chipset', label: 'Chipset', options: BOARD_CHIPSETS,
    help: 'The chipset sets what the board supports. X and Z chipsets add overclocking and more lanes; B is the middle; A and H are the basics.',
    classify: (f) => {
      // "B650A" and "AMD B650" are the B650.
      const c = String(f.specs.chipset ?? '').toUpperCase().replace(/^(AMD|INTEL)\s+/, '').replace(/(?<=\d)A$/, '')
      const read = fromText(f, (t) => t.match(/(?<![a-z0-9])([abhqwxz]\d{3}e?)(?![0-9])/)?.[1]?.toUpperCase() ?? null)
      // The name outranks a catalogue typo such as "B76" for a B760 board.
      if (c && BOARD_CHIPSETS.includes(c)) return c
      return read && BOARD_CHIPSETS.includes(read) ? read : c ? listed(BOARD_CHIPSETS, c) : read
    },
  },
  {
    key: 'memoryType', label: 'Memory type', options: ['DDR5', 'DDR4'], help: 'The memory the board takes.',
    classify: (f) => {
      const said = String(f.specs.memoryType ?? '')
      if (said === 'DDR4' || said === 'DDR5') return said
      const s = f.specs.socket
      if (s === 'AM5' || s === 'LGA 1851') return 'DDR5'
      if (s === 'AM4') return 'DDR4'
      return fromText(f, (t) => (/ddr4|\bd4\b/.test(t) ? 'DDR4' : /ddr5|\bd5\b/.test(t) ? 'DDR5' : null))
    },
  },
  {
    kind: 'range', key: 'memorySlots', label: 'Memory slots', display: 'slots', help: 'How many memory sticks the board takes.',
    value: (f) => num(f.specs.memorySlots) ?? num(Number(fromText(f, (t) => t.match(/\b([248])\s?x\s?(?:ddr[45]\s?)?dimm/)?.[1] ?? null)))
      ?? (f.texts.some((t) => /mini[ -]?itx/.test(t)) || f.specs.formFactor === 'Mini-ITX' ? 2 : null),
  },
  { kind: 'range', key: 'memoryMax', label: 'Max memory', unit: 'GB', help: 'The most memory the board takes, in GB.', value: (f) => num(f.specs.memoryMax) },
  {
    key: 'wifi', label: 'WiFi', options: WIFI, help: 'Built-in WiFi and its version. Wi-Fi 7 is the newest.',
    classify: (f) => {
      const read = (t: string) => {
        const v = t.match(/wi-?fi\s?([567])(e)?\b/)
        return v ? `Wi-Fi ${v[1]}${v[2] ? 'E' : ''}` : null
      }
      const said = String(f.specs.wireless ?? '').toLowerCase()
      if (said === 'none') return 'None'
      const version = read(said) ?? fromText(f, read)
      if (version) return version
      const has = f.specs.wifi === true || f.texts.some((t) => /wi-?fi|\bax\b|wireless/.test(t))
      // AMD requires Wi-Fi 7 on X870 and X870E boards.
      if (has) return /^X870/.test(String(f.specs.chipset)) ? 'Wi-Fi 7' : 'Wi-Fi, version not stated'
      return 'None'
    },
  },
  {
    key: 'colour', label: 'Colours', options: COLOURS, display: 'swatches', tiles: 4, help: 'The board\'s main colours, and RGB if it has lighting.',
    classify: (f) => {
      const out = new Set(String(f.specs.color ?? '').split(' / ').map((c) => c.trim()).filter((c) => c && c !== 'Rgb'))
      if (f.texts.some((t) => /\bwhite\b|wei(ß|ss)|\bsnow\b|\bice\b/.test(t))) out.add('White')
      if (f.specs.lighting === true || /rgb/i.test(String(f.specs.color ?? '')) || f.texts.some((t) => /\ba?rgb\b/.test(t))) out.add('RGB')
      return [...out].filter((c) => COLOURS.includes(c))
    },
  },
  { key: 'ecc', label: 'ECC support', options: ['No', 'Yes'], help: 'Works with error-correcting memory.', classify: (f) => yesNo(f.specs.ecc) },
  { key: 'raid', label: 'RAID support', options: ['Yes', 'No'], help: 'Can join drives into a RAID array.', classify: (f) => yesNo(f.specs.raid) },
  {
    key: 'flashback', label: 'BIOS Flashback', options: ['Yes', 'No'], help: 'Can update the BIOS from a USB stick without a processor fitted.',
    classify: (f) => yesNo(f.specs.flashback) ?? (f.texts.some((t) => /flashback|q-flash plus|flash bios button/.test(t)) ? 'Yes' : null),
  },
  { key: 'clearCmos', label: 'Clear CMOS button', options: ['No', 'Yes'], help: 'A button on the back to reset the BIOS settings.', classify: (f) => yesNo(f.specs.clearCmos) },
]

/** The owner's list of memory makers, in their spelling; any other maker is misc. */
const RAM_MAKERS: Brand[] = ['Acer', 'ADATA', 'Addlink', 'AMD', 'Apacer', 'Avexir', 'Ballistix', 'Biwin', 'Corsair', 'Crucial', 'Dell', 'EVGA',
  'G.SKILL', 'GeIL', 'GIGABYTE', 'Gigastone', 'Gloway', 'GOODRAM', 'HP', 'HyperX', 'IBM', 'Innodisk', 'KINGBANK', 'Kingston', 'Klevv', 'Lenovo',
  'Lexar', 'Micron', 'Mushkin', 'Neo Forza', 'Netac', 'OCZ', 'OLOy', 'Patriot', 'PNY', 'Predator', 'PROXMEM', 'Samsung', 'Silicon Power',
  'SK Hynix', 'SMART Modular', 'Supermicro', 'TEAMGROUP', 'Thermaltake', 'Timetec', 'Transcend', 'v-color', 'VisionTek', 'Wintec']
  .map((b) => ({
    ADATA: brand(b, /\badata\b|\bxpg\b/), 'G.SKILL': brand(b, /g\.? ?skill/), TEAMGROUP: brand(b, /team ?group|\bt-?force\b|\bteam\b/),
    // Corsair's catalogue names often give only the range.
    Corsair: brand(b, /\bcorsair\b|\bvengeance\b|\bdominator\b/), Patriot: brand(b, /\bpatriot\b|\bviper\b/), 'v-color': brand(b, /v-?colou?r/), 'SK Hynix': brand(b, /\bsk ?hynix\b|\bhynix\b/), GIGABYTE: brand(b, /gigabyte|aorus/),
  } as Record<string, Brand>)[b] ?? brand(b))
const RAM_TYPES = ['DDR5', 'DDR4', 'DDR3', 'DDR2', 'DDR1']
/** The six shown as tiles first, then the rest by size. */
const RAM_SIZES = [8, 16, 32, 64, 128, 256, 2, 4, 12, 24, 48, 96, 192, 384, 512].map((n) => `${n} GB`)
const RAM_FORMS = ['288-pin DIMM', '240-pin DIMM', '262-pin SO-DIMM', '260-pin SO-DIMM', 'UDIMM', '204-pin SO-DIMM', '200-pin SO-DIMM', '184-pin DIMM']
const ramType = (f: Facts): string | null =>
  typeof f.specs.type === 'string' ? f.specs.type : fromText(f, (t) => t.match(/\bddr([1-5])\b|\bddr([1-5])[- ]?\d/)?.slice(1).find(Boolean)?.replace(/^/, 'DDR') ?? null)
/**
 * Listings without a catalogue match are only desktop modules that are not registered or SO-DIMM (derive/specs.ts inScope),
 * so a title that says nothing else is a full-size, unbuffered, non-ECC module.
 */
const RAM: FilterSet[] = [
  { ...brandFilter(RAM_MAKERS), label: 'Manufacturer', order: 'popular', help: 'Who made the memory. Memory from other makers is under Misc at the bottom.' },
  { key: 'type', label: 'Type', options: RAM_TYPES, help: 'The memory generation. It must match the motherboard: DDR5 boards take only DDR5.', classify: (f) => listed(RAM_TYPES, ramType(f)) },
  {
    key: 'capacity', label: 'Capacity', options: RAM_SIZES, display: 'tiles', tiles: 6, help: 'The total memory in the kit, all modules together.',
    classify: (f) => {
      const n = num(f.specs.capacity)
      return n === null ? null : `${n} GB`
    },
  },
  {
    key: 'sticks', label: 'Modules', options: ['1', '2', '3', '4', '6', '8'], display: 'tiles', help: 'How many sticks are in the kit.',
    classify: (f) => String(f.specs.modules ?? '').match(/^(\d+) x/)?.[1] ?? fromText(f, (t) => t.match(/\b(\d{1,2})\s?x\s?\d{1,3}\s?gb/)?.[1] ?? null),
  },
  {
    kind: 'range', key: 'speed', label: 'Speed', unit: 'MHz', help: 'The rated speed, as makers write it (strictly MT/s). Faster needs a board that supports it.',
    value: (f) => num(f.specs.speed) ?? num(Number(fromText(f, (t) => t.match(/\bddr[45][- ]?(\d{4})\b|\b(\d{4})\s?(?:mhz|mt\/s)\b/)?.slice(1).find(Boolean) ?? null))),
  },
  {
    key: 'colour', label: 'Colors', options: COLOURS, display: 'swatches', tiles: 4, help: 'The colours of the modules. RGB means they have lighting.',
    classify: (f) => {
      const said = String(f.specs.color ?? '').split(' / ').filter(Boolean).map((c) => listed(COLOURS, c)!)
      const read = f.texts.flatMap((t) => [/\bwhite\b|wei(ß|ss)/.test(t) ? 'White' : null, /\bblack\b|schwarz/.test(t) ? 'Black' : null])
      const out = new Set([...(said.length ? said : read.filter((c): c is string => !!c)), ...(f.specs.rgb === true || f.texts.some((t) => /\ba?rgb\b/.test(t)) ? ['RGB'] : [])])
      return out.size ? [...out] : null
    },
  },
  {
    key: 'rgb', label: 'RGB', options: ['Yes', 'No'], help: 'Whether the modules have lighting.',
    classify: (f) => (f.specs.rgb === true || f.texts.some((t) => /\ba?rgb\b/.test(t)) ? 'Yes' : 'No'),
  },
  {
    kind: 'range', key: 'cl', label: 'CAS Latency', help: 'How many clock cycles the memory takes to answer. Lower is quicker at the same speed.',
    value: (f) => num(f.specs.cl) ?? num(Number(fromText(f, (t) => t.match(/\bcl-?(\d{1,2})\b|\bc(\d{2})\b/)?.slice(1).find(Boolean) ?? null))),
  },
  {
    key: 'formFactor', label: 'Form Factor', options: RAM_FORMS, help: 'The module shape and pin count. Desktops take DIMMs; laptops take SO-DIMMs.',
    classify: (f) => {
      if (typeof f.specs.formFactor === 'string') return listed(RAM_FORMS, f.specs.formFactor)
      const type = ramType(f)
      const so = f.texts.some((t) => /so-?dimm|notebook|laptop/.test(t))
      const forms: Record<string, [string, string]> = { DDR5: ['288-pin DIMM', '262-pin SO-DIMM'], DDR4: ['288-pin DIMM', '260-pin SO-DIMM'], DDR3: ['240-pin DIMM', '204-pin SO-DIMM'] }
      return type && forms[type] ? forms[type][so ? 1 : 0] : null
    },
  },
  {
    kind: 'range', key: 'height', label: 'Height', unit: 'mm', help: 'How tall the modules stand. Check it clears a large CPU cooler.',
    value: (f) => num(f.specs.height),
  },
  {
    key: 'ecc', label: 'ECC', options: ['Non-ECC', 'ECC'], help: 'Error-correcting memory, for workstations and servers. Most desktops use non-ECC.',
    classify: (f) => (f.specs.ecc === true ? 'ECC' : f.specs.ecc === false ? 'Non-ECC'
      : f.texts.some((t) => /\bnon-?ecc\b/.test(t)) ? 'Non-ECC' : f.texts.some((t) => /\becc\b/.test(t)) ? 'ECC' : 'Non-ECC'),
  },
  {
    key: 'registered', label: 'Registered', options: ['Unbuffered', 'Registered'], help: 'Registered (buffered) memory is for servers. Desktops take unbuffered.',
    classify: (f) => listed(['Unbuffered', 'Registered'], typeof f.specs.registered === 'string' ? f.specs.registered
      : f.texts.some((t) => /\brdimm\b|registered|\breg\b/.test(t)) ? 'Registered' : 'Unbuffered'),
  },
  {
    key: 'heatSpreader', label: 'Heat Spreader', options: ['Yes', 'No'], help: 'A metal cover over the chips that helps them shed heat.',
    classify: (f) => yesNo(f.specs.heatSpreader) ?? (f.texts.some((t) => /heat ?spreader|heatsink|k(ü|ue)hlk(ö|oe)rper/.test(t)) ? 'Yes' : null),
  },
]

/**
 * The owner's list of drive makers, with the shop's duplicate spellings merged: "Kingston Technology" is Kingston,
 * "WD" and "WD_BLACK" are Western Digital, "Seagate Bare Drives" is Seagate, "TCSunBow" is TC SUNBOW, HGST is Hitachi.
 */
const DRIVE_MAKERS: Brand[] = [
  'Acer', 'ADATA', 'Addlink', 'AGI', 'AITC Kingsman', 'AMD', 'Angelbird', 'Apacer', 'Asura', 'ASUS', 'Axiom', 'Biostar', 'Biwin', 'Centon',
  'Corsair', 'Crucial', 'Dell', 'Drevo', 'Enmotus', 'Fantom Drives', 'FanXiang', 'Fastro', 'FFF Smart Life Connected', 'G.Skill', 'GameStop',
  'Gigabyte', 'GOODRAM', 'Hitachi', 'HP', 'Hyundai Technology', 'IBM', 'Inland', 'Integral', 'Intel', 'Intenso', 'KingDian', 'KingSpec', 'Kingston',
  'KIOXIA', 'Klevv', 'Lenovo', 'Leven', 'Lexar', 'Maxtor', 'Micron', 'MSI', 'Mushkin', 'MyDigitalSSD', 'NEMIX RAM', 'Neo Forza', 'Netac',
  'Nextorage', 'OCZ', 'Orico', 'OWC', 'Oyen Digital', 'Patriot', 'Pioneer', 'Plextor', 'PNY', 'Sabrent', 'Samsung', 'SanDisk', 'Seagate',
  'Silicon Power', 'SK Hynix', 'Solidigm', 'Supermicro', 'Synology', 'TC SUNBOW', 'TEAMGROUP', 'Timetec', 'Titanium Micro', 'Toshiba', 'Transcend',
  'V7', 'Verbatim', 'VisionTek', 'Water Panther', 'Western Digital', 'XOC', 'XPG', 'YMTC', 'Zalman', 'Zotac',
].map((b) => ({
  'Western Digital': brand(b, /western digital|\bwd\b|\bwd_?black|\bwd ?(red|blue|green|purple|gold)\b|\bultrastar\b/),
  // Titles that give only the range.
  Seagate: brand(b, /\bseagate\b|\bskyhawk\b|\bironwolf\b|\bbarracuda\b|\bfirecuda\b|\bexos\b/),
  TEAMGROUP: brand(b, /team ?group|\bt-?force\b|\bteam\b/), 'G.Skill': brand(b, /g\.? ?skill/), ASUS: brand(b, /\basus\b|\brog\b/),
  Gigabyte: brand(b, /gigabyte|aorus/), Hitachi: brand(b, /hitachi|\bhgst\b/), 'SK Hynix': brand(b, /sk ?hynix|\bhynix\b/),
  'TC SUNBOW': brand(b, /tc ?sunbow/), 'Hyundai Technology': brand(b, /\bhyundai\b/), 'Oyen Digital': brand(b, /\boyen\b/),
  'Fantom Drives': brand(b, /\bfantom\b/), 'NEMIX RAM': brand(b, /\bnemix\b/), 'Neo Forza': brand(b, /neo ?forza/), KIOXIA: brand(b, /\bkioxia\b/),
} as Record<string, Brand>)[b] ?? brand(b))
const DRIVE_FORMS = ['M.2-2280', '2.5"', '3.5"', 'PCIe', 'M.2-2230', 'M.2-2242', 'mSATA', 'M.2-2260', 'M.2-22110']
/** Current connections only: older ones (SATA 3 Gb/s, PCIe 2.0, PATA, SAS) are misc. */
const DRIVE_LINKS = ['M.2 PCIe 4.0 x4', 'M.2 PCIe 5.0 x2', 'SATA 6.0 Gb/s', 'M.2 PCIe 5.0 x4', 'M.2 PCIe 3.0 x4', 'U.2', 'M.2 SATA', 'M.2 PCIe 4.0 x8', 'mSATA']

const STORAGE: FilterSet[] = [
  {
    ...brandFilter(DRIVE_MAKERS), label: 'Manufacturer', order: 'popular',
    help: 'Who made the drive. Drives from other makers are under Misc at the bottom.',
  },
  {
    key: 'type', label: 'Type', options: ['SSD', 'HDD', 'SSHD'], display: 'tiles',
    help: 'SSD is solid state and fast; HDD is a spinning hard drive, cheaper per TB; SSHD is a hard drive with some flash.',
    classify: (f) => (typeof f.specs.type === 'string' && f.specs.type ? f.specs.type : null),
  },
  {
    kind: 'range', key: 'capacity', label: 'Capacity', unit: 'GB', help: 'How much the drive holds, in GB (1 TB is 1000 GB).',
    // A few catalogue entries give terabytes.
    value: (f) => {
      const n = num(f.specs.capacity)
      return n !== null && n < 64 ? n * 1000 : n
    },
  },
  {
    key: 'formFactor', label: 'Form factor', options: DRIVE_FORMS, order: 'popular',
    help: 'The drive\'s shape: M.2-2280 is the usual stick for motherboards, 2.5" and 3.5" are boxed drives, PCIe is a card.',
    classify: (f) => (typeof f.specs.formFactor === 'string' && f.specs.formFactor ? f.specs.formFactor
      : fromText(f, (t) => (/\badd-?in card|\bpcie card\b|\baic\b/.test(t) ? 'PCIe' : /\bmsata\b/.test(t) ? 'mSATA' : null))),
  },
  {
    key: 'interface', label: 'Interface', options: DRIVE_LINKS, order: 'popular',
    help: 'How the drive connects. PCIe 5.0 is the fastest, then 4.0 and 3.0; SATA is slower.',
    // "SATA 3.0" is SATA III, 6 Gb/s; the catalogue sometimes writes it as "SATA 3.0 Gb/s" for current drives.
    classify: (f) => (typeof f.specs.interface === 'string' && f.specs.interface ? f.specs.interface.replace(/^SATA 3\.0 Gb\/s$/, 'SATA 6.0 Gb/s') : null),
  },
  {
    key: 'nvme', label: 'NVMe', options: ['Yes', 'No'], help: 'NVMe drives use PCIe and are much faster than SATA.',
    classify: (f) => yesNo(f.specs.nvme) ?? (/pcie/i.test(String(f.specs.interface ?? '')) ? 'Yes' : /sata/i.test(String(f.specs.interface ?? '')) ? 'No' : null),
  },
]

/** The list's own spelling of a value; a value the list lacks is kept as it is, which marks the part misc (see classify). */
const listed = (options: string[], v: string | null): string | null =>
  v === null ? null : (options.find((o) => o.toLowerCase() === v.toLowerCase()) ?? v)

const GPU_CHIPS = [
  'GeForce RTX 5090', 'GeForce RTX 5080', 'GeForce RTX 5070 Ti', 'GeForce RTX 5070', 'GeForce RTX 5060 Ti', 'GeForce RTX 5060', 'GeForce RTX 5050',
  'GeForce RTX 4090', 'GeForce RTX 4080 SUPER', 'GeForce RTX 4080', 'GeForce RTX 4070 Ti SUPER', 'GeForce RTX 4070 Ti', 'GeForce RTX 4070 SUPER',
  'GeForce RTX 4070', 'GeForce RTX 4060 Ti', 'GeForce RTX 4060',
  'GeForce RTX 3090 Ti', 'GeForce RTX 3090', 'GeForce RTX 3080 Ti', 'GeForce RTX 3080', 'GeForce RTX 3070 Ti', 'GeForce RTX 3070',
  'GeForce RTX 3060 Ti', 'GeForce RTX 3060', 'GeForce RTX 3050',
  'Radeon RX 9070 XT', 'Radeon RX 9070', 'Radeon RX 9070 GRE', 'Radeon RX 9060 XT', 'Radeon RX 9060',
  'Radeon RX 7900 XTX', 'Radeon RX 7900 XT', 'Radeon RX 7900 GRE', 'Radeon RX 7800 XT', 'Radeon RX 7700 XT', 'Radeon RX 7600 XT', 'Radeon RX 7600',
  'Radeon RX 6950 XT', 'Radeon RX 6900 XT', 'Radeon RX 6800 XT', 'Radeon RX 6800', 'Radeon RX 6750 XT', 'Radeon RX 6700 XT', 'Radeon RX 6700',
  'Radeon RX 6650 XT', 'Radeon RX 6600 XT', 'Radeon RX 6600', 'Radeon RX 6500 XT', 'Radeon RX 6400',
  'Arc B580', 'Arc B570', 'Arc A770', 'Arc A750', 'Arc A580', 'Arc A380', 'Arc A310',
]
const GPU_COLOURS = ['Black', 'Grey', 'White', 'RGB', 'Silver', 'Red', 'Blue', 'Gold', 'Pink', 'Purple', 'Green', 'Orange', 'Brown']
const MEMORY_TYPES = ['GDDR7', 'GDDR6X', 'GDDR6', 'GDDR5X', 'GDDR5', 'GDDR3', 'HBM2', 'HBM', 'DDR5', 'DDR4', 'DDR3', 'DDR2']
const INTERFACES = ['PCIe 5.0 x16', 'PCIe 5.0 x8', 'PCIe 4.0 x16', 'PCIe 4.0 x8', 'PCIe 4.0 x4', 'PCIe 3.0 x16', 'PCIe 3.0 x8', 'PCIe 3.0 x4',
  'PCIe 2.0 x16', 'PCIe x16', 'PCIe x8', 'PCIe x1']
const COOLING = ['3 Fans', '2 Fans', '4 Fans', '1 Fan', 'Blower', 'Water Cooled', 'Hybrid', 'Passive']
/** What a title says about the cooler. ASUS "Dual" and MSI "Ventus 2X" cards name their fan count. */
function coolingSaid(t: string): string | null {
  if (/\bhybrid\b/.test(t)) return 'Hybrid'
  if (/liquid|water[ -]?cooled|wasserk(ü|ue)hl|\baio\b/.test(t)) return 'Water Cooled'
  if (/\bblower\b/.test(t)) return 'Blower'
  if (/\bpassive\b|\bfanless\b|\bpassiv\b/.test(t)) return 'Passive'
  const fans = t.match(/\b(single|dual|twin|triple|quad|[1-4]x?)[ -]?(?:fans?|l(ü|ue)fter)\b|\bventus ([23])x\b|\basus dual\b/)
  if (!fans) return null
  const n = { single: 1, dual: 2, twin: 2, triple: 3, quad: 4 }[fans[1] ?? ''] ?? Number((fans[1] ?? fans[3] ?? '2').replace('x', ''))
  return n === 1 ? '1 Fan' : `${n} Fans`
}

const GPU_MAKERS: Brand[] = ['Acer', 'ARKN', 'ASRock', 'ASUS', 'ATI', 'Biostar', 'Club 3D', 'Colorful', 'Corsair', 'Dell', 'Diamond', 'EVGA',
  'Gainward', 'GALAX', 'Gigabyte', 'GUNNIR', 'HP', 'Inno3D', 'KFA2', 'Lenovo', 'MAXSUN', 'MSI', 'ONIX', 'Palit', 'PNY', 'PowerColor', 'Sapphire',
  'SONNET Technologies', 'Sparkle', 'VisionTek', 'XFX', 'Yeston', 'Zotac']
  // Amazon titles sometimes leave the maker out. "DUAL OC" is ASUS's naming; MSI's puts the memory before the line ("12G GAMING TRIO OC").
  .map((b) => (b === 'ASUS' ? brand(b, /\basus\b|\brog\b|\btuf\b|\bdual (oc|evo)\b/)
    : b === 'MSI' ? brand(b, /\bmsi\b|\b(ventus|gaming trio|suprim|inspire)\b|\bshadow [23]x\b|\b\d{1,2}g (gaming|lp e)\b|\blp e \d{1,2}g\b/)
    : b === 'Gigabyte' ? brand(b, /gigabyte|aorus/) : b === 'Club 3D' ? brand(b, /club ?3d/)
    : b === 'SONNET Technologies' ? brand(b, /\bsonnet\b/) : brand(b)))
const GPU: FilterSet[] = [
  {
    key: 'maker', label: 'Chipset Manufacturer', options: ['NVIDIA', 'AMD', 'Intel'], display: 'tiles', help: 'Who designed the graphics chip.',
    classify: (f) => listed(['NVIDIA', 'AMD', 'Intel'], typeof f.specs.maker === 'string' ? f.specs.maker : null),
  },
  {
    // The chip makers are named in most titles, so they count as the card's maker only when no card maker is.
    ...brandFilter(GPU_MAKERS, [brand('NVIDIA', /founders edition/), brand('AMD', /\bamd\b.*\b(reference|made by amd)\b/), brand('Intel', /\bintel arc\b|\bintel\b.*limited edition/)]),
    label: 'Manufacturer', display: 'tiles', tiles: 4, order: 'popular', help: 'Who made the card. Cards from other makers are under Misc at the bottom.',
  },
  {
    key: 'colour', label: 'Colors', options: GPU_COLOURS, display: 'swatches', tiles: 4, help: 'The colours of the card. RGB means it has lighting.',
    classify: (f) => {
      const said = String(f.specs.color ?? '').split(' / ').filter(Boolean).map((c) => listed(GPU_COLOURS, c)!)
      const read = f.texts.flatMap((t) => [/\bwhite\b|wei(ß|ss)/.test(t) && 'White', /\bblack\b|schwarz/.test(t) && 'Black'])
      const out = new Set([...(said.length ? said : read.filter((c): c is string => !!c)), ...(f.texts.some((t) => /\ba?rgb\b/.test(t)) ? ['RGB'] : [])])
      return out.size ? [...out] : null
    },
  },
  {
    key: 'chipset', label: 'Chipset', options: GPU_CHIPS, help: 'The graphics chip on the card.',
    classify: (f) => listed(GPU_CHIPS, typeof f.specs.chipset === 'string' ? f.specs.chipset : null),
  },
  { kind: 'range', key: 'vram', label: 'Memory', unit: 'GB', help: 'Video memory on the card.', value: (f) => num(f.specs.vram) },
  // Parts without one take the usual figure for their chip when the site is published (derive/products.ts).
  { kind: 'range', key: 'tdp', label: 'TDP', unit: 'W', help: 'The power the card is designed to draw, in watts.', value: (f) => num(f.specs.tdp) },
  {
    kind: 'range', key: 'length', label: 'Length', unit: 'mm', help: 'How long the card is. Check it fits your case.',
    value: (f) => num(f.specs.length) ?? num(Number(fromText(f, (t) => t.match(/\b(1[5-9]\d|[23]\d\d)(?:[.,]\d)?\s?mm\b/)?.[1] ?? null))),
  },
  {
    key: 'vramType', label: 'Memory Type', options: MEMORY_TYPES, help: 'The kind of video memory.',
    classify: (f) => {
      const said = typeof f.specs.vramType === 'string' ? f.specs.vramType : fromText(f, (t) => t.match(/\b(g?ddr\dx?|hbm\d?)\b/)?.[1] ?? null)
      // Titles write GDDR6 and GDDR7 as "DDR6" and "DDR7"; a type that does not exist (a typo such as "GDDR16") is unknown.
      const v = said?.replace(/^ddr([67])/i, 'GDDR$1') ?? null
      return v && MEMORY_TYPES.some((o) => o.toLowerCase() === v.toLowerCase()) ? listed(MEMORY_TYPES, v) : null
    },
  },
  {
    key: 'interface', label: 'Interface', options: INTERFACES, help: 'The slot the card plugs into, and how many lanes it uses.',
    classify: (f) => listed(INTERFACES, typeof f.specs.interface === 'string' ? f.specs.interface : fromText(f, (t) => {
      const m = t.match(/pci-?e(?:xpress)?\s?(?:gen\s?)?([2-5])(?:\.0)?\s?x(16|8|4|1)\b/)
      return m ? `PCIe ${m[1]}.0 x${m[2]}` : null
    })),
  },
  {
    key: 'cooling', label: 'Cooling', options: COOLING, help: 'How the card is cooled.',
    classify: (f) => listed(COOLING, typeof f.specs.cooling === 'string' ? f.specs.cooling : fromText(f, coolingSaid)),
  },
]

/** The owner's list of supply makers, in their spelling; any other maker is misc. */
const PSU_MAKERS: Brand[] = ['1STPLAYER', 'ABS', 'ADATA', 'Aerocool', 'Antec', 'Apevia', 'Apex', 'ARESGAME', 'ASRock', 'Asus', 'Athena Power', 'Azza',
  'be quiet!', 'BFG', 'BitFenix', 'Chieftec', 'Cooler Master', 'CoolMax', 'Corsair', 'Cougar', 'CWT', 'Cyonic', 'DeepCool', 'Diablotek', 'Dynapower',
  'E-Power', 'ENDORFY', 'Enermax', 'Enhance', 'EVGA', 'FirePower', 'Fractal Design', 'FSP Group', 'G.Skill', 'GALAX', 'GAMDIAS', 'GameMax',
  'Gigabyte', 'HEC', 'High Power', 'In Win', 'Insignia', 'Inter-Tech', 'iStarUSA', 'iTek', 'Kingwin', 'KOLINK', 'Kuroutoshikou', 'LC-Power',
  'LEPA', 'Lian Li', 'Linkworld', 'Logisys', 'Mars Gaming', 'Mistel', 'Montech', 'MSI', 'Mushkin', 'Nexus', 'Nfortec', 'Noctua', 'Noua', 'NOX', 'NZXT',
  'OCZ', 'PC Cooler', 'PC Power & Cooling', 'Phanteks', 'PowerSpec', 'PREYON', 'Raidmax', 'RAIJINTEK', 'Razer', 'Replace Power', 'RIOTORO',
  'Rocketfish', 'Rosewill', 'SAMA', 'SeaSonic', 'Segotep', 'Sentey', 'SHARKOON', 'SilentiumPC', 'Silverstone', 'sohoo', 'Solid Gear', 'Sparkle',
  'StarTech', 'Sunbeam', 'Super Flower', 'Tacens', 'Tecnoware', 'Thermalright', 'Thermaltake', 'Thortech', 'Topower', 'TUNIQ', 'Ultra', 'Vetroo',
  'Vida', 'VisionTek', 'VIVO', 'XClio', 'XFX', 'Xigmatek', 'Xilence', 'Xion', 'YEYIAN', 'Zalman']
  .map((b) => ({
    ADATA: brand(b, /\badata\b|\bxpg\b/), Asus: brand(b, /\basus\b|\brog\b|\btuf\b/), Gigabyte: brand(b, /gigabyte|aorus/), 'be quiet!': brand(b, /be ?quiet/),
    // "FSP1200-50FS" joins the maker to the model; Scan writes "In-Win".
    'FSP Group': brand(b, /\bfsp(?![a-z])/), Silverstone: brand(b, /silver ?stone/), 'G.Skill': brand(b, /g\.? ?skill/), 'In Win': brand(b, /\bin[ -]?win\b/),
    'PC Power & Cooling': brand(b, /pc power (&|and) cooling/), ENDORFY: brand(b, /\bendorfy\b/),
    // Common words that are also makers count only at the start of a name.
    Ultra: brand(b, /^ultra\b/), Apex: brand(b, /^apex\b/), Enhance: brand(b, /^enhance\b/), ABS: brand(b, /^abs\b/), 'High Power': brand(b, /^high power\b/),
  } as Record<string, Brand>)[b] ?? brand(b))
/** "80 Plus White" is what some makers call the plain 80 Plus rating, so it is 80+, not a grade of its own. */
const EFFICIENCY = ['80+ Titanium', '80+ Platinum', '80+ Gold', '80+ Silver', '80+ Bronze', '80+ Standard', '80+']
const PSU_FORMS = ['ATX', 'SFX', 'TFX', 'Mini-ITX', 'Flex ATX', 'ATX/EPS', 'SFX-L']
const PSU: FilterSet[] = [
  { ...brandFilter(PSU_MAKERS), label: 'Manufacturer', order: 'popular', help: 'Who made the supply. Supplies from other makers are under Misc at the bottom.' },
  { kind: 'range', key: 'wattage', label: 'Wattage', unit: 'W', help: 'The most power the supply can deliver.', value: (f) => num(f.specs.wattage) },
  {
    // Set when the site is published (derive/products.ts), from the SPL tier table, which stays out of the page itself.
    key: 'tier', label: 'SPL Tier List', options: ['A', 'B', 'C', 'D', 'E', 'F'], display: 'tiles',
    help: 'Tier on the SPL PSU Tier List by Cultists Network (CC BY-NC-SA 4.0): A is best, F is to be avoided. Only supplies the list names have a tier.',
    classify: () => null,
  },
  {
    key: 'modular', label: 'Modularity', options: ['Full', 'Non-Modular', 'Semi-Modular'], display: 'tiles',
    help: 'Full: every cable unplugs. Semi: the main cables are fixed. Non-modular: all cables are fixed.',
    classify: (f) => {
      const said = String(f.specs.modular ?? '').toLowerCase()
      const read = (t: string) => (/\b(non|nicht|not)[ -]?modular/.test(t) ? 'Non-Modular' : /semi[ -]?modular|teil[ -]?modular/.test(t) ? 'Semi-Modular'
        : /\bfull(y)?[ -]?modular|voll[ -]?modular|vollst(ä|ae)ndig modular/.test(t) ? 'Full' : null)
      return said.startsWith('full') ? 'Full' : said.startsWith('semi') ? 'Semi-Modular' : said.startsWith('non') ? 'Non-Modular' : fromText(f, read)
    },
  },
  {
    key: 'efficiency', label: 'Efficiency', options: EFFICIENCY, order: 'popular', help: 'The 80 PLUS rating: how little power is lost as heat. Titanium is best.',
    classify: (f) => {
      if (typeof f.specs.efficiency === 'string') return /white/i.test(f.specs.efficiency) ? '80+' : listed(EFFICIENCY, f.specs.efficiency)
      const grade = (g: string | undefined) => {
        const k = (g ?? '').toLowerCase()
        return k.startsWith('platin') ? '80+ Platinum' : k.startsWith('titan') ? '80+ Titanium' : k === 'gold' ? '80+ Gold' : k === 'silver' ? '80+ Silver'
          : k === 'bronze' ? '80+ Bronze' : k === 'white' ? '80+' : k === 'standard' ? '80+ Standard' : null
      }
      return fromText(f, (t) => {
        const m = t.match(/80\s?(?:\+|plus)\s?(bronze|silver|gold|platinum|platin|titanium|titan|white|standard)?/)
        if (m) return grade(m[1]) ?? '80+'
        return grade(t.match(/\b(bronze|silver|gold|platinum|platin|titanium)\b/)?.[1])
      })
    },
  },
  {
    key: 'formFactor', label: 'Form Factor', options: PSU_FORMS, help: 'The supply\'s size. ATX fits most cases; SFX and SFX-L are for small ones.',
    classify: (f) => {
      if (typeof f.specs.formFactor === 'string') return listed(PSU_FORMS, f.specs.formFactor)
      return fromText(f, (t) => (/sfx-?l\b/.test(t) ? 'SFX-L' : /\bsfx\b/.test(t) ? 'SFX' : /\btfx\b/.test(t) ? 'TFX' : /flex[ -]?atx/.test(t) ? 'Flex ATX'
        : /\batx/.test(t) ? 'ATX' : null))
    },
  },
  { kind: 'range', key: 'length', label: 'Length', unit: 'mm', help: 'How deep the supply is. Check it fits your case.', value: (f) => num(f.specs.length) },
  {
    // Fanless supplies always say so.
    key: 'fanless', label: 'Fanless', options: ['No', 'Yes'], help: 'Fanless supplies are silent but come in lower wattages.',
    // Only what the name or a title says: the catalogue also marks supplies whose fan stops at low load (Dark Power 14).
    classify: (f) => (f.texts.some((t) => /fanless|\bpassive\b|passiv gek(ü|ue)hlt|l(ü|ue)fterlos/.test(t)) ? 'Yes' : 'No'),
  },
  {
    key: 'colour', label: 'Colors', options: COLOURS, display: 'swatches', tiles: 4, help: 'The colours of the supply. RGB means it has lighting.',
    classify: (f) => {
      const said = String(f.specs.color ?? '').split(' / ').filter(Boolean).map((c) => listed(COLOURS, c)!)
      const read = f.texts.flatMap((t) => [/\bwhite\b|wei(ß|ss)|\bsnow\b/.test(t) ? 'White' : null, /\bblack\b|schwarz/.test(t) ? 'Black' : null])
      const out = new Set([...(said.length ? said : read.filter((c): c is string => !!c)), ...(f.texts.some((t) => /\ba?rgb\b/.test(t)) ? ['RGB'] : [])])
      return out.size ? [...out] : null
    },
  },
]

/** Spellings shops use for makers of coolers and cases. */
const SHARED_MAKERS: Record<string, Brand> = {
  ASUS: brand('ASUS', /\basus\b|\brog\b|\btuf gaming\b/), 'be quiet!': brand('be quiet!', /be ?quiet/), Gigabyte: brand('Gigabyte', /gigabyte|aorus/),
  'ID-COOLING': brand('ID-COOLING', /\bid[ -]?cooling\b/), 'In Win': brand('In Win', /\bin[ -]?win\b/), 'FSP Group': brand('FSP Group', /\bfsp(?![a-z])/),
  Silverstone: brand('Silverstone', /silver ?stone/), 'G.SKILL': brand('G.SKILL', /g\.? ?skill/), darkFlash: brand('darkFlash', /dark ?flash/),
  'Gelid Solutions': brand('Gelid Solutions', /\bgelid\b/), 'Iceberg Thermal': brand('Iceberg Thermal', /\biceberg\b/), EK: brand('EK', /\bek(?:-|\s?water)|\bekwb\b|^ek\b/),
  'Formula V Line': brand('Formula V Line', /formula ?v\b/), 'DAN Cases': brand('DAN Cases', /\bdan[ -]?cases?\b|\bdan a4\b/), DeepCool: brand('DeepCool', /deep ?cool/),
  Alpenföhn: brand('Alpenföhn', /alpenf(ö|oe)hn/), 'Lian Li': brand('Lian Li', /lian[ -]?li\b/), 'Cooler Master': brand('Cooler Master', /cooler ?master/),
  // Common words that are also makers count only at the start of a name.
  Ultra: brand('Ultra', /^ultra\b/), Apex: brand('Apex', /^apex\b/), Tempest: brand('Tempest', /^tempest\b/), Genesis: brand('Genesis', /^genesis\b/),
  Armoury: brand('Armoury', /^armoury\b/), Valkyrie: brand('Valkyrie', /^valkyrie\b/), HEC: brand('HEC', /^hec\b/), CiT: brand('CiT', /^cit\b/),
}
/** Makers of CPU coolers in the catalogue, with its two spellings of one maker merged; any other maker is misc. */
const COOLER_MAKERS: Brand[] = ['ABKONCORE', 'ADATA', 'Aerocool', 'aigo', 'Akasa', 'Alpenföhn', 'Alphacool', 'Antec', 'APNX', 'AQIRYS',
  'ARCTIC', 'ARESGAME', 'ASRock', 'ASUS', 'Azza', 'be quiet!', 'BitFenix', 'Cooler Master', 'Corsair', 'Cougar', 'CRYORIG', 'darkFlash', 'DeepCool',
  'Dracaena', 'Dynatron', 'EK', 'ENDORFY', 'Enermax', 'EVGA', 'Formula V Line', 'Fractal Design', 'FSP Group', 'GAMDIAS', 'GameMax', 'Gelid Solutions',
  'Geometric Future', 'Gigabyte', 'HYTE', 'Iceberg Thermal', 'IceGiant', 'ID-COOLING', 'In Win', 'Inter-Tech', 'iTek', 'Jonsbo', 'KOLINK',
  'LC-Power', 'Lian Li', 'Mars Gaming', 'Montech', 'MSI', 'Noctua', 'NoFan', 'Noua', 'NZXT', 'Ocypus', 'PC Cooler', 'Phanteks', 'RAIJINTEK',
  'Razer', 'Rosewill', 'SAMA', 'Sapphire', 'Scythe', 'SilentiumPC', 'Silverstone', 'TCOMAS', 'TEAMGROUP', 'Tempest', 'Thermalright', 'Thermaltake',
  'TRYX', 'upHere', 'Valkyrie', 'Vetroo', 'Xigmatek', 'Xilence', 'Yeston', 'YEYIAN', 'Zalman'].map((b) => SHARED_MAKERS[b] ?? brand(b))
/** Makers of cases in the catalogue, with its two spellings of one maker merged; any other maker is misc. */
const CASE_MAKERS: Brand[] = ['1STPLAYER', 'ABKONCORE', 'ABYSS-TR', 'Acer', 'ADATA', 'Aerocool', 'aigo', 'AMANSON', 'Anidees', 'Antec', 'Apevia',
  'Apex', 'APNX', 'AQIRYS', 'ARCTIC', 'Armoury', 'ASIAHORSE', 'ASUS', 'Athenatech', 'AvP', 'Azza', 'be quiet!', 'BGears', 'BitFenix', 'Chieftec',
  'CiT', 'Cooler Master', 'Cooltek', 'Corsair', 'Cougar', 'CyberPowerPC', 'DAN Cases', 'darkFlash', 'DARKROCK', 'DeepCool', 'DIYPC', 'eBlaztr',
  'Empire Gaming', 'ENDORFY', 'Enermax', 'EVGA', 'EVOLVEO', 'FOIFKIN', 'FormD', 'Formula V Line', 'Foxconn', 'Fractal Design', 'Frontier Technology',
  'FSP Group', 'G.SKILL', 'GALAX', 'GAMDIAS', 'GameMax', 'Genesis', 'Geometric Future', 'Gigabyte', 'Golden Field', 'HAVN', 'HEC', 'HG Computers',
  'HP', 'HYTE', 'iBUYPOWER', 'Inter-Tech', 'In Win', 'iStarUSA', 'iTek', 'Jonsbo', 'JOYJOM', 'KEDIERS', 'KOLINK', 'KRUX', 'Lazer3D', 'LC-Power',
  'Lian Li', 'Linkworld', 'Logisys', 'MagniumGear', 'Maingear', 'Mars Gaming', 'Montech', 'MOROVOL', 'MSI', 'MUSETEX', 'Nanoxia', 'NCASE',
  'nMEDIAPC', 'Noua', 'NOX', 'NZXT', 'Ocelot', 'OCPC', 'Ocypus', 'Okinos', 'PC Cooler', 'Phanteks', 'PrimoChill', 'Raidmax', 'RAIJINTEK', 'Razer',
  'RIOTORO', 'Rosewill', 'SaharaGaming', 'SAMA', 'SeaSonic', 'Segotep', 'Sentey', 'SHARKOON', 'SilentiumPC', 'Silverstone', 'SSUPD', 'Streacom',
  'Supermicro', 'Svive', 'Tecware', 'teenage engineering', 'Tempest', 'TGDGAMER', 'Thermaltake', 'Topower', 'TRYX', 'Ultra', 'UNYKAch', 'Vetroo',
  'Xigmatek', 'Xilence', 'Xion', 'YEYIAN', 'Zalman', 'ZZEW'].map((b) => SHARED_MAKERS[b] ?? brand(b))
/** A part's colours from the catalogue, else its titles; RGB when it has lighting. */
const colours = (label: string, help: string): ChoiceSet => ({
  key: 'colour', label, options: COLOURS, display: 'swatches', tiles: 4, help,
  classify: (f) => {
    const said = String(f.specs.color ?? '').split(' / ').filter(Boolean).map((c) => listed(COLOURS, c)!)
    const read = f.texts.flatMap((t) => [/\bwhite\b|wei(ß|ss)|\bsnow\b/.test(t) ? 'White' : null, /\bblack\b|schwarz/.test(t) ? 'Black' : null])
    const out = new Set([...(said.length ? said : read.filter((c): c is string => !!c)), ...(f.specs.rgb === true || f.texts.some((t) => /\ba?rgb\b/.test(t)) ? ['RGB'] : [])])
    return out.size ? [...out] : null
  },
})

const RADIATORS = ['120 mm', '140 mm', '240 mm', '280 mm', '360 mm', '420 mm', '480 mm']
const COOLER: FilterSet[] = [
  { ...brandFilter(COOLER_MAKERS), label: 'Manufacturer', order: 'popular', help: 'Who made the cooler. Coolers from other makers are under Misc at the bottom.' },
  {
    key: 'type', label: 'Type', options: ['Air', 'Liquid'], display: 'tiles',
    help: 'Air coolers are a heatsink with fans on the processor. Liquid (all-in-one) coolers pump water to a radiator you mount in the case.',
    classify: (f) => (f.specs.type === 'Air' || f.specs.type === 'Liquid' ? f.specs.type : null),
  },
  {
    key: 'radiator', label: 'Radiator size', options: RADIATORS, display: 'tiles',
    help: 'For liquid coolers: the radiator\'s length. Check the case has room for it; 240 and 360 mm are the most common.',
    classify: (f) => (num(f.specs.radiator) === null ? null : `${f.specs.radiator} mm`),
  },
  {
    key: 'socket', label: 'Socket', options: SOCKETS, help: 'The processor sockets the cooler fits, with the mounting parts in the box. Most fit all four.',
    classify: (f) => (typeof f.specs.sockets === 'string' ? f.specs.sockets.split(' / ').filter((s) => SOCKETS.includes(s)) : null),
  },
  { kind: 'range', key: 'height', label: 'Height', unit: 'mm', help: 'For air coolers: how tall it stands. Check it is under the case\'s maximum cooler height.', value: (f) => num(f.specs.height) },
  { kind: 'range', key: 'noise', label: 'Noise', unit: 'dB', help: 'The quietest the maker gives, in decibels. Lower is quieter.', value: (f) => num(f.specs.noise) },
  colours('Colors', 'The colours of the cooler. RGB means it has lighting.'),
]

const CASE_SIZES = ['Mid Tower', 'Full Tower', 'Mini Tower', 'Small Form Factor', 'Desktop', 'Test Bench']
const BOARD_SIZES = ['EATX', 'ATX', 'Micro ATX', 'Mini-ITX']
const PANELS = ['Tempered Glass', 'Mesh', 'Solid', 'Acrylic']
const CASE: FilterSet[] = [
  { ...brandFilter(CASE_MAKERS), label: 'Manufacturer', order: 'popular', help: 'Who made the case. Cases from other makers are under Misc at the bottom.' },
  {
    key: 'size', label: 'Size', options: CASE_SIZES, display: 'tiles', tiles: 4,
    help: 'Mid towers suit most builds; full towers take the largest boards and coolers; small form factor cases take Mini-ITX boards.',
    classify: (f) => (typeof f.specs.size === 'string' ? f.specs.size : null),
  },
  {
    key: 'board', label: 'Motherboard', options: BOARD_SIZES, display: 'tiles',
    help: 'The board sizes the case takes. A case that takes ATX also takes Micro ATX and Mini-ITX.',
    classify: (f) => (typeof f.specs.boards === 'string' ? f.specs.boards.split(' / ') : boardsFrom(typeof f.specs.board === 'string' ? f.specs.board : null)),
  },
  {
    key: 'sidePanel', label: 'Side panel', options: PANELS, help: 'What the side is made of. Glass shows the parts inside.',
    classify: (f) => {
      const said = String(f.specs.sidePanel ?? '').toLowerCase()
      return /glass/.test(said) ? 'Tempered Glass' : /acrylic/.test(said) ? 'Acrylic' : /mesh/.test(said) ? 'Mesh' : /solid|steel|alumin/.test(said) ? 'Solid' : null
    },
  },
  { kind: 'range', key: 'gpuLength', label: 'Max graphics card length', unit: 'mm', help: 'The longest graphics card that fits.', value: (f) => num(f.specs.gpuLength) },
  { kind: 'range', key: 'coolerHeight', label: 'Max CPU cooler height', unit: 'mm', help: 'The tallest air cooler that fits.', value: (f) => num(f.specs.coolerHeight) },
  {
    key: 'frontUsbC', label: 'Front USB-C', options: ['Yes', 'No'], help: 'A USB-C port on the front. It needs a matching header on the motherboard.',
    classify: (f) => yesNo(f.specs.frontUsbC) ?? (f.texts.some((t) => /usb[ -]?c\b|type[ -]?c\b/.test(t)) ? 'Yes' : null),
  },
  {
    key: 'psu', label: 'Power supply included', options: ['No', 'Yes'], help: 'Whether a power supply comes with the case. Most come without.',
    classify: (f) => yesNo(f.specs.psu) ?? (f.texts.some((t) => /\b(?:with|inkl\.?|incl\.?|mit)\s+(?:\d{3}\s?w\s+)?(?:psu|power supply|netzteil)|\b\d{3}\s?w\s+(?:psu|power supply|netzteil)/.test(t)) ? 'Yes' : null),
  },
  colours('Colors', 'The colours of the case. RGB means it has lighting.'),
]

export const FILTER_SETS: Record<Category, FilterSet[]> = { cpu: CPU, motherboard: MOTHERBOARD, ram: RAM, storage: STORAGE, gpu: GPU, psu: PSU, cooler: COOLER, case: CASE }

/**
 * The options each choice filter puts the part in, and the numbers the range filters read. A part the rules recognise
 * but that falls outside a filter's chosen options, such as a maker not on the list, is marked misc: the site hides
 * it unless the reader asks for misc parts.
 */
export function classify(category: Category, facts: Facts): { choices: Record<string, string[]>; numbers: Record<string, number>; why: string[] } {
  const choices: Record<string, string[]> = {}
  const numbers: Record<string, number> = {}
  /** Why the part is misc, one line per filter that put it there. */
  const why: string[] = []
  for (const set of FILTER_SETS[category]) {
    if (set.kind === 'range') {
      const n = set.value(facts)
      if (n !== null) numbers[set.key] = n
      continue
    }
    const v = set.classify(facts)
    const given = Array.isArray(v) ? v : v === null ? [] : [v]
    const placed = given.filter((o) => set.options.includes(o))
    if (placed.length) choices[set.key] = placed
    else if (given.length || set.key === 'brand') {
      choices.misc = ['Yes']
      const named = given.filter((g) => g !== 'Other')
      why.push(named.length ? `${set.label}: ${named.map((g) => `"${g}"`).join(', ')} ${named.length > 1 ? 'are' : 'is'} not one of the options` : `${set.label}: not on the list or not recognised`)
    }
  }
  return { choices, numbers, why }
}
