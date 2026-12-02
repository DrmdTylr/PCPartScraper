import test from 'node:test'
import assert from 'node:assert/strict'
import { crawl } from './crawl.ts'
import { Refused } from './fetcher.ts'
import type { Listing, Page, Shop } from '../shared/types.ts'

const item = (sku: string): Listing => ({
  shop: 's', sku, category: 'cpu', title: sku, url: `https://s.test/${sku}`, price: 100, currency: 'GBP', inStock: true,
})
const shop = (pages: Record<string, Partial<Page> & { skus: string[] }>, start = ['https://s.test/1']): Shop => ({
  id: 's', name: 'S', country: 'GB', host: 's.test', currency: 'GBP', vat: 0.2, start: { cpu: start },
  parse: (_html, url) => {
    const { skus, ...rest } = pages[url]!
    return { listings: skus.map(item), seen: skus, invalid: 0, next: null, ...rest }
  },
})
const get = async () => ''

test('follows pages and several starting points', async () => {
  const s = shop({
    'https://s.test/1': { skus: ['a'], next: 'https://s.test/2' },
    'https://s.test/2': { skus: ['b'], invalid: 1 },
    'https://s.test/x': { skus: ['c'] },
  }, ['https://s.test/1', 'https://s.test/x'])
  const r = await crawl(s, 'cpu', get)
  assert.deepEqual(r.listings.map((l) => l.sku), ['a', 'b', 'c'])
  assert.equal(r.complete, true)
  assert.equal(r.invalid, 1)
})

test('a shop with a page limit stops there quietly, as incomplete', async () => {
  const pages: Record<string, { skus: string[]; next?: string }> = {}
  for (let i = 1; i <= 12; i++) pages[`https://s.test/${i}`] = { skus: [`p${i}`], next: `https://s.test/${i + 1}` }
  const fetched: string[] = []
  const r = await crawl({ ...shop(pages), maxPages: 8 }, 'cpu', async (url) => { fetched.push(url); return '' })
  assert.equal(fetched.length, 8)
  assert.equal(r.listings.length, 8)
  assert.equal(r.complete, false)
  assert.equal(r.problem, null)
})

test('a repeated page stops the crawl as incomplete', async () => {
  const s = shop({
    'https://s.test/1': { skus: ['a'], next: 'https://s.test/2' },
    'https://s.test/2': { skus: ['a'], next: 'https://s.test/3' },
  })
  const r = await crawl(s, 'cpu', get)
  assert.equal(r.complete, false)
  assert.equal(r.listings.length, 1)
})

test('partial and empty later pages are incomplete', async () => {
  assert.equal((await crawl(shop({ 'https://s.test/1': { skus: ['a'], partial: true } }), 'cpu', get)).complete, false)
  const empty = shop({ 'https://s.test/1': { skus: ['a'], next: 'https://s.test/2' }, 'https://s.test/2': { skus: [] } })
  assert.equal((await crawl(empty, 'cpu', get)).complete, false)
})

test('a failure on a later page keeps what was found, as incomplete', async () => {
  const s = shop({ 'https://s.test/1': { skus: ['a'], next: 'https://s.test/2' } })
  const r = await crawl(s, 'cpu', async (url) => {
    if (url.endsWith('2')) throw new Refused('HTTP 429')
    return ''
  })
  assert.equal(r.listings.length, 1)
  assert.equal(r.complete, false)
  assert.match(r.problem ?? '', /429/)
})

test('a failure on the first page throws', async () => {
  await assert.rejects(crawl(shop({}), 'cpu', async () => { throw new Refused('HTTP 403') }), Refused)
})
