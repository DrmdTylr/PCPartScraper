import test from 'node:test'
import assert from 'node:assert/strict'
import { openStore } from '../pipeline/store.ts'
import type { Listing, Shop } from '../shared/types.ts'
import { BadRequest, createIngest } from './ingest.ts'

const BASE = 'https://www.caseking.de'
/** The fake page is JSON: the skus it shows and its next page. */
const html = (skus: string[], next: string | null = null) => JSON.stringify({ skus, next })
const caseking = (extra: Partial<Shop> = {}): Shop => ({
  id: 'caseking', name: 'Caseking', country: 'DE', host: 'www.caseking.de', currency: 'EUR', vat: 0.19, capture: true,
  start: { cpu: [`${BASE}/cpu`] },
  parse: (page, _url, category) => {
    const { skus, next } = JSON.parse(page) as { skus: string[]; next: string | null }
    const listings: Listing[] = skus.map((sku) => ({
      shop: 'caseking', sku, category, title: `CPU ${sku}`, url: `${BASE}/p/${sku}`, price: 10000, currency: 'EUR', inStock: true,
    }))
    return { listings, seen: skus, invalid: 0, next }
  },
  parseProduct: () => ({ ean: '4711081234567' }),
  ...extra,
})

function setup(shop: Shop | null = caseking()) {
  const store = openStore(':memory:')
  let at = Date.parse('2026-12-04T00:00:00Z')
  const lines: string[] = []
  const samples: string[] = []
  const ingest = createIngest({
    store, shops: shop ? [shop] : [], now: () => new Date(at).toISOString(), log: (l) => lines.push(l),
    saveSample: (s, url) => (samples.push(`${s} ${url}`), `samples/${s}/x.html`),
  })
  return { store, ingest, lines, samples, later: (hours: number) => (at += hours * 3_600_000) }
}

/** Reads a whole category the way the extension's "Visit my list" does. */
function visit(ingest: ReturnType<typeof createIngest>, id: string, pages: Record<string, string>) {
  let url = ingest.begin(id, 'caseking', 'cpu').url
  const opened: string[] = []
  while (url) {
    opened.push(url)
    const r = ingest.page({ url, html: pages[url]!, visit: id })
    url = 'next' in r ? r.next : null
  }
  return opened
}

test('pages from other sites, or other parts of a shared host, are refused', () => {
  const { ingest } = setup()
  assert.throws(() => ingest.page({ url: 'https://evil.test/cpu', html: '' }), BadRequest)
  assert.throws(() => ingest.page({ url: 'http://www.caseking.de/cpu', html: '' }), BadRequest)
  assert.throws(() => ingest.page({ url: 'https://www.newegg.com/p/123', html: '' }), BadRequest, 'only Newegg UK')
  assert.throws(() => ingest.page({ url: 'not a url', html: '' }), BadRequest)
})

test('a shop without an adapter yet, or a sample asked for, keeps the page', () => {
  const none = setup(null)
  assert.deepEqual(none.ingest.page({ url: `${BASE}/cpu`, html: 'x' }), { saved: 'samples/caseking/x.html' })
  const some = setup()
  assert.ok('saved' in some.ingest.page({ url: `${BASE}/cpu`, html: html(['a']), sample: true }))
  assert.equal(some.store.current('caseking', 'cpu').length, 0)
  assert.equal(none.ingest.plan().find((s) => s.id === 'caseking')?.ready, false)
  assert.deepEqual(some.ingest.plan().find((s) => s.id === 'caseking')?.categories, ['cpu'])
})

test('a page the owner opens is stored, removes nothing, and does not set the usual size', () => {
  const { store, ingest } = setup()
  visit(ingest, 'v1', { [`${BASE}/cpu`]: html(['a', 'b', 'c']) })
  ingest.page({ url: `${BASE}/cpu?page=2&sort=price`, html: html(['d']) })
  assert.deepEqual(store.current('caseking', 'cpu').map((l) => l.sku), ['a', 'b', 'c', 'd'])
  assert.equal(store.runs().at(-1)?.status, 'page')
  assert.deepEqual(store.recentCounts('caseking', 'cpu', 8), [3])
})

