import { toGtin14 } from '../catalog/catalog.ts'
import type { Category } from '../shared/types.ts'
import { caseSize, cpuLine, cpuSocket, gpuChip, largestBoard, socketsSaid, type Specs } from './specs.ts'

type Value = string | number | boolean | null
type Read = (value: string) => Value
/** A row whose label matches gives this spec, read from its value. */
type Rule = [label: RegExp, key: string, read: Read]

/** What one shop's product page says about a part, in the site's own spec keys and units. */
export type ShopFacts = { specs: Specs; variant?: string; model?: string; barcodes: string[] }

// Values -----------------------------------------------------------------------------------------------------------------

/** The first number, reading "3,5" as 3.5 and "1,000" as 1000. */
function number(v: string): number | null {
  const m = v.match(/\d+(?:[.,]\d+)*/)?.[0]
  if (!m) return null
  const n = Number(/^\d{1,3}(?:,\d{3})+$/.test(m) ? m.replace(/,/g, '') : m.replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : null
}
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places
const whole: Read = (v) => ((n) => (n !== null && Number.isInteger(n) ? n : null))(number(v))
const watts: Read = (v) => ((n) => (n !== null && n < 5000 ? Math.round(n) : null))(number(v))
const ghz: Read = (v) => {
  const n = number(v)
  if (n === null) return null
  const g = /mhz/i.test(v) || n > 100 ? n / 1000 : n
  return g > 0.5 && g < 10 ? round(g, 2) : null
}
const mhz: Read = (v) => {
  const n = number(v)
  if (n === null) return null
  const m = /ghz/i.test(v) || n < 10 ? n * 1000 : n
  return m > 300 && m < 5000 ? Math.round(m) : null
}
/** Cache in MB; shops write it in KB or MB. */
const mb: Read = (v) => {
  const n = number(v)
  if (n === null) return null
  return round(/kb|kib/i.test(v) ? n / 1024 : n, 2)
}
/** Size in GB; a drive's terabytes are 1000 GB. */
const gb: Read = (v) => {
  const n = number(v)
  if (n === null) return null
  return /\b(tb|to)\b|\dtb/i.test(v) ? Math.round(n * 1000) : /\b(mb)\b/i.test(v) ? null : n
}
const mm: Read = (v) => {
  const n = number(v)
  if (n === null || /inch|zoll|"/i.test(v)) return null
  const m = /\bcm\b|\dcm/i.test(v) ? n * 10 : n
  return m > 10 && m < 600 ? round(m, 1) : null
}
const yesNo: Read = (v) => (/^(yes|ja|y|true|vorhanden|enthalten|supported|unterstützt|included)\b/i.test(v.trim()) ? true
  : /^(no|nein|n|false|kein|keine|none|not supported|nicht)\b/i.test(v.trim()) ? false : null)
const text = (max = 60): Read => (v) => (v.length <= max ? v.replace(/[™®©]/g, '').trim() : null)
const colour: Read = (v) => (v.length <= 30 && /^[\p{L} /&-]+$/u.test(v) ? v.split(/\s*[/&,]\s*/).map((c) => c.charAt(0).toUpperCase() + c.slice(1).toLowerCase()).sort().join(' / ') : null)
/** "Non-ECC", "ECC/Non-ECC" (a board that takes both), "ECC". */
const ecc: Read = (v) => (/^non-?ecc$/i.test(v.trim()) ? false : /\becc\b/i.test(v) ? true : yesNo(v))
const ddr: Read = (v) => v.match(/\bDDR[345]\b/i)?.[0].toUpperCase() ?? null
/** How many of an output a value lists: "3x DisplayPort", "Display Port (3x)", "HDMI x 2" or a bare name for one. */
const outputs = (name: RegExp): Read => (v) => {
  for (const part of v.split(/[,;/+]|\band\b|\bund\b/i)) {
    if (!name.test(part)) continue
    const n = part.match(/(\d)\s?x\b|\bx\s?(\d)|\((\d)\s?x?\)|^\s*(\d)\s/i)?.slice(1).find(Boolean)
    return n ? Number(n) : 1
  }
  return null
}
const count = (v: string): number | null => (/^\d{1,2}\b/.test(v.trim()) ? whole(v) as number | null : null)

const socket: Read = (v) => cpuSocket(`Socket ${v.replace(/^socket\s*/i, '').replace(/^(?:intel\s*)?(?:lga\s?)?(1700|1851)\b/i, 'LGA $1')}`) ?? null
const packaging: Read = (v) => (/\btray\b|\boem\b/i.test(v) ? 'Tray' : /\bbox|retail|\bpib\b|\bwof\b/i.test(v) ? 'Boxed' : null)
const cooler: Read = (v) => (/\b(no|kein|keine|ohne|none|not included|nicht)\b/i.test(v) ? false
  : /\b(yes|ja|cooler|fan|wraith|enthalten|inklusive|included|kühler|lüfter)\b/i.test(v) ? true : null)
const formFactor: Read = (v) => (/mini[ -]?itx/i.test(v) ? 'Mini-ITX' : /e-?atx|extended atx/i.test(v) ? 'EATX'
  : /(micro|[µu]|m)[ -]?atx/i.test(v) ? 'Micro ATX' : /sfx-?l/i.test(v) ? 'SFX-L' : /\bsfx\b/i.test(v) ? 'SFX' : /\batx\b/i.test(v) ? 'ATX' : null)
const pcie: Read = (v) => {
  const gen = v.match(/pci[- ]?e(?:xpress)?\s?(?:gen\s?)?([345])(?:\.0)?/i)?.[1]
  const lanes = v.match(/x\s?(16|8|4)\b/i)?.[1] ?? '16'
  return gen ? `PCIe ${gen}.0 x${lanes}` : null
}
const cooling: Read = (v) => {
  if (/wasser|water|liquid|aio/i.test(v)) return 'Water Cooled'
  if (/passiv|passive|fanless/i.test(v)) return 'Passive'
  if (/blower/i.test(v)) return 'Blower'
  const n = /\btri(ple)?\b/i.test(v) ? 3 : /\bdual\b|\btwin\b/i.test(v) ? 2 : /\bsingle\b/i.test(v) ? 1 : Number(v.match(/(\d)\s?(?:x\s?)?(?:fans?|lüfter)/i)?.[1] ?? 0)
  return n ? `${n} Fan${n > 1 ? 's' : ''}` : null
}
const efficiency: Read = (v) => {
  const g = v.match(/\b(bronze|silver|gold|platinum|titanium)\b/i)?.[1]
  return g ? `80+ ${g.charAt(0).toUpperCase()}${g.slice(1).toLowerCase()}` : /80\s?(\+|plus)/i.test(v) ? '80+' : null
}
const modular: Read = (v) => (/semi|teil|halb/i.test(v) ? 'Semi-Modular' : /\b(non|nicht|no|nein|kein)\b|fest/i.test(v) ? 'Non-Modular'
  : /full|voll|yes|ja|modular/i.test(v) ? 'Full' : null)
const ethernet: Read = (v) => {
  const g = v.match(/(\d+(?:[.,]\d)?)\s?g(?:igabit|bit|bps|b)?(?:\/s)?\b/i)?.[1]
  return g ? `${Number(g.replace(',', '.'))} Gb/s` : /\b1000\b|gigabit/i.test(v) ? '1 Gb/s' : null
}
const storageForm: Read = (v) => {
  const m2 = v.match(/m\.?2[ -]?(22\d{2,3})/i)?.[1]
  return m2 ? `M.2-${m2}` : /\bm\.?2\b/i.test(v) ? 'M.2-2280' : /3[.,]5/.test(v) ? '3.5"' : /2[.,]5/.test(v) ? '2.5"' : null
}
const storageInterface: Read = (v) => {
  const gen = v.match(/pci[- ]?e(?:xpress)?\s?(?:gen\s?)?([345])(?:\.0)?/i)?.[1]
  if (gen) return `M.2 PCIe ${gen}.0 x4`
  return /sata|serial ata/i.test(v) ? (/m\.?2/i.test(v) ? 'M.2 SATA' : 'SATA 6.0 Gb/s') : null
}

// Labels, lower case ------------------------------------------------------------------------------------------------------

const CPU: Rule[] = [
  [/^(cpu )?socket( type)?$|^sockel$|^(cpu|processor|prozessor)[ -]?sockel$|^processor socket$/, 'socket', socket],
  [/^(cpu[ -]typ|cpu type|processor series|prozessorfamilie|processor family|cpu model|cpu-modell|prozessortyp|model line)$/, 'line', (v) => cpuLine(v)],
  [/^(architecture|architektur|microarchitecture|mikroarchitektur)$/, 'microarchitecture', text(30)],
  [/^(codename|code name|core family)$/, 'family', text(30)],
  [/^(no\. of cores|number of cores|processor core count|cores|kerne|anzahl (der )?(prozessor)?kerne|prozessorkerne)$/, 'cores', whole],
  [/^(no\. of threads|number of threads|threads|processor number of concurrent threads|anzahl (der )?threads|anzahl der gleichzeitigen threads des prozessors)$/, 'threads', whole],
  [/^(clock speed|(cpu )?base clock|base clock speed|basistakt|grundtakt)$/, 'baseClock', ghz],
  [/^(turbo speed|(cpu )?boost clock|max\.? (turbo|boost)( clock| frequency)?|turbotakt|turbo-takt|boost-takt|max\. turbotakt)$/, 'boostClock', ghz],
  [/^(l2 cache|l2-cache|level 2 cache|secondary cache|sekundärer cache)$/, 'l2', mb],
  [/^(l3 cache|l3-cache|level 3 cache)$/, 'l3', mb],
  [/^(tdp|stromverbrauch \(tdp\)|thermal design power|wattage|wattzahl|elektrische leistung|default tdp|verlustleistung)$/, 'tdp', (v) => ((n) => (n !== null && n >= 10 && n <= 500 ? n : null))(watts(v) as number | null)],
  [/^(integrated graphics model\/type|integrated graphics|integrierte grafik|grafikkern|onboard graphics)$/, 'igpu', (v) => (yesNo(v) === false ? 'None' : text(40)(v))],
  [/^features integrated graphics$/, 'igpu', (v) => (yesNo(v) === false ? 'None' : null)],
  [/^(simultaneous multithreading|multithreading|hyper-?threading|smt)$/, 'smt', yesNo],
  [/^(ecc memory support|ecc support|ecc|ecc-unterstützung)$/, 'ecc', ecc],
  [/^(heatsink\/cooler included\?|cooler included|lüfter|kühler|cpu-kühler)$/, 'cooler', cooler],
  [/^cooling method$/, 'cooler', (v) => (/without cooler|^none\b/i.test(v) ? false : null)],
  [/^(package type|packaging|verpackung|lieferumfang|hinweis)$/, 'packaging', packaging],
]
const BOARD: Rule[] = [
  [/^(cpu )?socket( type)?$|^sockel$|^prozessorsockel$|^processor socket$/, 'socket', socket],
  [/^(chipset|chipsatz|motherboard chipset|chipset type)$/, 'chipset', (v) => v.match(/(?<![A-Z0-9])([ABHQWXZ]\d{3}E?)(?![0-9])/i)?.[1]?.toUpperCase() ?? null],
  [/^(form factor|formfaktor|bauform|motherboard form factor)$/, 'formFactor', formFactor],
  [/^(memory type|speichertyp|ram type|arbeitsspeicher(-typ)?|ram memory technology|unterstützter speicher)$/, 'memoryType', ddr],
  [/^(max\.? memory( size| supported| capacity)?|maximum memory( capacity)?|max\.? arbeitsspeicher|maximaler speicher|max\. speicher|maximum memory supported)$/, 'memoryMax', gb],
  [/^(memory type \(ecc\)|ecc support|ecc)$/, 'ecc', ecc],
  [/^(pcie x16 slots \(total\)|pci-?e x16 slots)$/, 'pcieX16', count],
  [/^(memory slots|ram slots|dimm slots|speicherplätze|speicherbänke|anzahl speichersteckplätze|number of memory slots)$/, 'memorySlots', whole],
  [/^(m\.2 slots|m\.2 sockets|m\.2[- ]anschlüsse|m\.2[- ]steckplätze|anzahl m\.2)$/, 'm2', count],
  [/^(sata ports|sata 6gb\/s|sata 6g \(internal\)|sata-anschlüsse|sata iii|sata)$/, 'sata', count],
  [/^(lan|lan ports|ethernet|lan-controller|lan speed|netzwerk|network interface type)$/, 'ethernet', ethernet],
  [/^(wi-fi \/ bluetooth|network interface type)$/, 'wifi', (v) => (/wi-?fi|802\.11/i.test(v) ? true : null) ?? yesNo(v)],
  [/^(wireless|wlan|wi-?fi|wireless lan|drahtlos|network interface type|wi-fi \/ bluetooth)$/, 'wireless', (v) => (yesNo(v) === false ? 'None' : /wi-?fi\s?\d/i.test(v) ? v.match(/wi-?fi\s?\d[a-z]?/i)![0].replace(/wi-?fi\s?/i, 'Wi-Fi ') : null)],
  [/^(colour|color|farbe|primary colour)$/, 'color', colour],
]
const RAM: Rule[] = [
  [/^(memory type|speichertyp|ram type|computer memory type|ram memory technology|typ)$/, 'type', ddr],
  [/^(capacity|total capacity|kapazität|speicherkapazität|memory size|ram memory installed size|computer memory size|gesamtkapazität)$/, 'capacity', gb],
  [/^(modules|kit|number of modules|anzahl module|module|kit configuration)$/, 'modules', (v) => ((m) => (m ? `${m[1]} x ${m[2]} GB` : null))(v.match(/(\d)\s?x\s?(\d{1,3})\s?GB/i))],
  [/^(speed|memory speed|taktfrequenz|frequency|frequenz|speichertakt|memory clock speed)$/, 'speed', (v) => ((n) => (n !== null && n >= 1600 && n <= 12000 ? n : null))(whole(v.match(/\d{4,5}/)?.[0] ?? '') as number | null)],
  [/^(cas latency|cl|latenz|latency|cas-latenz|timings?)$/, 'cl', (v) => ((n) => (n ? Number(n) : null))(v.match(/cl-?\s?(\d{2})\b|\b(\d{2})\b/i)?.slice(1).find(Boolean))],
  [/^(height|höhe|module height)$/, 'height', mm],
  [/^(ecc|error correction|data integrity check)$/, 'ecc', ecc],
  [/^(registered\/buffered|registered|buffered)$/, 'registered', (v) => (/unbuffered/i.test(v) ? 'Unbuffered' : /registered|buffered/i.test(v) ? 'Registered' : null)],
  [/^(form factor|formfaktor|bauform)$/, 'formFactor', (v) => (/so-?dimm/i.test(v) ? 'SO-DIMM' : /dimm/i.test(v) ? '288-pin DIMM' : null)],
  [/^(heat spreader|heatspreader|kühlkörper)$/, 'heatSpreader', yesNo],
  [/^(rgb|beleuchtung|lighting)$/, 'rgb', (v) => (/rgb/i.test(v) ? true : yesNo(v))],
  [/^(colour|color|farbe|primary colour)$/, 'color', colour],
]
const DRIVE: Rule[] = [
  [/^(storage type|drive type|laufwerkstyp|festplattentyp|hard disk description|storage media type)$/, 'type', (v) => (/ssd|solid/i.test(v) ? 'SSD' : /hdd|hard|mechan/i.test(v) ? 'HDD' : null)],
  // Some shops' "hard disk size" is the capacity, others' the form factor (2.5"): a size in inches is no capacity.
  [/^(capacity|kapazität|speicherkapazität|hard disk size|hard disk capacity|digital storage capacity|storage capacity|memory storage capacity)$/, 'capacity', (v) => (/["”]|''|inch|zoll/i.test(v) ? null : gb(v))],
  [/^(form factor|formfaktor|bauform|hard disk form factor|hard disk size)$/, 'formFactor', storageForm],
  [/^(interface|schnittstelle|hard disk interface|connectivity technology|anschluss)$/, 'interface', storageInterface],
  [/^(nvme)$/, 'nvme', yesNo],
  [/^(rotational speed|rpm|umdrehungen|drehzahl|spindle speed|umdrehungsgeschwindigkeit|hard drive speed)$/, 'rpm', (v) => ((n) => (n !== null && n >= 4000 && n <= 20000 ? n : null))(whole(v.replace(/[.,](?=\d{3}\b)/g, '')) as number | null)],
]
const GPU: Rule[] = [
  [/^(gpu model|gpu series name|grafikkarte|gpu-serienname|grafikprozessor|graphics coprocessor|graphics processor|chipset|chipsatz|gpu)$/, 'chipset', (v) => gpuChip(v)?.chipset ?? null],
  [/^(graphics card memory|gpu-speichergröße|memory size|speichergröße|video memory|graphics card ram size|graphics ram size|grafikspeicher|grafikspeichergröße|memory|graphics adapter memory)$/, 'vram', (v) => ((n) => (n !== null && n >= 2 && n <= 96 ? n : null))(gb(v) as number | null)],
  [/^(graphics card memory type|memory type|gpu-speichertyp|speichertyp|graphics ram type|grafikspeichertyp|video memory type|graphics adapter memory type)$/, 'vramType', (v) => v.match(/GDDR\dX?|HBM\d?/i)?.[0].toUpperCase() ?? null],
  [/^(memory bus|memory interface|speicherschnittstelle|gpu-speicherschnittstelle \(bit\)|speicheranbindung|memory bus width)$/, 'bus', (v) => ((n) => (n !== null && [64, 96, 128, 160, 192, 256, 320, 384, 448, 512].includes(n) ? n : null))(whole(v) as number | null)],
  [/^(interface type|interface|schnittstelle|bus standard|hardware interface|bus type)$/, 'interface', pcie],
  [/^(base clock|basistakt|core clock|gpu clock|gpu core clock|gpu base clock|chiptakt|base clock speed)$/, 'baseClock', mhz],
  [/^(boost clock|boost-takt|boosttakt|gpu boost clock|boost clock speed|max\. boost|processor clock speed \(boost\))$/, 'boostClock', mhz],
  [/^(tdp|tgp|power consumption|leistungsaufnahme|stromverbrauch|total board power|total graphics power|graphics card power)$/, 'tdp', watts],
  // Paradigit's "depth" is the card's length (its "width" is the thickness).
  [/^(length|länge|length \/ depth|card length|kartenlänge|depth)$/, 'length', mm],
  [/^(slot width|benötigte erweiterungssteckplätze|slots|steckplatzbreite|slot size|bauhöhe \(slots\)|number of slots)$/, 'slots', (v) => ((n) => (n !== null && n >= 1 && n <= 5 ? n : null))(number(v))],
  [/^(cooling type|cooler type|kühlung|cooling|kühlungsart|lüfter|number of fan\(s\)|number of fans)$/, 'cooling', cooling],
  [/^(power connectors|power connector|stromanschlüsse|benötigte stromanschlüsse|stromanschluss|zusätzliche stromversorgung|supplementary power connectors)$/, 'power', text(40)],
  [/^(hdmi|hdmi ports|hdmi outputs|anzahl hdmi)$/, 'hdmi', (v) => count(v) ?? outputs(/hdmi/i)(v)],
  [/^(displayport|display ?ports?|displayport outputs|anzahl displayport)$/, 'displayPort', (v) => count(v) ?? outputs(/display ?port|\bdp\b/i)(v)],
  [/^(outputs|video outputs|displayanschlüsse|anschlüsse|ausgänge|video output interface|bildschirmanschlüsse)$/, 'hdmi', outputs(/hdmi/i)],
  [/^(outputs|video outputs|displayanschlüsse|anschlüsse|ausgänge|video output interface|bildschirmanschlüsse)$/, 'displayPort', outputs(/display ?port|\bdp\b/i)],
  [/^(colour|color|farbe|primary colour)$/, 'color', colour],
]
const PSU: Rule[] = [
  [/^(wattage|output wattage|leistung|output power|nennleistung|max\. leistung|gesamtleistung|power|total power)$/, 'wattage', (v) => ((n) => (n !== null && n >= 200 ? n : null))(watts(v) as number | null)],
  [/^(efficiency|effizienz|80 plus|80plus|80 plus certification|certification|zertifizierung|efficiency rating|80 plus zertifizierung|effizienzklasse)$/, 'efficiency', efficiency],
  [/^(modular|modularity|kabelmanagement|cable management|modular cabling|modulares kabelmanagement|verkabelung)$/, 'modular', modular],
  [/^(form factor|formfaktor|bauform|psu form factor)$/, 'formFactor', formFactor],
  [/^(length|länge|depth|tiefe|length \/ depth)$/, 'length', mm],
  [/^(fanless|passiv|lüfterlos|passive)$/, 'fanless', yesNo],
  [/^(12vhpwr|12v-2x6|12v-2x6 connectors|12vhpwr connectors|pcie 5\.0 connectors|16-pin)$/, 'pcie16', count],
  [/^(pci-?e 6\+2[- ]pin|pcie connectors|pci-?e connectors|pci-?e 8[- ]pin|pci-express)$/, 'pcie8', count],
  [/^(eps|eps 8[- ]pin|cpu 4\+4[- ]pin|cpu 8[- ]pin|cpu connectors|eps12v)$/, 'eps', count],
  [/^(sata|sata connectors|sata-anschlüsse|sata power)$/, 'sataPower', count],
  [/^(colour|color|farbe|primary colour)$/, 'color', colour],
]
const COOLER: Rule[] = [
  [/^(cooler type|cooling type|kühlertyp|kühlungsart|type|typ|bauart|cooling method)$/, 'type', (v) => (/wasser|water|liquid|aio|flüssig/i.test(v) ? 'Liquid' : /luft|air|tower|top-?flow|passiv/i.test(v) ? 'Air' : null)],
  [/^(radiator size|radiator|radiatorgröße|radiator dimensions|radiatorgrösse)$/, 'radiator', (v) => ((n) => (n !== null && [120, 140, 240, 280, 360, 420, 480].includes(n) ? n : null))(number(v))],
  [/^(height|höhe|cooler height|kühlerhöhe|bauhöhe|height (with fan)|höhe (mit lüfter))$/, 'height', mm],
  [/^(socket|sockel|cpu socket|socket compatibility|kompatibilität|compatible sockets|sockel kompatibilität|unterstützte sockel)$/, 'sockets', (v) => socketsSaid(v)],
  [/^(noise level|noise|geräuschpegel|lautstärke|geräuschentwicklung)$/, 'noise', (v) => ((n) => (n !== null && n < 80 ? n : null))(number(v))],
  [/^(fan size|lüftergröße|lüfter größe|fan diameter)$/, 'fanSize', mm],
  [/^(colour|color|farbe|primary colour)$/, 'color', colour],
]
const CASE: Rule[] = [
  [/^(form factor|formfaktor|case type|gehäusetyp|bauform|type|typ|case size|tower type)$/, 'size', (v) => caseSize(v)],
  [/^(motherboard support|motherboard compatibility|mainboard-kompatibilität|motherboard form factor|unterstützte mainboards|mainboard formfaktor|motherboard|mainboard|compatible motherboards)$/, 'board', (v) => largestBoard(v)],
  [/^(max.? (?:gpu|graphics card|vga) length|graphics card length|gpu length|max.? grafikkartenlänge|grafikkartenlänge|maximale grafikkartenlänge|gpu clearance|vga length)$/, 'gpuLength', mm],
  [/^(max.? (?:cpu )?cooler height|cpu cooler height|cpu cooler clearance|max.? cpu-kühlerhöhe|cpu-kühlerhöhe|maximale cpu-kühlerhöhe|kühlerhöhe)$/, 'coolerHeight', mm],
  [/^(max.? psu length|psu length|max.? netzteillänge|netzteillänge)$/, 'psuLength', mm],
  [/^(side panel|seitenteil|window|seitenfenster|side panel window|fenster)$/, 'sidePanel', (v) => (/glass|glas/i.test(v) ? 'Tempered Glass' : /mesh/i.test(v) ? 'Mesh' : /acryl/i.test(v) ? 'Acrylic' : /solid|steel|stahl|none|kein|nein|no/i.test(v) ? 'Solid' : null)],
  [/^(expansion slots|erweiterungssteckplätze|pci slots|expansion slot)$/, 'slots', count],
  [/^(colour|color|farbe|primary colour)$/, 'color', colour],
]
const RULES: Record<Category, Rule[]> = { cpu: CPU, motherboard: BOARD, ram: RAM, storage: DRIVE, gpu: GPU, psu: PSU, cooler: COOLER, case: CASE }

const VARIANT = /^(variant|variante|modellvariante)$/
const MODEL = /^(cpu model|model name|modellname|modellbezeichnung|series model)$/
const BARCODE = /^(ean|upc|gtin|ean\/upc|ean-code|ean code|ean13|ean-13|upc code|global trade identification number)$/
/** Alternate puts all levels in one row: "Level 1: 384 KB, Level 2: 6144 KB, Level 3: 98304 KB". */
const LEVELS = /^(cache|cache size)$/

/** Reads a product page's specification rows (adapters' parseProduct) as the site's specs, variant, model and barcodes. */
export function readShopSpecs(category: Category, rows: Record<string, string>): ShopFacts {
  const specs: Specs = {}
  const out: ShopFacts = { specs, barcodes: [] }
  const set = (key: string, v: Value) => {
    if (v !== null && v !== '' && specs[key] === undefined) specs[key] = v
  }
  for (const [rawLabel, rawValue] of Object.entries(rows)) {
    // Scan writes "AMD Ryzen™ 5".
    const value = rawValue.replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim()
    const label = rawLabel.toLowerCase().replace(/\s+/g, ' ').replace(/\s*:$/, '').trim()
    for (const [re, key, read] of RULES[category]) if (re.test(label)) set(key, read(value))
    if (category === 'cpu' && LEVELS.test(label)) {
      set('l2', ((m) => (m ? mb(m[1]!) : null))(value.match(/level 2:?\s*([\d.,]+\s*[km]i?b)/i)))
      set('l3', ((m) => (m ? mb(m[1]!) : null))(value.match(/level 3:?\s*([\d.,]+\s*[km]i?b)/i)))
    }
    if (VARIANT.test(label) && !out.variant && value.length <= 40 && /[a-z]/i.test(value)) out.variant = value
    // Only a model with a digit: Amazon's "CPU model" is often just the line ("Athlon").
    if (MODEL.test(label) && !out.model && value.length <= 30 && /\d/.test(value)) out.model = value.replace(/[™®©]/g, '').trim()
    if (BARCODE.test(label)) {
      for (const code of value.split(/[\s,;/]+/)) {
        const gtin = toGtin14(code.replace(/\D/g, ''))
        if (gtin && !out.barcodes.includes(gtin)) out.barcodes.push(gtin)
      }
    }
  }
  if (category === 'gpu' && typeof specs.chipset === 'string') specs.maker = gpuChip(specs.chipset)?.maker ?? null
  if (category === 'cpu' && typeof specs.threads === 'number' && typeof specs.cores === 'number') specs.smt ??= specs.threads > specs.cores
  return out
}

/** Facts in a shop's title beyond what derive/specs.ts titleSpecs reads, used only to fill gaps on the part's page. */
export function titleExtras(category: Category, title: string): Specs {
  const s = title.replace(/[™®©]/g, '')
  if (category !== 'cpu') return {}
  const out: Specs = {}
  const cores = s.match(/\b(\d{1,2})[ -]?(?:x\s?)?(?:core|cores|kerne)\b/i)?.[1] ?? s.match(/\b(\d{1,2})\s?x\s?core\b/i)?.[1]
  const threads = s.match(/\b(\d{1,2})[ -]?(?:threads?)\b/i)?.[1]
  // "3.0GHz 4.4GHz Turbo" or "3.0 / 4.4 GHz": the first is the base clock.
  const pair = s.match(/\b(\d[.,]\d{1,2})\s?(?:ghz)?\s?(?:\/|-|–|\s)\s?(\d[.,]\d{1,2})\s?ghz/i)
  const tdp = s.match(/\b(\d{2,3})\s?w(?:att)?\b(?!h)/i)?.[1]
  if (cores) out.cores = Number(cores)
  if (threads) out.threads = Number(threads)
  if (pair) {
    out.baseClock = Number(pair[1]!.replace(',', '.'))
    out.boostClock = Number(pair[2]!.replace(',', '.'))
  }
  if (tdp && Number(tdp) >= 15 && Number(tdp) <= 400) out.tdp = Number(tdp)
  return out
}

/** A barcode as the part's page shows it: a 12-digit UPC (GTIN-14 starting 00) or a 13-digit EAN. */
export function splitBarcodes(gtins: Iterable<string>): { ean: string[]; upc: string[] } {
  const ean = new Set<string>()
  const upc = new Set<string>()
  for (const g of gtins) {
    if (g.length !== 14) continue
    if (g.startsWith('00')) upc.add(g.slice(2))
    else if (g.startsWith('0')) ean.add(g.slice(1))
  }
  return { ean: [...ean].sort(), upc: [...upc].sort() }
}
