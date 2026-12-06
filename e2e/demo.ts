// Invented parts and shops, for browser tests and screenshots.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import type { Offer } from '../src/derive/prices.ts'
import type { Product } from '../src/derive/products.ts'
import { gpuKey, type Bench } from '../src/bench/bench.ts'
import { makeBundle } from '../src/publish/bundle.ts'
import { importKey } from '../src/shared/crypto.ts'
import { classify, plainText } from '../src/shared/filters.ts'
import type { Category } from '../src/shared/types.ts'

export const CODE = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
export const OTHER_CODE = 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBA'
export const root = fileURLToPath(new URL('../dist-e2e/', import.meta.url))
/** The accounts build and its API (e2e/server.ts runs src/worker/api.ts on Node's SQLite). */
export const ACCOUNTS_SITE = 'http://127.0.0.1:4184/PCPartScraper/'
export const API_URL = 'http://127.0.0.1:4185'
export const ADMIN_TOKEN = 'e2e-admin-token-e2e-admin-token'
const DAY = 86_400_000
const shops = [
  { id: 'oak', name: 'Oak Computers', country: 'GB', host: 'oak.example', currency: 'GBP' },
  { id: 'elm', name: 'Elm Hardware', country: 'DE', host: 'elm.example', currency: 'EUR' },
  { id: 'ash', name: 'Ash Parts', country: 'IE', host: 'ash.example', currency: 'EUR' },
] as const

const offer = (shop: 'oak' | 'elm' | 'ash', sku: string, now: number, points: [number, number, boolean?][], seenHoursAgo = 2): Offer => {
  const history = points.map(([d, price, inStock = true]) => ({ at: new Date(now - d * DAY).toISOString(), price, inStock }))
  const last = history.at(-1)!
  const s = shops.find((x) => x.id === shop)!
  return {
    shop, sku, title: `${sku} title`, url: `https://${s.host}/${sku}`, price: last.price, currency: s.currency, inStock: last.inStock,
    lastSeen: new Date(now - seenHoursAgo * 3_600_000).toISOString(), history,
    // Every other offer has a picture, so cards with and without one are both shown.
    ...(sku.length % 2 ? { image: PICTURE } : {}),
  }
}
/** A stand-in for a shop's product picture (the page allows data: pictures). */
const PICTURE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 150"><rect width="200" height="150" fill="#dcdcdc"/><rect x="30" y="35" width="140" height="80" rx="6" fill="#2b2f36"/><circle cx="100" cy="75" r="28" fill="#555b66"/></svg>')}`

type Unplaced = Omit<Product, 'filters'>
/** Real chips, so the cards are not misc. */
const CHIPS = ['GeForce RTX 5090', 'GeForce RTX 5080', 'GeForce RTX 5070 Ti', 'GeForce RTX 5070', 'GeForce RTX 5060 Ti', 'GeForce RTX 5060', 'GeForce RTX 5050',
  'Radeon RX 9070 XT', 'Radeon RX 9070', 'Radeon RX 9070 GRE', 'Radeon RX 9060 XT', 'Radeon RX 7600']