test('a full visit pages through, stores complete, and listings it no longer shows go after three', () => {
  const { store, ingest, later } = setup()
  const pages = { [`${BASE}/cpu`]: html(['a'], `${BASE}/cpu?p=2`), [`${BASE}/cpu?p=2`]: html(['b']) }
  assert.deepEqual(visit(ingest, 'v1', pages), [`${BASE}/cpu`, `${BASE}/cpu?p=2`])
  assert.equal(store.runs().at(-1)?.complete, 1)
  const without = { [`${BASE}/cpu`]: html(['a'], `${BASE}/cpu?p=2`), [`${BASE}/cpu?p=2`]: html(['c']) }
  for (const v of ['v2', 'v3']) {
    later(6)
    visit(ingest, v, without)
  }
  assert.ok(store.current('caseking', 'cpu').some((l) => l.sku === 'b'), 'two misses keep it')
  later(6)
  visit(ingest, 'v4', without)
  assert.deepEqual(store.current('caseking', 'cpu').map((l) => l.sku), ['a', 'c'])
})

test('a visit keeps to the shop page limit', () => {
  const { store, ingest } = setup(caseking({ maxPages: 2 }))
  const pages: Record<string, string> = {}
  for (let i = 1; i <= 5; i++) pages[`${BASE}/cpu${i === 1 ? '' : `?p=${i}`}`] = html([`s${i}`], `${BASE}/cpu?p=${i + 1}`)
  assert.equal(visit(ingest, 'v1', pages).length, 2)
  assert.equal(store.runs().at(-1)?.complete, 0)
})

test('a challenge page stops the visit and keeps what was read, as incomplete', () => {
  const { store, ingest } = setup()
  const first = ingest.begin('v1', 'caseking', 'cpu').url!
  const r = ingest.page({ url: first, html: html(['a'], `${BASE}/cpu?p=2`), visit: 'v1' })
  assert.deepEqual(r, { listings: 1, next: `${BASE}/cpu?p=2` })
  const stop = ingest.page({ url: `${BASE}/cpu?p=2`, html: '<title>Just a moment...</title>', visit: 'v1' })
  assert.deepEqual(stop, { stop: 'challenge page', next: null })
  assert.equal(store.current('caseking', 'cpu').length, 1)
  assert.equal(store.runs().at(-1)?.complete, 0)
})

test('a challenge on the first page records a refusal', () => {
  const { store, ingest } = setup()
  const first = ingest.begin('v1', 'caseking', 'cpu').url!
  ingest.page({ url: first, html: '<title>Access denied</title>', visit: 'v1' })
  assert.match(store.runs().at(-1)?.status ?? '', /refused: challenge page/)
})

test('stopping a visit keeps what was read', () => {
  const { store, ingest } = setup()
  const first = ingest.begin('v1', 'caseking', 'cpu').url!
  ingest.page({ url: first, html: html(['a'], `${BASE}/cpu?p=2`), visit: 'v1' })
  ingest.end('v1')
  assert.equal(store.current('caseking', 'cpu').length, 1)
  assert.match(store.runs().at(-1)?.status ?? '', /ok/)
})

test('a product page of a stored listing gives its barcode', () => {
  const { store, ingest } = setup()
  visit(ingest, 'v1', { [`${BASE}/cpu`]: html(['a']) })
  assert.deepEqual(ingest.page({ url: `${BASE}/p/a?ref=x`, html: '' }), { product: true })
  assert.equal(store.current('caseking', 'cpu')[0]?.ean, '4711081234567')
  assert.deepEqual(ingest.page({ url: `${BASE}/p/zzz`, html: '' }), { ignored: 'not a listed product' })
})
