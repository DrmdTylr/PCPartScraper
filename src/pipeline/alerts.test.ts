import test from 'node:test'
import assert from 'node:assert/strict'
import { alertItems, sendAlerts, targets, webhooksFromEnv, type AlertItem, type Webhooks } from './alerts.ts'
import type { Product } from '../derive/products.ts'
import { openStore } from './store.ts'

const HOUR = 3_600_000
const T0 = Date.parse('2026-06-01T00:00:00Z')
const item = (sku: string, pct: number, o: Partial<AlertItem> = {}): AlertItem => ({
  shop: 's', shopName: 'Shop', sku, name: `Part **${sku}** @everyone`, category: 'gpu', from: 10000, to: Math.round(10000 * (1 - pct / 100)),
  pct, currency: 'GBP', url: `https://s.test/${sku}`, link: `https://me.github.io/x/#/p/gpu/${sku}`, image: `https://img.test/${sku}.jpg`, ...o,
})
function setup(firstRun = T0) {
  const store = openStore(':memory:')
  store.recordFailure({ shop: 's', category: 'cpu', at: new Date(firstRun).toISOString(), status: 'ok' })
  type Body = { content?: string; embeds?: { title: string; color: number; description: string; fields: { name: string; value: string }[] }[]; allowed_mentions: unknown }
  const posts: { url: string; body: Body }[] = []
  let reply = (_url: string): Response => new Response('{"id":"1"}', { status: 200 })
  const fetchFn = (async (url: string, init: RequestInit) => {
    posts.push({ url, body: JSON.parse(String(init.body)) })
    return reply(url)
  }) as unknown as typeof fetch
  const send = (items: AlertItem[], hours: number, webhooks: Webhooks = { fallback: 'https://discord.com/api/webhooks/1/abc', category: {} }) =>
    sendAlerts(items, { store, webhooks, now: T0 + hours * HOUR, fetch: fetchFn, sleep: async () => {} })
  return { store, posts, send, fail: (r: (url: string) => Response) => { reply = r } }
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
test('ten embeds to a message, thirty at most, then one list, biggest first', async () => {
  const { posts, send } = setup()
  assert.equal(await send(Array.from({ length: 34 }, (_, i) => item(`p${i}`, 10 + i / 10)), 80), 34)
  assert.deepEqual(posts.map((p) => p.body.embeds?.length ?? 0), [10, 10, 10, 0])
  assert.match(posts[0]!.body.embeds![0]!.description, /13\.3% off/)
  assert.match(posts[3]!.body.content!, /^4 more drops/)
})
test('an embed has the prices, the part type colour and the links', async () => {
  const { posts, send } = setup()
  await send([item('a', 20, { image: 'https://img.test/a.jpg' })], 80)
  const e = posts[0]!.body.embeds![0]! as unknown as { url: string; color: number; thumbnail: { url: string }; fields: { value: string }[]; description: string }
  assert.equal(e.url, 'https://s.test/a')
  assert.equal(e.color, 0x22c55e)
  assert.equal(e.thumbnail.url, 'https://img.test/a.jpg')
  assert.deepEqual(e.fields.map((f) => f.value), ['£80.00', '£100.00', '£20.00'])
  assert.match(e.description, /\[price history\]\(https:\/\/me\.github\.io\/x\/#\/p\/gpu\/a\)/)
})
test('drops go to their part type channel, and 25% or more to big deals too', async () => {
  const { posts, send } = setup()
  const w: Webhooks = { fallback: 'https://x/fallback', big: 'https://x/big', category: { gpu: 'https://x/gpu' } }
  assert.equal(await send([item('a', 30), item('b', 12), item('c', 12, { category: 'cpu' })], 80, w), 3)
  const to = (u: string) => posts.filter((p) => p.url.startsWith(u)).flatMap((p) => p.body.embeds!)
  assert.equal(to('https://x/gpu').length, 2)
  assert.equal(to('https://x/big').length, 1)
  assert.equal(to('https://x/fallback').length, 1)
  const pics = (u: string) => to(u).map((e) => Object.keys(e).filter((k) => k === 'image' || k === 'thumbnail'))
  assert.deepEqual(pics('https://x/big'), [['image']])
  assert.deepEqual(pics('https://x/gpu'), [['thumbnail'], ['thumbnail']])
  assert.deepEqual(targets(item('d', 25), { big: 'https://x/big', category: {} }), ['https://x/big'])
  assert.deepEqual(targets(item('d', 24.9), { big: 'https://x/big', category: {} }), [])
})
test('one broken channel does not stop the others, and its drops wait for the next run', async () => {
  const { store, send, fail } = setup()
  fail((url) => url.startsWith('https://x/cpu') ? new Response('gone', { status: 404 }) : new Response('{}', { status: 200 }))
  const w: Webhooks = { category: { gpu: 'https://x/gpu', cpu: 'https://x/cpu' } }
  assert.equal(await send([item('a', 20), item('b', 20, { category: 'cpu' })], 80, w), 1)
  assert.equal(store.lastAlert('s', 'b'), undefined)
  assert.equal(store.lastAlert('s', 'a')?.pct, 20)
})
test('the webhooks are read from the environment', () => {
  assert.deepEqual(webhooksFromEnv({ DISCORD_WEBHOOK_URL: 'u', DISCORD_WEBHOOK_BIG: 'b', DISCORD_WEBHOOK_ADMIN: 'a', DISCORD_WEBHOOK_RUN: 'r', DISCORD_WEBHOOK_GPU: 'g', DISCORD_WEBHOOK_CPU: '' }),
    { fallback: 'u', big: 'b', category: { gpu: 'g' } })
})
test('mentions and markdown cannot get through', async () => {
  const { posts, send } = setup()
  await send([item('a', 20)], 80)
  assert.deepEqual(posts[0]!.body.allowed_mentions, { parse: [] })
  const title = posts[0]!.body.embeds![0]!.title
  assert.doesNotMatch(title, /\*\*a\*\*|@everyone/)
  assert.match(title, /@​everyone/)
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
test('a drop at a shop without a picture borrows another shop\'s picture of the part', () => {
  const now = Date.parse('2026-06-15T12:00:00Z')
  const at = (h: number) => new Date(now - h * HOUR).toISOString()
  const offer = (shop: string, image?: string) => ({ shop, sku: shop, title: 't', url: `https://${shop}.test/`, price: 8000, currency: 'GBP' as const,
    inStock: true, lastSeen: at(1), history: [{ at: at(100), price: 10000, inStock: true }, { at: at(5), price: 8000, inStock: true }], ...(image ? { image } : {}) })
  const p: Product = { id: 'a', category: 'gpu', name: 'Card', brand: 'B', specs: {}, filters: {}, offers: [offer('s'), offer('t', 'https://t.test/a.jpg')] }
  assert.deepEqual(alertItems([p], [], 'https://me.github.io/x/', now).map((i) => i.image), ['https://t.test/a.jpg', 'https://t.test/a.jpg'])
})
test('no webhook, no sending', async () => {
  const { store } = setup()
  assert.equal(await sendAlerts([item('a', 20)], { store, webhooks: { category: {} }, now: T0 + 80 * HOUR }), 0)
})
