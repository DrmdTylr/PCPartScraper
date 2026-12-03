import test from 'node:test'
import assert from 'node:assert/strict'
import { alertItems, sendAlerts, type AlertItem } from './alerts.ts'
import type { Product } from '../derive/products.ts'
import { openStore } from './store.ts'

const HOUR = 3_600_000
const T0 = Date.parse('2026-06-01T00:00:00Z')
const item = (sku: string, pct: number, o: Partial<AlertItem> = {}): AlertItem => ({
  shop: 's', shopName: 'Shop', sku, name: `Part **${sku}** @everyone`, from: 10000, to: Math.round(10000 * (1 - pct / 100)),
  pct, currency: 'GBP', url: `https://s.test/${sku}`, link: `https://me.github.io/x/#/p/gpu/${sku}`, ...o,
})
function setup(firstRun = T0) {
  const store = openStore(':memory:')
  store.recordFailure({ shop: 's', category: 'cpu', at: new Date(firstRun).toISOString(), status: 'ok' })
  const posts: { body: { content: string; allowed_mentions: unknown } }[] = []
  let reply = (): Response => new Response('{"id":"1"}', { status: 200 })
  const fetchFn = (async (_url: string, init: RequestInit) => {
    posts.push({ body: JSON.parse(String(init.body)) })
    return reply()
  }) as unknown as typeof fetch
  const send = (items: AlertItem[], hours: number) =>
    sendAlerts(items, { store, webhook: 'https://discord.com/api/webhooks/1/abc', now: T0 + hours * HOUR, fetch: fetchFn, sleep: async () => {} })
  return { store, posts, send, fail: (r: () => Response) => { reply = r } }
}

test('nothing is sent during the first 72 hours', async () => {
  const { posts, send } = setup()
  assert.equal(await send([item('a', 20)], 71), 0)
  assert.equal(posts.length, 0)
  assert.equal(await send([item('a', 20)], 73), 1)
})
test('a drop is sent once, and again only after a further 5% fall', async () => {
  const { posts, send } = setup()
  await send([item('a', 20)], 80)
  await send([item('a', 20)], 86)
  await send([item('a', 22)], 92)
  assert.equal(posts.length, 1)
  await send([item('a', 26)], 98)
  assert.equal(posts.length, 2)
})
test('the same price is alerted again after 72 hours', async () => {
  const { posts, send } = setup()
  await send([item('a', 20)], 80)
  await send([item('a', 20)], 80 + 71)
  assert.equal(posts.length, 1)
  await send([item('a', 20)], 80 + 73)
  assert.equal(posts.length, 2)
})
test('under 10% is not sent', async () => {
  const { posts, send } = setup()
  await send([item('a', 9.9)], 80)
  assert.equal(posts.length, 0)
})
test('ten single alerts at most, then one summary, biggest first', async () => {
  const { posts, send } = setup()
  await send(Array.from({ length: 14 }, (_, i) => item(`p${i}`, 10 + i)), 80)
  assert.equal(posts.length, 11)
  assert.match(posts[0]!.body.content, /23%/)
  assert.match(posts[10]!.body.content, /4 more/)
})
test('mentions and markdown cannot get through', async () => {
  const { posts, send } = setup()
  await send([item('a', 20)], 80)
  assert.deepEqual(posts[0]!.body.allowed_mentions, { parse: [] })
  assert.doesNotMatch(posts[0]!.body.content, /\*\*a\*\*|@everyone/)
  assert.match(posts[0]!.body.content, /@​everyone/)
})
test('a failed send is retried next run, and the webhook never appears in errors', async () => {
  const { posts, send, fail } = setup()
  fail(() => new Response('nope', { status: 500 }))
  await assert.rejects(send([item('a', 20)], 80), (e: Error) => !e.message.includes('abc'))
  fail(() => new Response('{"id":"1"}', { status: 200 }))
  await send([item('a', 20)], 86)
  assert.equal(posts.length, 2)
})
test('a rate limit is waited out once', async () => {
  const { posts, send, fail } = setup()
  let first = true
  fail(() => {
    if (!first) return new Response('{"id":"1"}', { status: 200 })
    first = false
    return new Response('{"retry_after":1.5}', { status: 429 })
  })
  assert.equal(await send([item('a', 20)], 80), 1)
  assert.equal(posts.length, 2)
})
test('alert items come from fresh 24 hour drops, with links', () => {
  const now = Date.parse('2026-06-15T12:00:00Z')
  const at = (h: number) => new Date(now - h * HOUR).toISOString()
  const product = (id: string, points: [number, number][], seenHours = 1): Product => ({
    id, category: 'gpu', name: `Card ${id}`, brand: 'B', specs: {}, filters: {},
    offers: [{ shop: 's', sku: id, title: 't', url: `https://s.test/${id}`, price: points.at(-1)![1], currency: 'GBP', inStock: true,
      lastSeen: at(seenHours), history: points.map(([h, price]) => ({ at: at(h), price, inStock: true })) }],
  })
  const items = alertItems([
    product('a', [[100, 10000], [5, 8000]]), product('b', [[100, 10000], [50, 8000]]), product('c', [[100, 10000], [5, 8000]], 30),
  ], [{ id: 's', name: 'Shop' }], 'https://me.github.io/x/', now)
  assert.deepEqual(items.map((i) => [i.sku, i.pct, i.link, i.shopName]), [['a', 20, 'https://me.github.io/x/#/p/gpu/a', 'Shop']])
})
test('no webhook, no sending', async () => {
  const { store } = setup()
  assert.equal(await sendAlerts([item('a', 20)], { store, webhook: undefined, now: T0 + 80 * HOUR }), 0)
})
