import { createHash } from 'node:crypto'
import { toGtin14, type Part } from '../catalog/catalog.ts'
import type { Match } from '../match/matcher.ts'
import type { StoredListing } from '../pipeline/store.ts'
import { classify, FILTER_SETS, plainText } from '../shared/filters.ts'
import { seriesNamed, splTier } from '../shared/spl.ts'
import { isExcluded } from '../shared/money.ts'
import type { Category, Listing } from '../shared/types.ts'
import type { Offer, Point } from './prices.ts'
import { assignFamilies, HEATSINK } from './families.ts'
import { tellApart } from './tell-apart.ts'
import { nameParts } from './naming.ts'
import { readShopSpecs, splitBarcodes, titleExtras } from './shop-specs.ts'
import { brandOf, flattenSpecs, inScope, titleSpecs, type Specs } from './specs.ts'

export type Product = {
  id: string; category: Category; name: string; brand: string; specs: Specs
  /** The options each of the site's filters puts this part in (see shared/filters.ts). */
  filters: Record<string, string[]>
  offers: Offer[]
  /** The model words at the end of the name, shown plain after the bold maker and facts (derive/naming.ts). */
  model?: string
  /** Versions of one supply, card, kit or drive share a family (derive/families.ts): its id, the core model it is named by, and this version's label. */
  family?: string
  familyCore?: string
  version?: string
  /** Why the part is misc (outside a filter's options), one line per filter; absent when it is not. */
  miscWhy?: string[]
  /** Barcodes from the catalogue and the shops: 13-digit EANs and 12-digit UPCs. */
  ean?: string[]
  upc?: string[]
  /** The maker's name for this variant (such as "Workstation Edition"), as a shop's product page gives it. */
  variant?: string
  /** The maker's model number when the name has no model words (CPUs), from a shop's product page. */
  modelNumber?: string
  /** Spec key to the shop whose title or product page gave it, for specs not from the catalogue (T-169). */
  specFrom?: Record<string, string>
}

/** Fills a blank spec, remembering the shop it came from when it is not the catalogue. */
function fillSpec(p: Product, k: string, v: Specs[string] | undefined, from: string | undefined): void {
  if ((p.specs[k] !== null && p.specs[k] !== undefined && p.specs[k] !== '') || v === null || v === undefined || v === '') return
  p.specs[k] = v
  if (from) (p.specFrom ??= {})[k] = from
}

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16)

/** Two titles may share a barcode only if nothing read from them disagrees. */
function contradicts(a: Specs, b: Specs): boolean {
  return Object.entries(a).some(([k, v]) => v !== null && b[k] !== null && b[k] !== undefined && b[k] !== v)
}

/**
 * Listings the catalogue knows are grouped by part; the rest by barcode; the rest stand alone.
 * shortcut: an unmatched product's id changes if it is matched later, which breaks saved links.
 */
const MAKER_LIST_ONLY = new Set<Category>(['psu', 'ram', 'storage', 'cooler', 'case'])
const SCOPED = new Set<Category>(['cpu', 'gpu', 'ram', 'motherboard', 'storage'])
const scopeOf = new Map<string, boolean>()
function inCurrentScope(part: Part): boolean {
  if (!SCOPED.has(part.category)) return true
  let ok = scopeOf.get(part.id)
  if (ok === undefined) scopeOf.set(part.id, (ok = inScope(part.category, part.name, flattenSpecs(part))))
  return ok
}

