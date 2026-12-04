import type { Part } from '../catalog/catalog.ts'
import type { Category } from '../shared/types.ts'

export type Specs = Record<string, string | number | boolean | null>

type Raw = Record<string, unknown>
const raw = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {})
/** OpenDB writes 0 for "unknown" in measurements. */
const num = (v: unknown): number | null => (typeof v === 'number' && v > 0 ? v : null)
const count = (v: unknown): number | null => (typeof v === 'number' ? v : null)
const str = (v: unknown): string | null => (typeof v === 'string' && v && v !== 'Unknown' && v !== 'None' ? v : null)
const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null)
const sum = (o: Raw, pattern: RegExp): number | null => {
  const values = Object.entries(o).filter(([k, v]) => pattern.test(k) && typeof v === 'number').map(([, v]) => v as number)
  return values.length ? values.reduce((a, b) => a + b, 0) : null
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
const colors = (v: unknown): string | null => (Array.isArray(v) && v.length ? v.map((c) => capital(String(c))).sort().join(' / ') : null)
const plain = (s: string) => s.replace(/[™®©]/g, '').replace(/\s+/g, ' ')
const pick = (s: string, re: RegExp): string | null => s.match(re)?.[1] ?? null
const pickNum = (s: string, re: RegExp): number | null => {
  const v = pick(s, re)
  return v ? Number(v.replace(',', '.')) || null : null
}

const BRANDS: [RegExp, string][] = [
  [/^asus\b/i, 'ASUS'], [/^gigabyte\b/i, 'Gigabyte'], [/^asrock\b/i, 'ASRock'], [/^msi\b/i, 'MSI'], [/^zotac\b/i, 'Zotac'],
  [/^be quiet!?/i, 'be quiet!'], [/^(wd|western digital)\b/i, 'Western Digital'], [/^(team ?group|team)\b/i, 'TeamGroup'],
  [/^g\.?skill\b/i, 'G.Skill'], [/^cooler master\b/i, 'Cooler Master'], [/^fractal( design)?\b/i, 'Fractal Design'],
  [/^silicon power\b/i, 'Silicon Power'], [/^lian[ -]li\b/i, 'Lian Li'], [/^v-?color\b/i, 'V-Color'], [/^seasonic\b/i, 'Seasonic'],
  [/^klevv\b/i, 'Klevv'], [/^adata\b/i, 'ADATA'], [/^pny\b/i, 'PNY'], [/^xfx\b/i, 'XFX'], [/^kfa2\b/i, 'KFA2'], [/^amd\b/i, 'AMD'],
  [/^inno3d\b/i, 'Inno3D'], [/^powercolor\b/i, 'PowerColor'], [/^sandisk\b/i, 'SanDisk'], [/^silverstone\b/i, 'SilverStone'], [/^aorus\b/i, 'Gigabyte'],
]
export function brandOf(name: string): string {
  const s = plain(name).trim()
  const known = BRANDS.find(([re]) => re.test(s))?.[1]
  if (known) return known
  const first = s.split(' ')[0] ?? ''
  return first === first.toUpperCase() && first.length > 4 ? capital(first) : first
}

const SOCKET_OF: Record<string, string> = Object.fromEntries([
  ...['A320', 'B350', 'X370', 'B450', 'X470', 'A520', 'B550', 'X570'].map((c) => [c, 'AM4']),
  ...['A620', 'B650', 'B650E', 'X670', 'X670E', 'B840', 'B850', 'X870', 'X870E'].map((c) => [c, 'AM5']),
  ...['H610', 'B660', 'H670', 'Z690', 'Q670', 'W680', 'B760', 'H770', 'Z790'].map((c) => [c, 'LGA 1700']),
  ...['H810', 'B860', 'Z890', 'Q870', 'W880'].map((c) => [c, 'LGA 1851']),
])
const RECENT_SOCKETS = new Set(Object.values(SOCKET_OF))

export function cpuLine(s: string): string | null {
  // Some Amazon sellers write "Ryzensets 7".
  const m = s.replace(/\bRyzen\w+ ([3579])\b/i, 'Ryzen $1').match(/\b(Ryzen [3579]|Core Ultra [3579]|Core i[3579]|Athlon|Pentium|Celeron)\b/i)
  return m ? m[1]!.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/ I(\d)/, ' i$1') : null
}
export function cpuSocket(s: string): string | null {
  const said = s.match(/\b(?:Socket|Sockel)?\s*(AM[45]|LGA\s?1700|LGA\s?1851)\b/i)?.[1]
  if (said) return said.toUpperCase().replace(/^LGA\s?/, 'LGA ')
  if (/threadripper|epyc|xeon/i.test(s)) return null
  const ryzen = Number(pick(s, /ryzen [3579] (?:pro )?(\d)\d{3}/i))
  if (ryzen) return ryzen <= 5 ? 'AM4' : 'AM5'
  if (/core i[3579][ -]1[234]\d{3}/i.test(s)) return 'LGA 1700'
  return /core ultra [3579] 2\d{2}/i.test(s) ? 'LGA 1851' : null
}
export function gpuChip(s: string): { chipset: string; maker: string } | null {
  const m = s.match(/\b(rtx|rx|arc)?[ -]?([ab]?\d{3,4})[ -]?(ti[ -]?super|ti|super|xtx|xt|gre)?(?![a-z0-9])/i)
  if (!m) return null
  for (const x of s.matchAll(/\b(rtx|rx|arc)?[ -]?([ab]?\d{3,4})[ -]?(ti[ -]?super|ti|super|xtx|xt|gre)?(?![a-z0-9])/gi)) {
    const family = x[1]?.toLowerCase()
    const model = x[2]!.toUpperCase()
    const suffix = (x[3] ?? '').replace(/-/g, ' ').replace(/ti ?super/i, 'Ti SUPER').replace(/^(super|xtx|xt|gre)$/i, (t) => t.toUpperCase()).replace(/^ti$/i, 'Ti')
    const name = (prefix: string) => `${prefix} ${model}${suffix ? ` ${suffix}` : ''}`
    if (family === 'rtx' && /^[345]0[5-9]0$/.test(model)) return { chipset: name('GeForce RTX'), maker: 'NVIDIA' }
    if ((family === 'rx' || (!family && /^X/.test(suffix))) && /^[679]\d{3}$/.test(model)) return { chipset: name('Radeon RX'), maker: 'AMD' }
    if (family === 'arc' && /^[AB]\d{3}$/.test(model)) return { chipset: name('Arc'), maker: 'Intel' }
  }
  return null
}

