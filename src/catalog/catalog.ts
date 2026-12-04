import { readFileSync } from 'node:fs'
import { CATEGORIES, type Category } from '../shared/types.ts'

export type Part = {
  id: string
  category: Category
  name: string
  brand: string
  mpns: string[]
  eans: string[]
  shopIds: Record<string, string[]>
  specs: Record<string, unknown>
}

/** OpenDB source/channel -> our shop id. */
const SHOP_IDS: Record<string, string> = {
  'overclockers/uk': 'overclockers',
  'alternate/de': 'alternate',
  // Caseking's numbers (MBAS-657) are the same in its German and Spanish stores.
  'caseking/de': 'caseking',
  'caseking/es': 'caseking',
  'paradigit/ie': 'paradigit',
  'scan-computer/uk': 'scan',
  'amazon/uk': 'amazon-uk',
  'amazon/de': 'amazon-de',
}
const SOCKETS = new Set(['AM4', 'AM5', 'LGA 1700', 'LGA 1851'])
const GPUS = /^(GeForce RTX [345]0\d0|Radeon RX [679]\d{3}|Arc [AB]\d{3})\b/

type Raw = Record<string, unknown>
const asRaw = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {})
const asList = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(asRaw) : [])
const text = (v: unknown): string => (typeof v === 'string' ? v : '')

export function isRecent(category: Category, record: unknown): boolean {
  const raw = asRaw(record)
  switch (category) {
    case 'cpu':
    case 'motherboard':
      return SOCKETS.has(text(raw.socket))
    case 'ram':
      return /^DDR[45]$/.test(text(raw.ram_type)) && !/SO-DIMM/i.test(text(raw.form_factor)) && raw.registered !== 'Registered'
    case 'gpu':
      return GPUS.test(text(raw.chipset))
    case 'cooler':
      // A cooler that fits at least one of the four sockets the site tracks.
      return Array.isArray(raw.cpu_sockets) && raw.cpu_sockets.some((s) => SOCKETS.has(text(s)))
    default:
      return true
  }
}

/** Checks a barcode's check digit and pads it to 14 digits. */
export function toGtin14(value: string): string | null {
  if (!/^\d{8,14}$/.test(value) || /^0+$/.test(value)) return null
  const gtin = value.padStart(14, '0')
  const sum = [...gtin].slice(0, 13).reduce((s, d, i) => s + Number(d) * (i % 2 ? 1 : 3), 0)
  return (10 - (sum % 10)) % 10 === Number(gtin[13]) ? gtin : null
}

export const normaliseMpn = (mpn: string): string => mpn.toUpperCase().replace(/[^A-Z0-9]/g, '')

/** Part numbers only: OpenDB also lists product names such as "RYZEN 5 7600X" here. */
const isMpn = (v: string) => !/\s/.test(v.trim()) && /\d/.test(v) && normaliseMpn(v).length >= 5

export function toPart(category: Category, record: unknown): Part {
  const raw = asRaw(record)
  const { opendb_id, metadata, identifiers, general_product_information: _info, ...specs } = raw
  const meta = asRaw(metadata)
  const ids = asRaw(identifiers)
  const mpns = new Set<string>()
  const eans = new Set<string>()
  const shopIds: Record<string, string[]> = {}

  const addMpn = (v: unknown) => { if (isMpn(text(v))) mpns.add(normaliseMpn(text(v))) }
  if (Array.isArray(meta.part_numbers)) meta.part_numbers.forEach(addMpn)
  for (const { type, value } of asList(ids.identifiers)) {
    if (type === 'mpn') addMpn(value)
    else {
      const gtin = toGtin14(text(value))
      if (gtin) eans.add(gtin)
    }
  }
  for (const l of asList(ids.retailer_listings)) {
    const shop = SHOP_IDS[`${text(l.source)}/${text(l.channel)}`]
    const id = text(l.source_product_id)
    if (shop && id && !shopIds[shop]?.includes(id)) (shopIds[shop] ??= []).push(id)
  }
  return {
    id: text(opendb_id), category, name: text(meta.name), brand: text(meta.manufacturer),
    mpns: [...mpns], eans: [...eans], shopIds, specs,
  }
}

export function loadCatalog(): Part[] {
  return CATEGORIES.flatMap((c) =>
    JSON.parse(readFileSync(new URL(`../../catalog/${c}.json`, import.meta.url), 'utf8')) as Part[])
}