export function buildProducts(
  listings: StoredListing[],
  match: (l: Listing) => Match,
  parts: Part[],
  history: (l: Listing) => Point[],
): Product[] {
  const byId = new Map(parts.map((p) => [p.id, p]))
  const products = new Map<string, Product>()
  const byBarcode = new Map<string, Product>()
  const toOffer = (l: StoredListing): Offer => ({
    shop: l.shop, sku: l.sku, title: l.title, url: l.url, price: l.price, currency: l.currency,
    inStock: l.inStock, lastSeen: l.lastSeen, history: history(l), ...(l.image ? { image: l.image } : {}),
  })
  const barcode = (l: Listing) => {
    const gtin = l.ean ? toGtin14(l.ean) : null
    return gtin ? `${l.category}|${gtin}` : null
  }
  const sorted = listings.filter((l) => !isExcluded(l.title))
    .sort((a, b) => (`${a.shop}:${a.sku}` < `${b.shop}:${b.sku}` ? -1 : 1))

  const unmatched: StoredListing[] = []
  for (const l of sorted) {
    const part = byId.get(match(l).partId ?? '')
    if (!part) {
      unmatched.push(l)
      continue
    }
    // The owner tracks only current generations, so catalogue parts face the same scope as shop titles.
    if (!inCurrentScope(part)) continue
    let p = products.get(part.id)
    if (!p) {
      p = { id: part.id, category: part.category, name: part.name, brand: brandOf(part.brand || part.name), specs: flattenSpecs(part), filters: {}, offers: [] }
      products.set(p.id, p)
    }
    p.offers.push(toOffer(l))
    const code = barcode(l)
    if (code) byBarcode.set(code, p)
  }

  for (const l of unmatched) {
    const specs = titleSpecs(l.category, l.title)
    if (!inScope(l.category, l.title, specs)) continue
    const code = barcode(l)
    const known = code ? byBarcode.get(code) : undefined
    if (known && !contradicts(specs, known.specs)) {
      known.offers.push(toOffer(l))
      continue
    }
    const id = `x-${hash(code && !known ? code : `${l.shop}:${l.sku}`)}`
    const p: Product = { id, category: l.category, name: l.title, brand: brandOf(l.title), specs, filters: {}, offers: [toOffer(l)] }
    const read = Object.keys(specs).filter((k) => specs[k] !== null && specs[k] !== undefined && specs[k] !== '')
    if (read.length) p.specFrom = Object.fromEntries(read.map((k) => [k, l.shop]))
    products.set(id, p)
    if (code && !known) byBarcode.set(code, p)
  }
  for (const p of products.values()) {
    const texts = [p.name, ...p.offers.map((o) => o.title)].map(plainText)
    const { choices, numbers, why } = classify(p.category, { specs: p.specs, texts })
    // The owner tracks supplies, memory, drives, coolers and cases from the makers on the list only; the rest (budget
    // brands, NAS memory, UPS units, server and OEM spares, unbranded Amazon coolers and cases) are left out.
    if (MAKER_LIST_ONLY.has(p.category) && !choices.brand) {
      products.delete(p.id)
      continue
    }
    if (p.category === 'psu') {
      const tier = splTier(choices.brand?.[0] ?? null, texts, typeof p.specs.wattage === 'number' ? p.specs.wattage : null)
      if (tier) {
        // The filter is the letter alone: A holds A+, A and A-.
        choices.tier = [tier[0]!]
        p.specs.splTier = tier
      }
    }
    p.filters = choices
    if (why.length) p.miscWhy = why
    // Numbers read from titles fill only what the catalogue left blank.
    for (const [key, n] of Object.entries(numbers)) if (typeof p.specs[key] !== 'number') p.specs[key] = n
    const brand = choices.brand?.[0]
    if (brand && brand !== 'Other') p.brand = brand
  }
  const merged = mergeByCode([...products.values()])
  const sources = new Map<Product, string>()
  const name = (p: Product) => {
    const { lead, model } = nameParts(p.category, p.brand, sources.get(p)!, p.specs, p.filters)
    p.name = model ? `${lead} ${model}` : lead
    if (model) p.model = model
    else delete p.model
  }
  for (const p of merged) {
    sources.set(p, p.name)
    p.model = nameParts(p.category, p.brand, p.name, p.specs, p.filters).model
  }
  fillFromSeries(merged, parts)
  for (const p of merged) name(p)
  assignFamilies(merged, (p) => sources.get(p)!)
  // Versions of a family with the same label are one part sold by several shops, when nothing they say disagrees.
  const sameVersion = new Map<string, Product[]>()
  for (const p of merged) if (p.family) sameVersion.set(`${p.family}|${p.version}`, [...(sameVersion.get(`${p.family}|${p.version}`) ?? []), p])
  const firstJoin = joinGroups(merged, sameVersion.values(), Infinity, true)
  // Versions still alike after that join differ in a fact the label left out, or are one part listed twice (T-090):
  // the fact goes into their labels, and those nothing tells apart are joined though a shop lists both.
  // Only families with two labels or more: one whose versions all read alike is no family (below), and its parts stay apart.
  const labels = new Map<string, Set<string>>()
  for (const p of firstJoin) if (p.family) labels.set(p.family, (labels.get(p.family) ?? new Set()).add(p.version!))
  const versioned = (p: Product) => p.family && p.category !== 'psu' && labels.get(p.family)!.size > 1
  const alike = new Map<string, Product[]>()
  for (const p of firstJoin) if (versioned(p)) alike.set(`${p.family}|${p.version}`, [...(alike.get(`${p.family}|${p.version}`) ?? []), p])
  for (const group of alike.values()) tellApart(group)
  const still = new Map<string, Product[]>()
  for (const p of firstJoin) if (versioned(p)) still.set(`${p.family}|${p.version}`, [...(still.get(`${p.family}|${p.version}`) ?? []), p])
  const joined = joinGroups(firstJoin, still.values(), Infinity, true, true)
  for (const p of joined) if (p.family && (sameVersion.get(`${p.family}|${p.version}`)?.length ?? 0) + (still.get(`${p.family}|${p.version}`)?.length ?? 0) > 1) name(p)
  // A family left with one version is no family. Outside supplies, nor is one whose versions all read alike: one drive
  // listed twice, both "Standard", is not two versions (the owner kept supply families as they were, T-072).
  const sizes = new Map<string, Set<string>>()
  for (const p of joined) {
    if (p.family) sizes.set(p.family, (sizes.get(p.family) ?? new Set()).add(p.category === 'psu' ? p.id : p.version!))
  }
  for (const p of joined) {
    if (p.family && sizes.get(p.family)!.size < 2) {
      delete p.family
      delete p.familyCore
      delete p.version
    }
  }
  // After the joins: a TDP guessed from the chip would disagree with the catalogue's own figure and keep one card apart.
  fillGpuTdp(joined)
  const out = mergeSameCpus(joined)
  fillFromShops(out, listings, byId)
  oneCasing(out)
  return out
}

