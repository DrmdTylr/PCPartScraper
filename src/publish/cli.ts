// npm run key | npm run deploy [-- --dry-run] | npm run restore -- <file>
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { shops } from '../adapters/index.ts'
import { loadCatalog } from '../catalog/catalog.ts'
import { buildProducts } from '../derive/products.ts'
import { createMatcher } from '../match/matcher.ts'
import { updateRates } from '../pipeline/fx.ts'
import { openStore, type RunRow } from '../pipeline/store.ts'
import { importKey, newCode } from '../shared/crypto.ts'
import { delivery } from '../shared/delivery.ts'
import { CATEGORIES } from '../shared/types.ts'
import { backup, restore } from './backup.ts'
import { makeBundle } from './bundle.ts'
import { checkSite, pushSite } from './site.ts'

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

async function deploy(dryRun: boolean): Promise<void> {
  const key = await importKey(unlockCode(), true)
  const store = openStore(database)
  try {
    const now = new Date()
    await updateRates(store, now.toISOString()).catch((e: Error) => console.warn(`${e.message} (using stored rates)`))
    const parts = loadCatalog()
    const match = createMatcher(parts, JSON.parse(readFileSync(join(root, 'src/match/overrides.json'), 'utf8')))
    const listings = shops.flatMap((s) => CATEGORIES.flatMap((c) => store.current(s.id, c)))
    const products = buildProducts(listings, match, parts, (l) => store.history(l.shop, l.sku))
    if (products.length < 100) throw new Error(`only ${products.length} products: not publishing`)
    const runs = [...new Map(store.runs().map((r): [string, RunRow] => [`${r.shop}|${r.category}`, { ...r }])).values()]
    const files = await makeBundle(products, {
      shops: shops.map(({ id, name, country, host, currency }) => ({ id, name, country, host, currency })),
      rates: store.rates(), delivery, runs,
    }, key, now.getTime())
    files.set('backup.bin', await backup(database, key))

    await build({ configFile: join(root, 'vite.config.ts'), logLevel: 'warn' })
    writeFileSync(join(dist, '.nojekyll'), '')
    for (const [path, bytes] of files) {
      mkdirSync(dirname(join(dist, path)), { recursive: true })
      writeFileSync(join(dist, path), bytes)
    }
    const titles = listings.filter((l) => l.title.length > 12).slice(0, 2000).map((l) => l.title)
    checkSite(dist, [unlockCode(), ...titles])
    const size = [...files.values()].reduce((n, b) => n + b.length, 0)
    console.log(`${products.length} products, ${files.size} data files, ${(size / 1e6).toFixed(1)} MB`)
    if (dryRun) return console.log('Dry run: not pushed')
    pushSite(root, dist)
    console.log('Pushed to gh-pages')
  } finally {
    store.close()
  }
}

const [command, arg] = process.argv.slice(2)
if (command === 'key') {
  if (process.env.UNLOCK_CODE) throw new Error('.env already holds an unlock code. Remove that line first if you want a new one.')
  appendFileSync(envFile, `UNLOCK_CODE=${newCode()}\n`)
  console.log('A new unlock code is in the .env file. Save it in a password manager.')
} else if (command === 'deploy') {
  await deploy(arg === '--dry-run')
} else if (command === 'restore' && arg) {
  mkdirSync(dirname(database), { recursive: true })
  await restore(arg, database, await importKey(unlockCode()))
  console.log(`Restored ${database}`)
} else {
  throw new Error('use: key, deploy [--dry-run], or restore <file>')
}