export function demoProducts(now: number, youngDays = 100): Product[] {
  const age = (d: number) => Math.min(d, youngDays)
  const gpu: Unplaced[] = Array.from({ length: 120 }, (_, i) => {
    const base = 30000 + i * 700
    return {
      id: `gpu-${String(i).padStart(3, '0')}`, category: 'gpu' as Category, brand: ['Zotac', 'Palit', 'Sapphire'][i % 3]!,
      name: `${['Zotac', 'Palit', 'Sapphire'][i % 3]} Vortex ${100 + i}`, model: `${100 + i}`,
      specs: { chipset: CHIPS[i % 12]!, maker: i % 12 < 7 ? 'NVIDIA' : 'AMD', vram: [8, 12, 16][i % 3]!, color: i % 4 ? 'Black' : null, length: 200 + i },
      offers: [
        offer('elm', `e${i}`, now, i % 10 === 0 ? [[age(95), base], [2, Math.round(base * 0.88)]] : [[age(95), base]]),
        ...(i % 2 ? [offer('oak', `o${i}`, now, [[age(90), Math.round(base * 0.86)]])] : []),
        ...(i % 3 === 0 ? [offer('ash', `a${i}`, now, [[age(80), base + 1500]])] : []),
      ],
    }
  })
  // Supplies with each SPL tier, and boards with 2 and 4 memory slots, for the tier tiles and the slot bars.
  const psus: Unplaced[] = ['A+', 'B-', 'C', 'D', 'E', 'F'].map((tier, i) => ({
    id: `psu-${tier[0]!.toLowerCase()}`, category: 'psu', brand: 'Corsair', name: `Corsair RM${850 + i * 50}x`, specs: { wattage: 850 + i * 50, splTier: tier, efficiency: '80+ Gold', formFactor: 'ATX', pcie8: 4, pcie16: 1, modular: 'Full' },
    offers: [offer('elm', `p${tier[0]}`, now, [[age(60), 9000 + i * 1000]])],
  }))
  const boards: Unplaced[] = [2, 4, 4].map((slots, i) => ({
    id: `board-${i}`, category: 'motherboard', brand: 'ASUS', name: `ASUS PRIME B650-${i}`, specs: { socket: 'AM5', chipset: 'B650', memorySlots: slots, formFactor: 'ATX', memoryType: 'DDR5' },
    offers: [offer('elm', `b${i}`, now, [[age(60), 15000 + i * 1000]])],
  }))
  const special: Unplaced[] = [
    // A maker not on the list, so the supply is misc and listed on the misc page.
    { id: 'psu-misc', category: 'psu', brand: 'Unknownco', name: 'Unknownco 650W Power Supply', specs: { wattage: 650 }, offers: [offer('elm', 'old', now, [[age(50), 5000]])] },
    { id: 'gpu-stale', category: 'gpu', brand: 'Zotac', name: 'Zotac Stale Card', specs: { chipset: 'GeForce RTX 5070' }, offers: [offer('elm', 'stale', now, [[age(50), 20000]], 60)] },
    { id: 'gpu-gone', category: 'gpu', brand: 'Zotac', name: 'Zotac Sold Out Card', specs: { chipset: 'GeForce RTX 5070' }, offers: [offer('elm', 'gone', now, [[age(50), 20000], [1, 20000, false]])] },
    { id: 'gpu-evil', category: 'gpu', brand: 'Palit', name: 'Palit <img src=x onerror="window.hacked=1"> "Card" & Co', specs: { chipset: 'GeForce RTX 5070' }, offers: [{ ...offer('elm', 'evil', now, [[age(50), 25000]]), url: 'javascript:window.hacked=1' }] },
    { id: 'gpu-long', category: 'gpu', brand: 'Sapphire', name: 'Sapphire ' + 'Extraordinarily-Long-Unbroken-Model-Name-'.repeat(4), specs: { chipset: 'GeForce RTX 5070' }, offers: [offer('ash', 'long', now, [[age(50), 26000]])] },
    // Two versions of one card, shown as one card with a versions list on its page.
    { id: 'gpu-steps-white', category: 'gpu', brand: 'Sapphire', name: 'Sapphire Staircase White', model: 'Staircase White', family: 'stairs', familyCore: 'Staircase', version: 'White',
      specs: { chipset: 'GeForce RTX 5080', vram: 16 }, offers: [offer('oak', 'stw', now, [[age(30), 61000]])] },
    { id: 'gpu-steps', category: 'gpu', brand: 'Sapphire', name: 'Sapphire Staircase', model: 'Staircase', family: 'stairs', familyCore: 'Staircase', version: 'Standard', specs: { chipset: 'GeForce RTX 5080', vram: 16 },
      variant: 'Workstation Edition', ean: ['5056636425774'], upc: ['810152850206', '810152850213'],
      offers: [
        offer('elm', 'st1', now, [[age(95), 60000], [60, 57000], [40, 52000], [20, 49900], [3, 44900]]),
        offer('oak', 'st2', now, [[age(95), 50000], [50, 48000], [30, 48000, false], [25, 47000], [4, 42000]]),
        offer('ash', 'st3', now, [[age(70), 61900], [10, 55900]]),
      ] },
  ]
  const ram: Unplaced[] = Array.from({ length: 6 }, (_, i) => ({
    id: `ram-00${i}`, category: 'ram' as Category, brand: 'Corsair', name: `Corsair ${[16, 32, 48, 64, 96, 128][i]!}GB DDR5`,
    specs: { type: 'DDR5', capacity: [16, 32, 48, 64, 96, 128][i]!, speed: 6000, modules: `2 x ${[16, 32, 48, 64, 96, 128][i]! / 2} GB` }, offers: [offer('elm', `r${i}`, now, [[age(95), 9000 * (i + 1) - 1000 * i]])],
  }))
  // CPU coolers and cases (T-144), air and liquid, and three case sizes.
  const coolers: Unplaced[] = [['Air', null, 158], ['Liquid', 240, null], ['Liquid', 360, null]].map(([type, radiator, height], i) => ({
    id: `cooler-${i}`, category: 'cooler' as Category, brand: 'Noctua', name: `Noctua Breeze ${i}`, model: `Breeze ${i}`,
    specs: { type: type as string, radiator: radiator as number | null, height: height as number | null, sockets: 'AM4 / AM5 / LGA 1700 / LGA 1851' },
    offers: [offer('elm', `k${i}`, now, [[age(40), 6000 + i * 3000], [5, 5500 + i * 3000]]), offer('oak', `ko${i}`, now, [[age(30), 6500 + i * 3000]])],
  }))
  const cases: Unplaced[] = [['Mid Tower', 'ATX'], ['Full Tower', 'EATX'], ['Small Form Factor', 'Mini-ITX']].map(([size, board], i) => ({
    id: `case-${i}`, category: 'case' as Category, brand: 'Fractal Design', name: `Fractal Design Shelter ${i}`, model: `Shelter ${i}`,
    specs: { size: size!, board: board!, boards: i === 2 ? 'Mini-ITX' : 'ATX / Micro ATX / Mini-ITX', sidePanel: 'Tempered Glass', gpuLength: 380 + i * 20, coolerHeight: 170 },
    offers: [offer('ash', `c${i}`, now, [[age(40), 9000 + i * 2000]])],
  }))
  // CPUs and drives for the builder (T-176).
  const cpus: Unplaced[] = [['AMD Ryzen 5 7600', 65, true, 18000], ['AMD Ryzen 7 9800X3D', 120, false, 45000]].map(([name, tdp, cooler, price], i) => ({
    id: `cpu-${i}`, category: 'cpu' as Category, brand: 'AMD', name: name as string, specs: { socket: 'AM5', tdp: tdp as number, cooler: cooler as boolean },
    offers: [offer('elm', `u${i}`, now, [[age(30), price as number]])],
  }))
  const drives: Unplaced[] = [1000, 2000].map((capacity, i) => ({
    id: `ssd-${i}`, category: 'storage' as Category, brand: 'WD', name: `WD Black SN770 ${capacity / 1000}TB`, specs: { type: 'SSD', capacity, nvme: true, interface: 'M.2 PCIe 4.0 x4' },
    offers: [offer('elm', `d${i}`, now, [[age(30), 7000 + i * 5000]])],
  }))
  // Placed in the filters' options the way publishing does it.
  return [...gpu, ...special.filter((p) => p.id !== 'gpu-steps' || youngDays > 90), ...ram, ...psus, ...boards, ...coolers, ...cases, ...cpus, ...drives]
    .map((p) => {
      const { choices, why } = classify(p.category, { specs: p.specs, texts: [p.name, ...p.offers.map((o) => o.title)].map(plainText) })
      // Publishing adds the tier after the other filters (derive/products.ts).
      if (typeof p.specs.splTier === 'string') choices.tier = [p.specs.splTier[0]!]
      return { ...p, filters: choices, ...(why.length ? { miscWhy: why } : {}) }
    })
}