/**
 * Shops spell one maker's model words in their own case ("870 EVO", "870 Evo"); each word takes the spelling most of
 * that maker's parts in the category use, and on a tie the one with more capitals.
 */
export function oneCasing(products: Product[]): void {
  const counts = new Map<string, Map<string, number>>()
  const keyOf = (p: Product, w: string) => `${p.category}|${p.brand}|${w.toLowerCase()}`
  for (const p of products) {
    for (const w of p.model?.split(' ') ?? []) {
      if (!/[a-z]/i.test(w)) continue
      const spellings = counts.get(keyOf(p, w)) ?? new Map<string, number>()
      counts.set(keyOf(p, w), spellings.set(w, (spellings.get(w) ?? 0) + 1))
    }
  }
  const capitals = (w: string) => w.replace(/[^A-Z]/g, '').length
  const best = new Map<string, string>()
  for (const [key, spellings] of counts) {
    if (spellings.size < 2) continue
    best.set(key, [...spellings].sort((a, b) => b[1] - a[1] || capitals(b[0]) - capitals(a[0]))[0]![0])
  }
  for (const p of products) {
    if (!p.model) continue
    const model = p.model.split(' ').map((w) => best.get(keyOf(p, w)) ?? w).join(' ')
    if (model === p.model) continue
    p.name = p.name.slice(0, p.name.length - p.model.length) + model
    p.model = model
  }
}

