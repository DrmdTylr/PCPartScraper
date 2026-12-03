// Local server the browser extension sends shop pages to (T-012). Listens on 127.0.0.1 only.
// Run with `npm run ingest`; the "PC part prices ingest" task starts it at logon.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { shops } from '../adapters/index.ts'
import { openStore } from '../pipeline/store.ts'
import { CATEGORIES } from '../shared/types.ts'
import { BadRequest, createIngest, type PageInput } from './ingest.ts'

export const PORT = 4182
const MAX_BODY = 8 * 1024 * 1024

const root = fileURLToPath(new URL('../../', import.meta.url))
const data = join(root, 'data')
mkdirSync(join(data, 'logs'), { recursive: true })

const tokenFile = join(data, 'ingest-token')
if (!existsSync(tokenFile)) writeFileSync(tokenFile, randomBytes(24).toString('hex'), { mode: 0o600 })
const token = Buffer.from(readFileSync(tokenFile, 'utf8').trim())

const log = (line: string) => {
  const text = `${new Date().toISOString()} ${line}`
  console.log(text)
  appendFileSync(join(data, 'logs', 'ingest.log'), `${text}\n`)
}

const store = openStore(join(data, 'prices.db'))
const ingest = createIngest({
  store,
  shops,
  now: () => new Date().toISOString(),
  log,
  saveSample(shop, url, html) {
    const dir = join(data, 'samples', shop)
    mkdirSync(dir, { recursive: true })
    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}.html`
    writeFileSync(join(dir, name), html)
    appendFileSync(join(dir, 'index.tsv'), `${name}\t${url}\n`)
    log(`${shop}: sample saved, ${new URL(url).pathname}`)
    return `samples/${shop}/${name}`
  },
})

function authorised(req: IncomingMessage): boolean {
  const given = Buffer.from(String(req.headers['x-token'] ?? ''))
  // Only the extension: a web page cannot set this origin, and other local programs do not know the token.
  const origin = String(req.headers.origin ?? '')
  return given.length === token.length && timingSafeEqual(given, token) && (!origin || origin.startsWith('chrome-extension://'))
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) throw new BadRequest('page too large')
    chunks.push(chunk as Buffer)
  }
  const value = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
  if (!value || typeof value !== 'object') throw new BadRequest('expected an object')
  return value as Record<string, unknown>
}

const text = (v: unknown, name: string): string => {
  if (typeof v !== 'string' || !v) throw new BadRequest(`${name} missing`)
  return v
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const reply = (status: number, value: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    res.end(JSON.stringify(value))
  }
  if (!authorised(req)) return reply(401, { error: 'wrong or missing token' })
  try {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname
    if (req.method === 'GET' && path === '/plan') return reply(200, { shops: ingest.plan() })
    if (req.method !== 'POST') return reply(404, { error: 'not found' })
    const b = await body(req)
    if (path === '/visit') {
      const category = CATEGORIES.find((c) => c === b.category)
      if (!category) throw new BadRequest('unknown category')
      return reply(200, ingest.begin(text(b.visit, 'visit'), text(b.shop, 'shop'), category))
    }
    if (path === '/page') {
      const input: PageInput = { url: text(b.url, 'url'), html: text(b.html, 'html'), sample: b.sample === true }
      if (typeof b.visit === 'string') input.visit = b.visit
      return reply(200, ingest.page(input))
    }
    if (path === '/end') return reply(200, (ingest.end(text(b.visit, 'visit')), { ended: true }))
    return reply(404, { error: 'not found' })
  } catch (e) {
    if (e instanceof BadRequest || e instanceof SyntaxError) return reply(400, { error: e.message })
    log(`error: ${(e as Error).message}`)
    return reply(500, { error: (e as Error).message })
  }
}

const server = createServer((req, res) => void handle(req, res))
server.on('error', (e) => {
  log(`not started: ${e.message}`)
  process.exit(1)
})
server.listen(PORT, '127.0.0.1', () => log(`listening on 127.0.0.1:${PORT}`))
const stop = () => server.close(() => (store.close(), process.exit(0)))
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