/** What can be read from a shop's title. Unknown values are null or absent. */
export function titleSpecs(category: Category, title: string): Specs {
  const s = plain(title)
  switch (category) {
    case 'cpu': {
      const words = ['two', 'four', 'six', 'eight', 'ten', 'twelve', 'fourteen', 'sixteen']
      const word = s.match(/\b(two|four|six|eight|ten|twelve|fourteen|sixteen) core\b/i)?.[1]?.toLowerCase()
      return {
        line: cpuLine(s), socket: cpuSocket(s), cores: word ? (words.indexOf(word) + 1) * 2 : null,
        packaging: /\btray\b/i.test(s) ? 'Tray' : /\bboxed\b|\bbox\b|\bretail\b/i.test(s) ? 'Boxed' : null,
      }
    }
    case 'motherboard': {
      const chipset = s.match(/(?<![A-Z0-9])([ABHQWXZ]\d{3}E?)(?![0-9])/)?.[1] ?? null
      const form = /mini[ -]?itx/i.test(s) ? 'Mini-ITX' : /e-?atx/i.test(s) ? 'EATX' : /(micro|[µu]|m)[ -]?atx/i.test(s) ? 'Micro ATX'
        : /\batx\b/i.test(s) ? 'ATX' : /[ABHQWXZ]\d{3}E?M\b/.test(s) ? 'Micro ATX' : /[ABHQWXZ]\d{3}E?-?I\b/.test(s) ? 'Mini-ITX' : null
      return {
        chipset, socket: chipset ? (SOCKET_OF[chipset] ?? null) : null, formFactor: form,
        memoryType: s.match(/DDR[45]/i)?.[0].toUpperCase() ?? (/\bD4\b/.test(s) ? 'DDR4' : /\bD5\b/.test(s) ? 'DDR5' : null),
        wifi: /wi-?fi/i.test(s) ? true : null,
      }
    }
    case 'ram': {
      const kit = s.match(/(\d)\s?x\s?(\d{1,3})\s?GB/i) ?? null
      const sizes = [...s.matchAll(/(?<![\dx.])(\d{1,4})\s?GB\b/gi)].map((m) => Number(m[1]))
      const total = kit ? Number(kit[1]) * Number(kit[2]) : sizes.length ? Math.max(...sizes) : null
      return {
        type: s.match(/DDR\d/i)?.[0].toUpperCase() ?? null, capacity: total,
        speed: pickNum(s, /(?<!\d)([2-9]\d{3})(?!\d)/), modules: kit ? `${kit[1]} x ${kit[2]} GB` : null,
        cl: pickNum(s, /\bC(?:L)?(\d{2})\b/i), rgb: /rgb/i.test(s) ? true : null,
      }
    }
    case 'storage': {
      // Not "6 Gb/s", a link speed. French titles write "2To"; Synology model codes end in the size, "HAT3310-16T".
      // A match never starts inside a number ("1.024TB" is not 24TB). Three decimals are a thousands mark in GB
      // ("1.000 GB") and decimals in TB ("1.024TB").
      const m = s.match(/(?<![\d.,])(\d{1,4}(?:[.,]\d{1,3})?)\s?(TB|GB|To)\b(?!\/s)/i) ?? s.match(/-(\d{1,2})(T)\b/)
      const pcie = pick(s, /pci-?e\s?(?:express )?([345]\.0)/i)
      const sata = /\bsata\b/i.test(s)
      // "22330" is a typo for 2230 seen in Amazon titles.
      const m2 = s.match(/M\.?2[ -]?(22\d{2,3})/i)?.[1]?.replace(/^22330$/, '2230')
      const ssd = /\bssd\b|solid state|nvme/i.test(s)
      return {
        type: ssd ? 'SSD' : /\bhdd\b|festplatte|hard drive|rpm/i.test(s) ? 'HDD' : null,
        capacity: m ? (/^t/i.test(m[2]!) ? Math.round(Number(m[1]!.replace(',', '.')) * 1000)
          : Number(/[.,]\d{3}$/.test(m[1]!) ? m[1]!.replace(/[.,]/, '') : m[1]!.replace(',', '.'))) : null,
        formFactor: m2 ? `M.2-${m2}` : /3[.,]5\s?("|inch|zoll)/i.test(s) ? '3.5"' : /2[.,]5\s?("|inch|zoll)/i.test(s) ? '2.5"' : null,
        interface: pcie ? `M.2 PCIe ${pcie} x4` : sata ? (m2 ? 'M.2 SATA' : 'SATA 6.0 Gb/s') : null,
        nvme: /nvme/i.test(s) ? true : sata ? false : null, rpm: pickNum(s, /(\d{4,5})\s?rpm/i),
      }
    }
    case 'gpu': {
      const chip = gpuChip(s)
      const sizes = [...s.matchAll(/(?<![\dx.])(\d{1,2})\s?GB?\b/gi)].map((m) => Number(m[1])).filter((n) => n >= 4)
      return { chipset: chip?.chipset ?? null, maker: chip?.maker ?? null, vram: sizes.length ? Math.max(...sizes) : null, vramType: s.match(/GDDR\dX?/i)?.[0].toUpperCase() ?? null }
    }
    case 'psu': {
      // "White" is often the supply's colour, so it is a grade only straight after "80 Plus".
      const grade = s.match(/80\s?(?:\+|plus)\s?(Bronze|Silver|Gold|Platinum|Titanium|White)\b/i) ?? s.match(/\b(Bronze|Silver|Gold|Platinum|Titanium)\b/i)
      return {
        wattage: pickNum(s, /(?<!\d)(\d{3,4})\s?(?:W|Watt)\b/i),
        // "80 Plus White" is the plain 80 Plus rating.
        efficiency: grade && /80\s?(\+|plus)/i.test(s) ? (/^white$/i.test(grade[1]!) ? '80+' : `80+ ${capital(grade[1]!)}`) : null,
        formFactor: /sfx-l/i.test(s) ? 'SFX-L' : /\bsfx\b/i.test(s) ? 'SFX' : /\batx\b/i.test(s) ? 'ATX' : null,
      }
    }
  }
}

/** Whether a listing belongs on the site: recent, new, desktop. */
export function inScope(category: Category, title: string, specs: Specs): boolean {
  switch (category) {
    case 'cpu':
      // A processor names its line; frames, coolers and trays only name a socket.
      // Ryzen 1000 and 2000 (2017–2018) fit AM4 but are older than the owner tracks.
      return RECENT_SOCKETS.has(String(specs.socket)) && specs.line !== null && !/epyc|xeon|threadripper/i.test(title)
        && !/\bryzen\s?[3579]\s?(?:pro\s)?[12]\d{3}(?!\d)/i.test(title)
        && !/contact frame|clamshell|protector|air cooler|luftk(ü|ue)hler|liquid cooler|wasserk(ü|ue)hl|heatsink|k(ü|ue)hlk(ö|oe)rper(?! enthalten)/i.test(title)
    case 'motherboard':
      return RECENT_SOCKETS.has(String(specs.socket)) && !/water ?block|monoblock|wasserk(ü|ue)hl/i.test(title)
    case 'ram':
      return /^DDR[45]$/.test(String(specs.type)) && specs.capacity !== null && !/\br-?dimm\b|registered|ecc reg|so-?dimm/i.test(title)
    case 'storage':
      // Not diskless NAS boxes or cards that hold drives ("4 x NVMe M.2 SSD Slots").
      return specs.capacity !== null && !/extern|portable|enclosure|gehäuse|\bdock|\bkabel\b|\bcable\b|\bsas\b|\busb\b|tragbar|diskless|\d-bay\b|\bslots\b/i.test(title)
        // Server drives and adapters: Phison's Pascari range, data-centre Ultrastars, E3.S/EDSFF modules.
        && !/pascari|ultrastar dc|\bseagate enterprise\b|\bconstellation\b|\be3\.s\b|\bedsff\b|\badapter\b/i.test(title)
    case 'gpu':
      // The owner's generations: GeForce RTX 30 to 50, Radeon RX 6000 to 9000, Intel Arc.
      return /^(GeForce RTX [345]0[5-9]0|Radeon RX [6-9]\d{3}|Arc [AB]\d{3})\b/.test(String(specs.chipset ?? ''))
        && !/riser|water ?block|back ?plate|halterung|bracket|\bcable\b|\bkabel\b|external|\begpu\b/i.test(title)
        // Makers the owner does not track: SOYO, and Khadas's modules for its mini PC.
        && !/\bsoyo\b|\bkhadas\b/i.test(title)
    case 'psu':
      // Not spares for a branded office PC ("Kompatibel mit Lenovo M410", "for DELL Optiplex").
      return specs.wattage !== null && !/ohne netzteil/i.test(title) && isPowerSupplyUnit(title)
        && !/\b(kompatibel mit|compatible with|replacement for|for) (dell|lenovo|hp|acer|fujitsu)\b|optiplex|thinkcentre|prodesk/i.test(title)
  }
}

/** Not a UPS, charger, mains lead, DC or PoE adapter: things sold under power supplies that do not power a PC. */
const NOT_PC_PSU = /uninterruptible|\bups\b|\busv\b|ladeger(ä|ae)t|charger|\bpoe\b|usb-?c\b|usb-?pd|\bmains\b|steckdosenleiste|\bsurge\b|nanopsu|picopsu|\b\d+(?:[.,]\d+)?\s?V\s+\d+(?:[.,]\d+)?\s?A\b|\b\d+(?:[.,]\d+)?\s?A\s+\d+(?:[.,]\d+)?\s?V\b/i
/** The supply itself, but not "PSU cable" or "power supply adapter". */
const PSU_ITSELF = /power supply(?! (?:cable|kabel|adapter|lead|extension))|\bpsu\b(?! (?:universal (?:pcie )?)?(?:cable|kabel|adapter|extension))|netzteil(?!kabel|-?adapter|-?verl)/i
const ACCESSORY = /\b(?:cables?|kabel|adapters?|leads?|extensions?|verlängerung\w*|splitter|sleeved? kit|bracket)\b/i

/**
 * Supplies are often sold "with 12V-2x6 cable", so a cable word only rules a title out when it comes before
 * any word for the supply itself, as in "Corsair PSU Cable, 8-pin to 12V-2x6".
 */
export function isPowerSupplyUnit(title: string): boolean {
  if (NOT_PC_PSU.test(title)) return false
  const accessory = title.search(ACCESSORY)
  if (accessory < 0) return true
  const unit = title.search(PSU_ITSELF)
  return unit >= 0 && unit < accessory
}

/** OpenDB's nested record as the flat values the filters use. */
export function flattenSpecs(part: Part): Specs {
  const s = part.specs
  const fromName = titleSpecs(part.category, part.name)
  switch (part.category) {
    case 'cpu': {
      const cores = raw(s.cores)
      const clocks = raw(raw(s.clocks).performance)
      const spec = raw(s.specifications)
      const igpu = raw(spec.integratedGraphics)
      return {
        line: fromName.line ?? null, socket: str(s.socket), microarchitecture: str(s.microarchitecture), family: str(s.coreFamily),
        cores: num(cores.total), threads: num(cores.threads), baseClock: num(clocks.base), boostClock: num(clocks.boost),
        l2: num(raw(s.cache).l2), l3: num(raw(s.cache).l3), tdp: num(spec.tdp), igpu: str(igpu.model) ?? 'None',
        smt: bool(spec.simultaneousMultithreading), ecc: bool(spec.eccSupport), cooler: bool(spec.includesCooler),
        packaging: spec.packaging === 'Boxed' ? 'Boxed' : spec.packaging ? 'Tray' : null,
      }
    }
    case 'motherboard': {
      const memory = raw(s.memory)
      const lan = Array.isArray(s.onboard_ethernet) ? str(raw(s.onboard_ethernet[0]).speed) : null
      const pcie = Array.isArray(s.pcie_slots) ? s.pcie_slots.map(raw) : null
      return {
        chipset: str(s.chipset)?.replace(/^(AMD|Intel) /, '') ?? null, socket: str(s.socket), formFactor: str(s.form_factor),
        memoryType: str(memory.ram_type), memoryMax: num(memory.max), memorySlots: num(memory.slots),
        pcieX16: pcie ? pcie.filter((p) => p.lanes === 16).reduce((n, p) => n + (count(p.quantity) ?? 1), 0) : null,
        m2: Array.isArray(s.m2_slots) ? s.m2_slots.length : null, sata: sum(raw(s.storage_devices), /^sata_6/),
        usbHeaders: sum(raw(s.usb_headers), /./), ethernet: lan, wifi: /wi-?fi/i.test(part.name) || !!str(s.wireless_networking) ? true : null,
        raid: bool(s.raid_support), ecc: bool(s.ecc_support), backConnect: bool(s.back_connect_connectors), color: colors(s.color),
        // "None" is kept here: it says the board has no WiFi.
        wireless: typeof s.wireless_networking === 'string' && s.wireless_networking ? s.wireless_networking : null,
        flashback: bool(raw(s.bios_features).flashback), clearCmos: bool(raw(s.bios_features).clear_cmos),
        lighting: Array.isArray(s.lighting) && s.lighting.length ? s.lighting.some((l) => /rgb/i.test(String(l))) : null,
      }
    }
    case 'ram': {
      const m = raw(s.modules)
      return {
        type: str(s.ram_type), speed: num(s.speed), capacity: num(s.capacity),
        modules: num(m.quantity) && num(m.capacity_gb) ? `${m.quantity} x ${m.capacity_gb} GB` : null, cl: num(s.cas_latency),
        ecc: s.ecc === 'ECC' ? true : s.ecc ? false : null, registered: str(s.registered), formFactor: str(s.form_factor), height: num(s.height),
        heatSpreader: bool(s.heat_spreader), rgb: bool(s.rgb), color: colors(s.color),
      }
    }
    case 'storage':
      return {
        // A few entries give terabytes; no current drive is under 64 GB.
        type: str(s.storage_type), capacity: ((n) => (n !== null && n < 64 ? n * 1000 : n))(num(s.capacity)), formFactor: str(s.form_factor), interface: str(s.interface),
        nvme: bool(s.nvme), rpm: fromName.rpm ?? null,
      }
    case 'gpu': {
      const power = raw(s.power_connectors)
      const plugs = [['pcie_6_pin', '6-pin'], ['pcie_8_pin', '8-pin'], ['pcie_12VHPWR', '12VHPWR'], ['pcie_12V_2x6', '12V-2x6']] as const
      const used = plugs.filter(([k]) => num(power[k])).map(([k, label]) => `${power[k]} x ${label}`)
      const out = raw(s.video_outputs)
      const chip = gpuChip(String(s.chipset))
      return {
        chipset: chip?.chipset ?? str(s.chipset), maker: str(s.chipset_manufacturer), vram: num(s.memory), vramType: str(s.memory_type),
        interface: str(s.interface), bus: num(s.memory_bus), baseClock: num(s.core_base_clock), boostClock: num(s.core_boost_clock), tdp: num(s.tdp), length: num(s.length),
        slots: num(s.total_slot_width), cooling: str(s.cooling), power: used.join(' + ') || null,
        hdmi: sum(out, /^hdmi/), displayPort: sum(out, /^displayport/), color: colors(s.color),
      }
    }
    case 'psu': {
      const c = raw(s.connectors)
      return {
        wattage: num(s.wattage), formFactor: str(s.form_factor), efficiency: str(s.efficiency_rating), modular: str(s.modular),
        length: num(s.length), fanless: bool(s.fanless), pcie8: count(c.pcie_6_plus_2_pin),
        pcie16: sum(c, /12v/i), eps: count(c.eps_8_pin), sataPower: count(c.sata), color: colors(s.color),
      }
    }
  }
}