/**
 * Specs the catalogue and titles left blank are filled from the shops' product pages, then from more facts in their
 * titles; the first offer that gives a value wins. This runs after every join, so it never joins or splits parts.
 * The filled specs also place the part in filters it had no option in (T-104), but never move it from an option it
 * had, and a shop's odd wording never makes a part misc. Barcodes come from the catalogue, the listings and the pages.
 */
export function fillFromShops(products: Product[], listings: StoredListing[], parts: Map<string, Part>): void {
  const byOffer = new Map(listings.map((l) => [`${l.shop}|${l.sku}`, l]))
  const blank = (v: unknown) => v === null || v === undefined || v === ''
  for (const p of products) {
    const gtins = new Set(parts.get(p.id)?.eans ?? [])
    const pages = p.offers.map((o) => byOffer.get(`${o.shop}|${o.sku}`)).filter((l): l is StoredListing => !!l)
    const read = pages.map((l) => readShopSpecs(p.category, l.specs ?? {}))
    const sources: [Specs, string][] = [
      ...read.map((r, i): [Specs, string] => [r.specs, pages[i]!.shop]),
      ...pages.map((l): [Specs, string] => [titleExtras(p.category, l.title), l.shop]),
    ]
    for (const [facts, shop] of sources) for (const [k, v] of Object.entries(facts)) fillSpec(p, k, v, shop)
    placeInFilters(p)
    for (const l of pages) {
      const gtin = l.ean ? toGtin14(l.ean) : null
      if (gtin) gtins.add(gtin)
    }
    for (const r of read) for (const g of r.barcodes) gtins.add(g)
    const { ean, upc } = splitBarcodes(gtins)
    if (ean.length) p.ean = ean
    if (upc.length) p.upc = upc
    const variant = read.find((r) => r.variant)?.variant
    if (variant) p.variant = variant
    const model = read.find((r) => r.model)?.model
    if (model && !p.model) p.modelNumber = model
  }
}

/** Adds the filter options a part's specs now give where it had none, and drops misc reasons those options settle. */
function placeInFilters(p: Product): void {
  const texts = [p.name, ...p.offers.map((o) => o.title)].map(plainText)
  const { choices } = classify(p.category, { specs: p.specs, texts })
  for (const set of FILTER_SETS[p.category]) {
    // The SPL tier is set from the sheet, not from specs.
    if (set.kind === 'range' || set.key === 'tier' || p.filters[set.key] || !choices[set.key]) continue
    p.filters[set.key] = choices[set.key]!
    if (p.miscWhy) p.miscWhy = p.miscWhy.filter((w) => !w.startsWith(`${set.label}: `))
  }
  if (p.miscWhy && !p.miscWhy.length) {
    delete p.miscWhy
    delete p.filters.misc
  }
}

/** The facts two listings must share, besides maker and model code, to be the same part. */
const CODE_FACTS: Partial<Record<Category, string[]>> = {
  psu: ['wattage'], gpu: ['chipset', 'vram'], motherboard: ['chipset', 'memoryType'], ram: ['type', 'capacity', 'speed'], storage: ['capacity'],
}
/** Words with letters and digits that are specs or connectors, not a model code. ASUS's "O16G" (OC, 16 GB) is in every line's part number. */
const NOT_CODE = /^(?:\d+(?:W|WATTS?|GB|TB|G|T|MHZ|MT|MM|RPM|A|V|NM|MBS?|CM|PIN|P|X|K)|G?DDR\d\w*|PCIE\w*|12VHPWR|12V\w*|ATX\w*|SFX\w*|CL\d+|\d+X\d+\w*|X\d+|GEN\d\w*|M2\w*|NVME\w*|SATA\w*|HDMI\w*|DP\d\w*|USB\w*|WIFI\w*|AX\d+|BE\d+|AM\d|LGA\d+|[ABHQWXZ]\d{3}E?|(?:RTX|GTX|RX|ARC)\d+\w*|80PLUS\w*|C\d{2}|O\d{1,2}G\w?)$/