/** Invented scores for the demo's graphics chips (T-175): gaming rises with the chip's place in the list. */
export function demoBench(products: Product[]): Bench {
  const chips = [...new Set(products.filter((p) => p.category === 'gpu' && typeof p.specs.chipset === 'string').map((p) => String(p.specs.chipset)))].sort()
  return {
    builtAt: '2026-12-05T00:00:00Z',
    cpu: [{ key: 'ryzen 5 7600', name: 'AMD Ryzen 5 7600', gaming: 80, work: 50, gamingFrom: { name: 'PassMark single-thread', url: 'https://www.cpubenchmark.net/singleThread.html' }, workFrom: null },
      { key: 'ryzen 7 9800x3d', name: 'AMD Ryzen 7 9800X3D', gaming: 100, work: 70, gamingFrom: { name: 'PassMark single-thread', url: 'https://www.cpubenchmark.net/singleThread.html' }, workFrom: null }],
    gpuFacts: Object.fromEntries(chips.map((name, i) => [gpuKey(name, null), { length: null, tdp: 150 + i * 20, plugs: null }])),
    gpu: chips.map((name, i) => ({
      key: gpuKey(name, null), name, gaming: 40 + i * 10, work: i % 3 ? 20 + i * 5 : null,
      gamingFrom: { name: 'PassMark G3D Mark', url: 'https://www.videocardbenchmark.net/gpu.php?gpu=GeForce+RTX+4070&id=4795' }, workFrom: i % 3 ? { name: 'Blender Open Data', url: 'https://opendata.blender.org/' } : null,
    })),
  }
}

export async function writeData(out: string, code: string, products: Product[], now: number): Promise<void> {
  const rates = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [new Date(now - i * DAY).toISOString().slice(0, 10), 1.2]))
  const files = await makeBundle(products, {
    shops: shops.map((s) => ({ ...s })), rates, priceRows: 0,
    runs: [
      { shop: 'elm', category: 'gpu', at: new Date(now).toISOString(), complete: 1, count: 120, status: 'ok' },
      { shop: 'oak', category: 'gpu', at: new Date(now).toISOString(), complete: 0, count: 0, status: 'refused: HTTP 403' },
    ],
  }, await importKey(code, true), now, demoBench(products))
  rmSync(join(out, 'data'), { recursive: true, force: true })
  for (const [path, bytes] of files) {
    mkdirSync(dirname(join(out, path)), { recursive: true })
    writeFileSync(join(out, path), bytes)
  }
}

export default async function setup(): Promise<void> {
  const now = Date.now()
  rmSync(root, { recursive: true, force: true })
  for (const name of ['main', 'young', 'accounts']) {
    const out = join(root, name)
    // Only the accounts build logs in (T-122); the others keep the unlock code, whatever the owner's .env says.
    process.env.VITE_API_URL = name === 'accounts' ? API_URL : ''
    await build({ configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)), logLevel: 'error', build: { outDir: out, emptyOutDir: true } })
    await writeData(out, CODE, demoProducts(now, name === 'young' ? 2 : 100), now)
  }
  delete process.env.VITE_API_URL
}
