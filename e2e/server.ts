// Serves the test builds the way GitHub Pages would: static files under /PCPartScraper/, real 404s.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { root } from './demo.ts'

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.bin': 'application/octet-stream' }
for (const [name, port] of [['main', 4181], ['young', 4183]] as const) {
  createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)
    const file = path === '/PCPartScraper/' ? '/index.html' : path.replace(/^\/PCPartScraper/, '')
    readFile(join(root, name, normalize(file))).then(
      (body) => res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body),
      () => res.writeHead(404, { 'content-type': 'text/plain' }).end('not found'),
    )
  }).listen(port, '127.0.0.1')
}