/** Model codes in a part's name and titles, such as A750GL, GX-1000 (as GX1000) or CMK32GX5M2B6000C36. */
export function modelCodes(texts: string[]): string[] {
  const out = new Set<string>()
  for (const token of texts.join(' ').toUpperCase().replace(/[™®©]/g, '').split(/[^A-Z0-9-]+/)) {
    for (const t of [token.replace(/-/g, ''), ...token.split('-')]) {
      if (t.length >= 4 && /\d/.test(t) && /[A-Z]/.test(t) && !/[A-Z]{6}/.test(t) && !NOT_CODE.test(t)) out.add(t)
    }
  }
  return [...out]
}

/**
 * Shops rarely give a barcode, so one part is often several products. Products with the same maker, key facts and a model
 * code are joined when nothing they say disagrees (specs, or a filter where they share no option, such as colour or
 * modularity), no shop is in both twice, and at most one is a catalogue part, which keeps its id. A code shared by more
 * than four products is too common to trust. The kept product fills what it lacks from the others. Listings with the
 * same Amazon product code on two Amazon stores join under the same rules.
 */
export function mergeByCode(products: Product[]): Product[] {
  const byKey = new Map<string, Product[]>()
  for (const p of products) {
    // Amazon.co.uk and Amazon.de give one product the same code (ASIN), though their titles may differ.
    for (const o of p.offers) {
      if (o.shop.startsWith('amazon-')) byKey.set(`asin|${o.sku}`, [...(byKey.get(`asin|${o.sku}`) ?? []), p])
    }
    const facts = CODE_FACTS[p.category]?.map((k) => p.filters[k]?.join('/') ?? (p.specs[k] === null || p.specs[k] === undefined ? '' : String(p.specs[k])))
    if (!facts || facts.some((f) => !f) || !p.brand) continue
    for (const code of modelCodes([p.name, ...p.offers.map((o) => o.title)])) {
      const key = [p.category, p.brand.toLowerCase(), ...facts, code].join('|')
      byKey.set(key, [...(byKey.get(key) ?? []), p])
    }
  }
  return joinGroups(products, byKey.values(), 4)
}

/** A card maker's lines (ASUS Prime, TUF, Dual; MSI Ventus, Suprim): words, not "Gaming", which every line uses. */
const GPU_LINES = /\b(?:prime|tuf|dual|rog|strix|astral|matrix|proart|ko|ventus|suprim|inspire|shadow|vanguard|gaming trio|aorus|aero|eagle|windforce|nitro\+?|pulse|pure|hellhound|red devil|reaper|fighter|swift|mercury|quicksilver|steel legend|challenger|taichi|amp|trinity|solid|twin edge|gamerock|infinity|phantom|ichill|verto)(?![\w+])/g
const linesOf = (ps: Product[]) => new Set(ps.flatMap((p) => [p.name, ...p.offers.map((o) => o.title)])
  .flatMap((t) => t.toLowerCase().replace(/[-_]/g, ' ').match(GPU_LINES) ?? []))
/**
 * Two cards are of different lines when each names a line the other does not: Prime and TUF, ROG Strix and ROG Astral.
 * One that names fewer ("Strix" beside "ROG Strix") is not told apart.
 */
function otherLines(a: Product[], b: Product[]): boolean {
  const x = linesOf(a), y = linesOf(b)
  return [...x].some((l) => !y.has(l)) && [...y].some((l) => !x.has(l))
}

/**
 * Joins the products in each group that are the same part, under the rules above (or all of them, when forced); groups
 * larger than max are skipped.
 * Returns the products left, the kept one of each join having taken the others' offers and filled its gaps from them.
 */
