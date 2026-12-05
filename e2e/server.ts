// Serves the test builds the way GitHub Pages would: static files under /PCPartScraper/, real 404s.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { handle } from '../src/worker/api.ts'
import { sqliteD1 } from '../src/worker/sqlite-d1.ts'
import { ACCOUNTS_SITE, ADMIN_TOKEN, API_URL, CODE, root } from './demo.ts'

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.bin': 'application/octet-stream' }
for (const [name, port] of [['main', 4181], ['young', 4183], ['accounts', 4184]] as const) {
  createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)
    const file = path === '/PCPartScraper/' ? '/index.html' : path.replace(/^\/PCPartScraper/, '')
    readFile(join(root, name, normalize(file))).then(
      (body) => res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body),
      () => res.writeHead(404, { 'content-type': 'text/plain' }).end('not found'),
    )
  }).listen(port, '127.0.0.1')
}

// The accounts API, as on Cloudflare but on Node's SQLite.
const env = { DB: sqliteD1(), SITE_URL: ACCOUNTS_SITE, DATA_KEY: CODE, ADMIN_TOKEN, OWNER: 'siteowner' }
createServer((req, res) => {
  const chunks: Buffer[] = []
  req.on('data', (c: Buffer) => chunks.push(c))
  req.on('end', () => {
    const url = new URL(req.url ?? '/', API_URL)
    if (url.pathname === '/test/key') {
      // A new data key, as after "npm run key" and a publish.
      env.DATA_KEY = url.searchParams.get('code') ?? CODE
      res.writeHead(200).end('{}')
      return
    }
    const headers = new Headers()
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
    // Each request from its own address, so the sign-up limit (tested in src/worker/api.test.ts) does not stop the tests.
    headers.set('cf-connecting-ip', `10.${Math.floor(Math.random() * 1e6)}`)
    const body = chunks.length && req.method !== 'GET' && req.method !== 'HEAD' ? Buffer.concat(chunks) : undefined
    void handle(new Request(url, { method: req.method ?? 'GET', headers, ...(body ? { body } : {}) }), env, { iterations: 1000 })
      .then(async (r) => {
        res.writeHead(r.status, Object.fromEntries(r.headers))
        res.end(Buffer.from(await r.arrayBuffer()))
      })
  })
}).listen(4185, '127.0.0.1')
