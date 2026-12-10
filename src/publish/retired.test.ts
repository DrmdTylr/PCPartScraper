import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Product } from '../derive/products.ts'
import { keepRetired } from './retired.ts'

const offer = (shop: string, sku: string, inStock: boolean | null) => ({
  shop, sku, title: sku, url: `https://x/${sku}`, price: 100, currency: 'EUR' as const, inStock, lastSeen: '2026-12-09T12:00:00.000Z',
  history: [{ at: '2026-12-09T12:00:00.000Z', price: 100, inStock }],
})
const product = (id: string, offers: ReturnType<typeof offer>[]) => ({ id, category: 'ram', name: id, brand: 'X', specs: {}, filters: {}, offers }) as unknown as Product

test('a retired offer stays, sold out from just after it was last seen (T-337)', () => {
  const [p] = keepRetired([product('p', [offer('alt', 'a', true)])], new Set(['alt|a']))
  assert.equal(p!.offers[0]!.inStock, false)
  assert.deepEqual(p!.offers[0]!.history.at(-1), { at: '2026-12-09T12:00:00.001Z', price: 100, inStock: false })
})

test('a retired offer goes when the same shop still lists the product under another number (T-337)', () => {
  const [p] = keepRetired([product('p', [offer('alt', 'old', false), offer('alt', 'new', true), offer('scan', 's', false)])], new Set(['alt|old', 'scan|s']))
  assert.deepEqual(p!.offers.map((o) => o.sku), ['new', 's'])
})

test('live offers are left as they are (T-337)', () => {
  const live = product('p', [offer('alt', 'a', true)])
  assert.deepEqual(keepRetired([live], new Set()), [live])
})
