// The scheduled run: scrape, look up a few product pages, publish, send alerts and the misc summary. Logs to data/logs.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scraped, shops } from './adapters/index.ts'
import { loadCatalog } from './catalog/catalog.ts'
import { inScope, titleSpecs } from './derive/specs.ts'
import { createMatcher } from './match/matcher.ts'
import { alertItems, post, sendAlerts, webhooksFromEnv } from './pipeline/alerts.ts'
import { sendListAlerts } from './pipeline/list-alerts.ts'
import { createFetcher } from './pipeline/fetcher.ts'
import { lock } from './pipeline/lock.ts'
import { lookup } from './pipeline/lookup.ts'
import { sendMiscSummary } from './pipeline/misc.ts'
import { sendTemplates } from './pipeline/templates.ts'
import { scrape } from './pipeline/scrape.ts'
import { openStore } from './pipeline/store.ts'
import { deploy } from './publish/cli.ts'
import { isExcluded } from './shared/money.ts'
import { accounts, adminFromEnv } from './worker/admin.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const data = join(root, 'data')
const SITE = 'https://drmdtylr.github.io/PCPartScraper/'
/**
 * Product pages read per shop per run: Amazon's are capped at 25 (docs/terms-review.md), the other shops' at 50 (T-105).
 * Alternate is back at 25: it answered HTTP 429 at about 36 pages in every run from 05 Dec 18:17 (T-162).
 */
const lookupsPerShop = (shop: { id: string }) => (shop.id.startsWith('amazon') || shop.id === 'alternate' ? 25 : 50)

/** Log lines that also go to #run-status (docs/discord.md). */
const PROBLEM = /NOT STORED|not sent|failed/
const problems: string[] = []

mkdirSync(join(data, 'logs'), { recursive: true })
const logFile = join(data, 'logs', `${new Date().toISOString().slice(0, 7)}.log`)
const log = (line: string) => {
  const text = `${new Date().toISOString()} ${line}`
  console.log(text)
  appendFileSync(logFile, `${text}\n`)
  if (PROBLEM.test(line)) problems.push(line)
}
if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'))

const release = lock(join(data, 'scrape.lock'))
if (!release) {
  log('skipped: another scrape is running')
  process.exit(0)
}
let failed = false
try {
  const store = openStore(join(data, 'prices.db'))
  const get = createFetcher()
  const now = () => new Date().toISOString()
  try {
    log('scrape started')
    if (!(await scrape(scraped, { store, get, now, log }))) failed = true
    const match = createMatcher(loadCatalog(), JSON.parse(readFileSync(join(root, 'src/match/overrides.json'), 'utf8')))
    await lookup(scraped, {
      store, get, now, limit: lookupsPerShop, log,
      wanted: (l) => !match(l).partId && !isExcluded(l.title) && inScope(l.category, l.title, titleSpecs(l.category, l.title)),
    })
  } finally {
    store.close()
  }

  const products = await deploy({ dryRun: false, replace: false })
  log(`published ${products.length} products`)

  const alerts = openStore(join(data, 'prices.db'))
  try {
    const sent = await sendAlerts(alertItems(products, shops, SITE, Date.now(), alerts.rates()), { store: alerts, webhooks: webhooksFromEnv(), now: Date.now(), log })
    log(`alerts sent: ${sent}`)
    const misc = products.filter((p) => p.miscWhy?.length).length
    // A failed summary is logged but does not fail the run: the prices are already published.
    const told = await sendMiscSummary(products, { store: alerts, webhook: process.env.DISCORD_WEBHOOK_ADMIN || process.env.DISCORD_WEBHOOK_URL, site: SITE })
      .catch((e: Error) => (log(`misc summary not sent: ${e.message}`), false))
    log(`misc parts: ${misc}${told ? ', summary sent' : ''}`)
    // Each person's tracked parts (T-126). Skipped until the accounts API is set up; a failure here is logged only.
    const admin = adminFromEnv()
    if (admin) {
      await accounts(admin).then(
        async (list) => {
          const people = await sendListAlerts(products, list, { shops, rates: alerts.rates() }, SITE, { store: alerts, now: Date.now(), log })
          log(`list alerts: ${people} of ${list.length} accounts told`)
        },
        (e: Error) => log(`list alerts not sent: ${e.message}`),
      )
      // The featured template builds (T-186) follow the new prices. Skipped before the first bench:sync.
      const bench = join(root, 'catalog/bench.json')
      if (existsSync(bench)) {
        await sendTemplates(products, { shops: shops.map(({ id, name, country, host, currency }) => ({ id, name, country, host, currency })), rates: alerts.rates() },
          JSON.parse(readFileSync(bench, 'utf8')), admin, Date.now()).then(
          (n) => log(`template builds: ${n} updated`),
          (e: Error) => log(`template builds not sent: ${e.message}`),
        )
      }
    }
  } finally {
    alerts.close()
  }
} catch (e) {
  failed = true
  log(`failed: ${(e as Error).message}`)
} finally {
  release()
  log(failed ? 'finished with problems' : 'finished')
  process.exitCode = failed ? 1 : 0
  await tellAdmin()
}

/** Posts the run's problems to #run-status, if that channel is set up. A failure here is only logged. */
async function tellAdmin() {
  const hook = process.env.DISCORD_WEBHOOK_RUN || process.env.DISCORD_WEBHOOK_ADMIN
  if (!hook || !problems.length) return
  const lines = problems.slice(0, 20).map((l) => `- ${l}`)
  if (problems.length > 20) lines.push(`- and ${problems.length - 20} more, in data/logs`)
  await post(hook, { embeds: [{ title: 'Run finished with problems', color: 0xef4444, description: lines.join('\n').slice(0, 4000), timestamp: new Date().toISOString() }] }, {})
    .catch((e: Error) => console.log(`run status not sent: ${e.message}`))
}
