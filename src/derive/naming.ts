import { cpuModel } from '../shared/filters.ts'
import type { Category } from '../shared/types.ts'
import type { Specs } from './specs.ts'

/**
 * The name the site shows: the maker, then the facts that tell parts apart in a fixed order for each category, then the
 * model words left in the catalogue name or shop title once those facts are taken out. Facts not known are left out.
 *   CPU          maker, series, name                              AMD Ryzen 7 9800X3D
 *   Motherboard  maker, chipset, memory type, WiFi, model         ASUS B760 DDR5 WiFi 6E TUF GAMING PLUS
 *   RAM          maker, modules x size, type, speed, model        Corsair 2x16GB DDR4 3200MHz Vengeance RGB Pro
 *   Storage      maker, capacity, form factor, type, model        Patriot 512GB M.2-2280 SSD P300
 *   GPU          maker, chipset, memory, memory type, model       Gigabyte GeForce RTX 5090 32GB GDDR7 AORUS MASTER
 *   PSU          maker, wattage, efficiency, modularity, model    Montech 850W 80+ Gold Fully Modular CENTURY
 *   CPU cooler   maker, radiator and type, model                  ARCTIC 360mm AIO Liquid Freezer III Pro
 *   Case         maker, largest board, size, model                Lian Li ATX Mid Tower LANCOOL 216 White
 */
export function partName(category: Category, brand: string, source: string, specs: Specs, filters: Record<string, string[]>): string {
  const { lead, model } = nameParts(category, brand, source, specs, filters)
  return join([lead, model])
}

/** The name in two parts: the maker and facts (shown bold), and the model words after them (shown plain; empty for CPUs). */
export function nameParts(category: Category, brand: string, source: string, specs: Specs, filters: Record<string, string[]>): { lead: string; model: string } {
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
  const num = (v: unknown) => (typeof v === 'number' && v > 0 ? v : null)
  const pick = (key: string) => filters[key]?.[0] ?? null

  if (category === 'cpu') {
    const m = cpuModel(source.toLowerCase())
    if (m) {
      const name = `${m.number}${m.letters.toUpperCase()}`
      const series = m.family === 'Ryzen' ? `Ryzen ${m.tier} ${name}` : m.family === 'Ultra' ? `Core Ultra ${m.tier} ${name}` : `Core i${m.tier}-${name}`
      return { lead: `${m.maker} ${series}`, model: '' }
    }
    // Athlon, Pentium and Celeron: the line and the model number ("AMD Athlon 3000G", "Intel Pentium Gold G7400").
    const other = source.match(/\b(athlon|pentium|celeron)(?:®|\(r\))?\s+(?:(gold|silver|x4)\s+)?([a-z]?\d{3,4}[a-z]{0,2})\b/i)
    if (other) {
      const cap = (w: string) => w.length <= 2 ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1).toLowerCase()
      const line = cap(other[1]!)
      return { lead: join([line === 'Athlon' ? 'AMD' : 'Intel', line, other[2] ? cap(other[2]) : null, other[3]!.toUpperCase()]), model: '' }
    }
    return { lead: join([brand, model(source, brand, CPU_WORDS)]), model: '' }
  }
  if (category === 'motherboard') {
    const chipset = pick('chipset') ?? str(specs.chipset)
    const wifi = pick('wifi')
    const facts = [chipset, pick('memoryType') ?? str(specs.memoryType),
      !wifi || wifi === 'None' ? null : wifi.startsWith('Wi-Fi,') ? 'WiFi' : wifi.replace('Wi-Fi', 'WiFi')]
    // The catalogue writes some boards "A520 M K V2" or "X570 I AORUS" for the A520M K V2 and X570I AORUS.
    const joined = chipset ? source.replace(new RegExp(`(?<![\\w-])(${escape(chipset)})\\s+([MI])(?=[\\s/-]|$)`, 'i'), '$1$2') : source
    return { lead: join([brand, ...facts]), model: model(joined, brand, [...(chipset ? [word(chipset)] : []), ...BOARD_WORDS]) }
  }
  if (category === 'ram') {
    const capacity = num(specs.capacity)
    const sticks = Number(String(specs.modules ?? '').match(/^(\d+) x/)?.[1] ?? pick('sticks') ?? 0)
    const size = String(specs.modules ?? '').match(/x (\d+) GB/)?.[1] ?? (sticks && capacity ? String(capacity / sticks) : null)
    const speed = num(specs.speed)
    // A kit that does not say how many sticks it has is taken as one stick.
    const facts = [sticks && size ? `${sticks}x${size}GB` : capacity ? `1x${capacity}GB` : null, pick('type') ?? str(specs.type), speed ? `${speed}MHz` : null]
    return { lead: join([brand, ...facts]), model: model(source, brand, RAM_WORDS) }
  }
  if (category === 'storage') {
    const gb = num(specs.capacity)
    const facts = [gb ? (gb >= 1000 ? `${+(gb / 1000).toFixed(3)}TB` : `${gb}GB`) : null, str(specs.formFactor) ?? pick('formFactor'), str(specs.type) ?? pick('type')]
    return { lead: join([brand, ...facts]), model: model(source, brand, DRIVE_WORDS) }
  }
  if (category === 'gpu') {
    const chipset = pick('chipset') ?? str(specs.chipset)
    const vram = num(specs.vram)
    const facts = [chipset, vram ? `${vram}GB` : null, pick('vramType') ?? str(specs.vramType)]
    const chip = chipset ? [new RegExp(`\\b(?:geforce\\s*|radeon\\s*|arc\\s*)?${chipset.replace(/^(GeForce|Radeon|Arc)\s+/, '').split(/\s+/).map(escape).join('\\s*')}\\b`, 'gi')] : []
    return { lead: join([brand, ...facts]), model: model(source, brand, [...chip, ...GPU_WORDS]) }
  }
  if (category === 'cooler') {
    const type = pick('type') ?? str(specs.type)
    const radiator = num(specs.radiator)
    const facts = [type === 'Liquid' ? (radiator ? `${radiator}mm AIO` : 'AIO') : type === 'Air' ? 'Air Cooler' : null]
    // The radiator size is in the lead, so "Liquid Freezer III 360" loses its 360.
    const size = radiator ? [new RegExp(`(?<![\\w.,])${radiator}(?:\\s?mm\\b|(?![\\w.,]))`, 'g')] : []
    return { lead: join([brand, ...facts]), model: model(source, brand, [...size, ...COOLER_WORDS]) }
  }
  if (category === 'case') {
    const facts = [pick('board') ?? str(specs.board), pick('size') ?? str(specs.size)]
    return { lead: join([brand, ...facts]), model: model(source, brand, CASE_WORDS) }
  }
  const watts = num(specs.wattage)
  const modular = pick('modular')
  const facts = [watts ? `${watts}W` : null, pick('efficiency'), modular === 'Full' ? 'Fully Modular' : modular]
  return { lead: join([brand, ...facts]), model: model(source, brand, PSU_WORDS) }
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const word = (s: string) => new RegExp(`(?<![\\w-])${escape(s)}(?![\\w-])`, 'gi')
const join = (parts: (string | null)[]) => parts.filter(Boolean).join(' ')

