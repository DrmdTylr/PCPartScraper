// npm run key | npm run deploy [-- --dry-run] | npm run restore -- <file>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { onSite as shops } from '../adapters/index.ts'
import type { Bench } from '../bench/bench.ts'
import { loadCatalog } from '../catalog/catalog.ts'
import { isTooOld } from '../derive/prices.ts'
import { buildProducts, type Product } from '../derive/products.ts'
import { createMatcher } from '../match/matcher.ts'
import { updateRates } from '../pipeline/fx.ts'
import { lock } from '../pipeline/lock.ts'
import { openStore, type RunRow } from '../pipeline/store.ts'
import { decrypt, importKey, newCode } from '../shared/crypto.ts'
import { CATEGORIES } from '../shared/types.ts'
import { backup, restore } from './backup.ts'
import { makeBundle, type Manifest } from './bundle.ts'
import { keepRetired } from './retired.ts'
import { addLine, deployArgs, guardShrink } from './safety.ts'
import { checkSite, published, pushSite } from './site.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))
const envFile = join(root, '.env')
const database = join(root, 'data/prices.db')
const dist = join(root, 'dist')

if (existsSync(envFile)) process.loadEnvFile(envFile)
const unlockCode = () => {
  const code = process.env.UNLOCK_CODE
  if (!code) throw new Error('No unlock code yet: run "npm run key" first')
  return code
}

async function publishedRows(key: CryptoKey): Promise<number | null> {
  const path = 'data/manifest.bin'
  const file = published(root, path)
  if (!file) return null
  try {
    return (JSON.parse(new TextDecoder().decode(await decrypt(key, path, file))) as Manifest).priceRows
  } catch {
    throw new Error('The published site was made with another unlock code. If that is intended, use --replace-history.')
  }
}

export async function deploy({ dryRun, replace }: { dryRun: boolean; replace: boolean }): Promise<Product[]> {
  if (!existsSync(database)) throw new Error(`${database} does not exist: scrape first, or restore a backup`)
  const key = await importKey(unlockCode(), true)
  const store = openStore(database)
  try {
    const now = new Date()
    await updateRates(store, now.toISOString()).catch((e: Error) => console.warn(`${e.message} (using stored rates)`))
    if (!replace) guardShrink(store.priceRows(), await publishedRows(key), replace)
    const parts = loadCatalog()
    const match = createMatcher(parts, JSON.parse(readFileSync(join(root, 'src/match/overrides.json'), 'utf8')))
    const fresh = (s: (typeof shops)[number]) => (l: { lastSeen: string }) => !(s.capture && isTooOld(l, now.getTime()))
    const listings = shops.flatMap((s) => CATEGORIES.flatMap((c) => store.current(s.id, c)).filter(fresh(s)))
    // Sold-out products stay (T-337): listings the shop no longer shows are published too, out of stock.
    const gone = shops.flatMap((s) => CATEGORIES.flatMap((c) => store.retired(s.id, c)).filter(fresh(s)))
    const products = keepRetired(buildProducts([...listings, ...gone], match, parts, (l) => store.history(l.shop, l.sku)),
      new Set(gone.map((l) => `${l.shop}|${l.sku}`)))
    if (products.length < 100) throw new Error(`only ${products.length} products: not publishing`)
    const ids = new Set(shops.map((s) => s.id))
    const runs = [...new Map(store.runs().filter((r) => ids.has(r.shop)).map((r): [string, RunRow] => [`${r.shop}|${r.category}`, { ...r }])).values()]
    const files = await makeBundle(products, {
      shops: shops.map(({ id, name, country, host, currency }) => ({ id, name, country, host, currency })),
      rates: store.rates(), runs, priceRows: store.priceRows(),
    }, key, now.getTime(), existsSync(join(root, 'catalog/bench.json')) ? JSON.parse(readFileSync(join(root, 'catalog/bench.json'), 'utf8')) as Bench : null)
    files.set('backup.bin', await backup(database, key))
    const previous = published(root, 'backup.bin')
    if (previous) files.set('backup-previous.bin', previous)

    await build({ configFile: join(root, 'vite.config.ts'), logLevel: 'warn' })
    writeFileSync(join(dist, '.nojekyll'), '')
    for (const [path, bytes] of files) {
      mkdirSync(dirname(join(dist, path)), { recursive: true })
      writeFileSync(join(dist, path), bytes)
    }
    const titles = listings.map((l) => l.title).filter((t) => t.length > 12)
    const secrets = ['ADMIN_TOKEN', 'DISCORD_WEBHOOK_URL', 'CLOUDFLARE_API_TOKEN', 'RESEND_API_KEY'].flatMap((n) => process.env[n] || [])
    checkSite(dist, [unlockCode(), ...secrets, ...titles.filter((_, i) => i % Math.ceil(titles.length / 1000) === 0)])
    const size = [...files.values()].reduce((n, b) => n + b.length, 0)
    console.log(`${products.length} products, ${files.size} data files, ${(size / 1e6).toFixed(1)} MB`)
    if (dryRun) {
      console.log('Dry run: not pushed')
      return products
    }
    pushSite(root, dist)
    console.log('Pushed to gh-pages')
    return products
  } finally {
    store.close()
  }
}

const [command, ...args] = process.argv.slice(2)
if (!import.meta.main) {
  // Imported by the scheduled cycle.
} else if (command === 'key') {
  if (process.env.UNLOCK_CODE) throw new Error('.env already holds an unlock code. Remove that line first if you want a new one.')
  addLine(envFile, `UNLOCK_CODE=${newCode()}`)
  console.log('A new unlock code is in the .env file. Save it in a password manager.')
} else if (command === 'deploy') {
  await deploy(deployArgs(args))
} else if (command === 'restore' && args.length === 1) {
  mkdirSync(dirname(database), { recursive: true })
  const release = lock(join(root, 'data/scrape.lock'))
  if (!release) throw new Error('a scrape or lookup is running: wait for it to finish')
  try {
    await restore(args[0]!, database, await importKey(unlockCode()))
  } finally {
    release()
  }
  console.log(`Restored ${database}`)
} else {
  throw new Error('use: key, deploy [--dry-run], or restore <file>')
}