export function joinGroups(products: Product[], groups: Iterable<Product[]>, max = Infinity, sameVersion = false, force = false): Product[] {
  const parent = new Map<Product, Product>()
  const root = (p: Product): Product => {
    let r = p
    while (parent.get(r) !== r) r = parent.get(r)!
    return r
  }
  const members = new Map<Product, Product[]>()
  for (const p of products) {
    parent.set(p, p)
    members.set(p, [p])
  }
  // A version marker names a different part (Focus GX-1000 and Focus V4 GX-1000; VENTUS 3X OC and VENTUS 3X OC PLUS;
  // a drive with a heatsink and one without, which share a model code: Crucial P310 and P310 PS5 with heatsink).
  // "SATA III" names the connection, not a third version.
  const marks = (ps: Product[]) => [...new Set(ps.flatMap((p) => [p.name, ...p.offers.map((o) => o.title)])
    .flatMap((t) => [
      ...t.toLowerCase().replace(/\bsata\s?(?:ii|iii)\b/g, '').match(p0(ps).category === 'gpu' ? /\b(?:ii|iii|iv|v[2-5]|plus)\b/g : /\b(?:ii|iii|iv|v[2-5])\b/g) ?? [],
      ...(p0(ps).category === 'storage' && HEATSINK.test(t) ? ['heatsink'] : []),
    ]))].sort().join()
  const p0 = (ps: Product[]) => ps[0]!
  const agree = (a: Product[], b: Product[]) => {
    // Forced: versions of one family that nothing tells apart are one part, though a shop lists both (T-090).
    if (force) return true
    if (marks(a) !== marks(b)) return false
    if (p0(a).category === 'gpu' && otherLines(a, b)) return false
    if (a.filter((p) => !p.id.startsWith('x-')).length + b.filter((p) => !p.id.startsWith('x-')).length > 1) return false
    const shops = new Set(a.flatMap((p) => p.offers.map((o) => o.shop)))
    if (b.some((p) => p.offers.some((o) => shops.has(o.shop)))) return false
    if (p0(a).category === 'psu') {
      const series = (ps: Product[]) => new Set(ps.flatMap((p) => [...seriesNamed(p.filters.brand?.[0] ?? p.brand, [p.name, ...p.offers.map((o) => o.title)].map(plainText))]))
      const x = series(a), y = series(b)
      if (x.size && y.size && ![...x].some((s) => y.has(s))) return false
    }
    // RGB is lighting, not a colour: a card one shop calls RGB and another black may be the same card. Only for versions
    // of one family, which already share its key facts; a code join must not lean on it (a G.Skill CL26 kit and a CL30
    // kit share the code TZ5NRW, and only their colours told them apart).
    const options = (k: string, v: string[] | undefined) => (sameVersion && k === 'colour' ? v?.filter((o) => o !== 'RGB') : v) ?? []
    return a.every((x) => b.every((y) => !contradicts(x.specs, y.specs)
      && Object.entries(x.filters).every(([k, v]) => {
        const mine = options(k, v), theirs = options(k, y.filters[k])
        return k === 'misc' || !mine.length || !theirs.length || mine.some((o) => theirs.includes(o))
      })))
  }
  for (const group of groups) {
    if (group.length < 2 || group.length > max) continue
    // Each one joins the first earlier one it agrees with, so one that disagrees with all keeps no others apart.
    group.forEach((p, i) => {
      for (const q of group.slice(0, i)) {
        const a = root(q), b = root(p)
        if (a === b) return
        if (!agree(members.get(a)!, members.get(b)!)) continue
        parent.set(b, a)
        members.set(a, [...members.get(a)!, ...members.get(b)!])
        return
      }
    })
  }
  const out: Product[] = []
  for (const p of products) {
    if (root(p) !== p) continue
    const [keep, ...rest] = [...members.get(p)!].sort((x, y) => Number(!y.id.startsWith('x-')) - Number(!x.id.startsWith('x-'))
      || y.offers.length - x.offers.length || (x.id < y.id ? -1 : 1))
    for (const q of rest) {
      keep!.offers.push(...q.offers)
      for (const [k, v] of Object.entries(q.specs)) fillSpec(keep!, k, v, q.specFrom?.[k])
      for (const [k, v] of Object.entries(q.filters)) if (!keep!.filters[k] && k !== 'misc') keep!.filters[k] = v
    }
    out.push(keep!)
  }
  return out
}