/** A shop title goes on to describe the part ("… Graphics Card with …"); the model ends where that starts. */
const CUT = /,(?!\d)|\s[-–|]\s|\b(?:with|for|graphics card|grafikkarte|video card|power supply|netzteil|motherboard|mainboard|processor|prozessor|desktop|internal|interne|solid state|hard drive|hard disk|disk drive|(?:nas-)?festplatte|interner speicher|memory|arbeitsspeicher|gaming pc)\b/i
const COMMON = [/\b(?:certified|edition|kit|retail|boxed|oem|tray)\b/gi, /\((?:[^()]*)\)/g, /[™®©]/g]
const CPU_WORDS = [/\b\d+[- ]core\b/gi]
const BOARD_WORDS = [
  /\b(?:amd|intel)\b/gi, /\b(?:socket\s*)?(?:am[45]|lga\s?1[78]\d\d)\b/gi, /\bd?dr[45]\b|\bd[45]\b/gi,
  /(?<![\w-])(?:e-?atx|(?:micro|m|µ|u)[- ]?atx|mini[- ]?itx|itx|atx)(?![\w-])/gi, /\bwi-?fi\s?(?:[67]e?|7)?\b/gi, /\bwifi[67]e?\b/gi,
]
const RAM_WORDS = [
  /\bddr[45](?:[- ]\d{4})?\b/gi, /\b\d{4}\s?(?:mhz|mt\/s)\b/gi, /\bcl\s?\d{2}\b/gi, /\b\d+\s?x\s?\d+\s?gb\b/gi, /\b\d+\s?gb\b/gi,
  /\b(?:u?dimm|288-pin|desktop|ram)\b/gi, /\b(?:xmp|expo)(?:\s?\/\s?(?:xmp|expo))?\b/gi, /\b(?:dual|quad)(?:[- ]?(?:channel|kit))?(?:-|\b)/gi, /\bc\d{2}\b/gi,
]
const DRIVE_WORDS = [
  /\bsata(?:\s?(?:\d(?:\.\d)?\s?gb\/s|iii|ii|3))?(?![\w/])/gi,/\b\d+(?:[.,]\d+)?\s?(?:gb|tb|to)\b/gi, /\b(?:ssd|hdd|sshd)\b/gi, /\bm\.2(?:[- ]?22\d{2,3})?\b/gi, /\b22(?:30|42|60|80|110)\b/g,
  /\b[23][.,]5(?:"|''|”|[\s-]?inch\b|in\b|\s?zoll\b)?(?:\s?\/\s?\d+(?:[.,]\d+)?\s?mm\b)?/gi, /\b[68][.,][39]\s?cm\b/gi, /\b(?:pcie|pci express|nvme|gen\s?\d)\b/gi, /\b\d\.\d\b/g, /\bx[1-4]\b/gi,
  /\b\d{4,5}\s?rpm\b/gi, /\b3d\s?nand\b/gi, /\bseri(?:e|al)\s?ata(?:\s?(?:iii|ii|3))?\b/gi, /\b(?:v-?nand|[mtq]lc)\b/gi, /\b\d{3,5}\s?mb\/s(?!\w)/gi, /\b(?:read|write)\b/gi,
]
const GPU_WORDS = [/\b(?:amd|nvidia|intel)\b/gi, /\b\d{1,2}\s?gb?\b/gi, /\bg?ddr\dx?\b/gi, /\bpci-?e(?:xpress)?(?:\s?\d(?:\.\d)?)?\b/gi]
const PSU_WORDS = [
  /\b(?:gaming\s+)?(?:psu|pc)\b/gi,
  /\b\d{3,4}\s?w(?:att)?\b/gi, /\b80\s?(?:\+|plus)(?:\s?(?:titanium|platinum|gold|silver|bronze|white|standard))?/gi,
  /\b(?:titanium|platinum|gold|silver|bronze)\b/gi, /\b(?:fully|full|semi|non)[- ]?modular\b|\bmodular\b/gi, /(?<![\w-])atx(?:\s?3(?:\.\d)?)?(?!\w)(?!-[a-z])/gi, /\bpcie\s?5(?:\.\d)?\b/gi,
]

const COOLER_WORDS = [
  /\b(?:cpu|processor|prozessor)?[ -]?(?:air|liquid|water|wasser|luft|fl(?:ü|ue)ssig)?[ -]?(?:cooler|cooling|k(?:ü|ue)hler|k(?:ü|ue)hlung|l(?:ü|ue)fter)s?\b/gi,
  /\b(?:aio|all[ -]in[ -]one)\b/gi, /\b(?:air|water)\b/gi, /\b\d{1,3}(?:[.,]\d+)?\s?(?:mm|cfm|dba?|rpm)\b/gi,
  /\b(?:intel|amd|am[45]|lga\s?\d{4})(?:\s?(?:\/|&|and|und)\s?(?:intel|amd|am[45]|lga\s?\d{4}))*\b/gi, /\b(?:single|dual|twin)[ -]tower\b/gi,
]
const CASE_WORDS = [
  /(?<![\w-])(?:e-?atx|(?:micro|m|µ|u)[- ]?atx|mini[- ]?itx|itx|atx)(?![\w-])/gi, /\b(?:mid|midi|full|mini|big|micro|super|slim)?[ -]?tower\b/gi,
  /\b(?:desktop|htpc|computer|high-airflow)\b/gi, /\b(?:pc[ -]?)?(?:gaming[ -]?)?(?:case|geh(?:ä|ae)use|chassis)\b/gi,
  /\b(?:tinted[ -])?(?:tempered[ -]glass|glass|glas|tg|acrylic)(?:[ -](?:side[ -])?(?:panel|window))?\b/gi, /\b(?:mesh|solid)[ -](?:side[ -])?panel\b/gi, /\bwindow\b/gi,
  // What a catalogue name adds after the colour: the front ports and a bundled supply.
  /\b(?:and\s+)?usb\b.*$/gi, /\bw\/.*$/gi,
]

/** What is left of the name once the maker and the facts shown before it are taken out: at most five words. */
function model(source: string, brand: string, words: RegExp[]): string {
  // The model is the first stretch with words in it: "Prozessor AMD Athlon 3000G" starts with a describing word.
  let s = source.split(CUT).find((part) => part.trim()) ?? ''
  for (const re of [word(brand), word(brand.replace(/[\s-]/g, '')), ...words, ...COMMON]) s = s.replace(re, ' ')
  // A word cut off at its dash ("NAS-" from "NAS-Festplatte") loses the dash.
  const words5 = s.replace(/(^|\s)[-–|,+]+(?=\s|$)/g, ' ').replace(/(?<=\w)[-–]+(?=\s|$)/g, '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 5).join(' ')
  return words5.replace(/^(?:\/\s*)+|(?:\s*\/)+$|\s*\($/g, '').replace(/(?:\s\/)+(?=\s\/)/g, '').trim()
}