const COLOUR_WORD = /^(?:black|white|snow|ice|pink|grey|gray|silver|schwarz|wei(?:ß|ss))$/i
const seriesKey = (brand: string, wattage: unknown, model: string | undefined) =>
  typeof wattage === 'number' && model ? [brand.toLowerCase(), wattage, model.split(' ').filter((w) => !COLOUR_WORD.test(w)).join(' ').toLowerCase()].join('|') : null

/**
 * Many shop titles do not say a supply's efficiency or modularity. A supply that lacks one takes it from the catalogue
 * supplies of the same maker, series (its model words, colour aside) and wattage, when they all say the same.
 */
export function fillFromSeries(products: Product[], parts: Part[]): void {
  const known = new Map<string, Record<'efficiency' | 'modular', Set<string>>>()
  for (const part of parts) {
    if (part.category !== 'psu') continue
    const specs = flattenSpecs(part)
    const { choices } = classify('psu', { specs, texts: [plainText(part.name)] })
    const brand = choices.brand?.[0]
    if (!brand) continue
    const key = seriesKey(brand, specs.wattage, nameParts('psu', brand, part.name, specs, choices).model)
    if (!key) continue
    const k = known.get(key) ?? { efficiency: new Set(), modular: new Set() }
    for (const f of ['efficiency', 'modular'] as const) if (choices[f]?.[0]) k[f].add(choices[f][0])
    known.set(key, k)
  }
  for (const p of products) {
    if (p.category !== 'psu') continue
    const k = known.get(seriesKey(p.brand, p.specs.wattage, p.model) ?? '')
    if (!k) continue
    for (const f of ['efficiency', 'modular'] as const) {
      if (p.filters[f] || k[f].size !== 1) continue
      p.filters[f] = [...k[f]]
      if (f === 'efficiency' && !p.specs.efficiency) p.specs.efficiency = [...k[f]][0]!
    }
  }
}

/** Cards without a TDP take the middle figure of the catalogue's cards with the same chip, so the TDP slider finds them. */
export function fillGpuTdp(products: Product[]): void {
  const gpus = products.filter((p) => p.category === 'gpu')
  const byChip = new Map<string, number[]>()
  for (const p of gpus) {
    const { chipset, tdp } = p.specs
    if (typeof chipset === 'string' && typeof tdp === 'number') byChip.set(chipset, [...(byChip.get(chipset) ?? []), tdp])
  }
  for (const p of gpus) {
    const known = typeof p.specs.chipset === 'string' ? byChip.get(p.specs.chipset)?.sort((a, b) => a - b) : undefined
    if (typeof p.specs.tdp !== 'number' && known?.length) p.specs.tdp = known[Math.floor(known.length / 2)]!
  }
}

/**
 * CPU names are only maker, series and model number, so one chip sold boxed and as a tray, or listed by a shop the
 * catalogue does not match, gives several products with the same name. The owner wants them as one: the catalogue part
 * with the most offers takes the others' offers, and fills specs it lacks from them.
 */
export function mergeSameCpus(products: Product[]): Product[] {
  const groups = new Map<string, Product[]>()
  for (const p of products) if (p.category === 'cpu') groups.set(p.name, [...(groups.get(p.name) ?? []), p])
  const gone = new Set<Product>()
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const [first, ...rest] = [...group].sort((a, b) =>
      Number(b.id.startsWith('x-') ? 0 : 1) - Number(a.id.startsWith('x-') ? 0 : 1) || b.offers.length - a.offers.length || (a.id < b.id ? -1 : 1))
    const keep = first!
    for (const p of rest) {
      for (const o of p.offers) if (!keep.offers.some((k) => k.shop === o.shop && k.sku === o.sku)) keep.offers.push(o)
      for (const [k, v] of Object.entries(p.specs)) fillSpec(keep, k, v, p.specFrom?.[k])
      gone.add(p)
    }
  }
  return products.filter((p) => !gone.has(p))
}
