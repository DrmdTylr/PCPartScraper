import test from 'node:test'
import assert from 'node:assert/strict'
import { alertItems, sendAlerts, targets, webhooksFromEnv, type AlertItem, type Webhooks } from './alerts.ts'
import type { Product } from '../derive/products.ts'
import { openStore } from './store.ts'

const HOUR = 3_600_000
const T0 = Date.parse('2026-06-01T00:00:00Z')
const item = (sku: string, pct: number, o: Partial<AlertItem> = {}): AlertItem => ({
  shop: 's', shopName: 'Shop', sku, name: `Part **${sku}** @everyone`, category: 'gpu', from: 10000, to: Math.round(10000 * (1 - pct / 100)),
  pct, was: 10000, currency: 'EUR', url: `https://s.test/${sku}`, link: `https://me.github.io/x/#/p/gpu/${sku}`, image: `https://img.test/${sku}.jpg`,
  nextName: 'Other', fire: false, ...o,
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
test('a deal is sent once per price, and again as soon as that shop goes lower', async () => {
  const { posts, send } = setup()
  await send([item('a', 20)], 80)
  await send([item('a', 20)], 86)
  // The other shop got dearer: a bigger gap, the same price here.
  await send([item('a', 30, { to: 8000 })], 92)
  assert.equal(posts.length, 1)
  await send([item('a', 22)], 98)
  assert.equal(posts.length, 2)
})
test('the same price is never sent again; a higher one only after 72 hours', async () => {
  const { posts, send } = setup()
  await send([item('a', 20)], 80)
  await send([item('a', 20)], 80 + 500)
  await send([item('a', 18)], 80 + 71)
  assert.equal(posts.length, 1)
  await send([item('a', 18)], 80 + 73)
  assert.equal(posts.length, 2)
})
test('under 5% is not sent', async () => {
  const { posts, send } = setup()
  await send([item('a', 4.9)], 80)
  assert.equal(posts.length, 0)
  await send([item('a', 5)], 80)
  assert.equal(posts.length, 1)
})
test('a deal at the lowest price any shop has had in 30 days is marked with fire', async () => {
  const { posts, send } = setup()
  await send([item('a', 20, { fire: true }), item('b', 20)], 80)
  const [hot, plain] = posts[0]!.body.embeds! as unknown as { title: string; footer: { text: string } }[]
  assert.match(hot!.title, /^🔥 /)
  assert.match(hot!.footer.text, /lowest price at any shop in 30 days/)
  assert.doesNotMatch(plain!.title + plain!.footer.text, /🔥/)
})
test('every deal is a card, ten to a message, biggest first', async () => {
  const { posts, send } = setup()
  assert.equal(await send(Array.from({ length: 34 }, (_, i) => item(`p${i}`, 10 + i / 10)), 80), 34)
  assert.deepEqual(posts.map((p) => p.body.embeds?.length ?? 0), [10, 10, 10, 4])
  assert.ok(posts.every((p) => p.body.content === undefined))
  assert.match(posts[0]!.body.embeds![0]!.description, /13\.3% under/)
})
test('an embed has the prices, the part type colour and the links', async () => {
  const { posts, send } = setup()
  await send([item('a', 20, { image: 'https://img.test/a.jpg' })], 80)
  const e = posts[0]!.body.embeds![0]! as unknown as { url: string; color: number; thumbnail: { url: string }; fields: { value: string }[]; description: string }
  assert.equal(e.url, 'https://s.test/a')
  assert.equal(e.color, 0x22c55e)
  assert.equal(e.thumbnail.url, 'https://img.test/a.jpg')
  assert.deepEqual(e.fields.map((f) => f.value), ['€80.00', '€100.00 at Other', '€20.00'])
  assert.match(e.description, /\[price history\]\(https:\/\/me\.github\.io\/x\/#\/p\/gpu\/a\)/)
})
test('deals go to their part type channel, and 15% or more to big deals too', async () => {
  const { posts, send } = setup()
  const w: Webhooks = { fallback: 'https://x/fallback', big: 'https://x/big', category: { gpu: 'https://x/gpu' } }
  assert.equal(await send([item('a', 15), item('b', 12), item('c', 12, { category: 'cpu' })], 80, w), 3)
  const to = (u: string) => posts.filter((p) => p.url.startsWith(u)).flatMap((p) => p.body.embeds!)
  assert.equal(to('https://x/gpu').length, 2)
  assert.equal(to('https://x/big').length, 1)
  assert.equal(to('https://x/fallback').length, 1)
  const pics = (u: string) => to(u).map((e) => Object.keys(e).filter((k) => k === 'image' || k === 'thumbnail'))
  assert.deepEqual(pics('https://x/big'), [['image']])
  assert.deepEqual(pics('https://x/gpu'), [['thumbnail'], ['thumbnail']])
  assert.deepEqual(targets(item('d', 15), { big: 'https://x/big', category: {} }), ['https://x/big'])
  assert.deepEqual(targets(item('d', 14.9), { big: 'https://x/big', category: {} }), [])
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
test('alert items are shops under the cheapest other shop, in euro, with links', () => {
  const now = Date.parse('2026-06-15T12:00:00Z')
  const at = (h: number) => new Date(now - h * HOUR).toISOString()
  const offer = (shop: string, price: number, o: { seenHours?: number; currency?: 'EUR' | 'GBP' } = {}) => ({
    shop, sku: shop, title: 't', url: `https://${shop}.test/`, price, currency: o.currency ?? 'EUR' as const, inStock: true,
    lastSeen: at(o.seenHours ?? 1), history: [{ at: at(100), price: price + 1000, inStock: true }, { at: at(5), price, inStock: true }],
  })
  const product = (id: string, offers: ReturnType<typeof offer>[]): Product => ({ id, category: 'gpu', name: `Card ${id}`, brand: 'B', specs: {}, filters: {}, offers })
  const shops = [{ id: 's', name: 'Shop' }, { id: 't', name: 'Tee' }]
  const items = alertItems([
    product('a', [offer('s', 8000), offer('t', 10000)]),
    product('b', [offer('s', 8000)]),
    product('c', [offer('s', 8000, { seenHours: 30 }), offer('t', 10000)]),
    // £70 at 1.2 is €84, under Tee's €100.
    product('d', [offer('s', 7000, { currency: 'GBP' }), offer('t', 10000)]),
  ], shops, 'https://me.github.io/x/', now, { '2026-06-15': 1.2 })
  assert.deepEqual(items.map((i) => [i.sku, i.pct, i.to, i.from, i.nextName, i.currency, i.link]), [
    ['s', 20, 8000, 10000, 'Tee', 'EUR', 'https://me.github.io/x/#/p/gpu/a'],
    ['s', 16, 8400, 10000, 'Tee', 'EUR', 'https://me.github.io/x/#/p/gpu/d'],
  ])
  assert.equal(items[0]!.fire, true)
  // A shop that has sat under the others for days is not a deal (T-204).
  const old = (shop: string, price: number) => ({ ...offer(shop, price), history: [{ at: at(100), price, inStock: true }] })
  assert.deepEqual(alertItems([product('e', [old('s', 8000), offer('t', 10000)])], shops, 'https://me.github.io/x/', now), [])
})
test('a deal at a shop without a picture borrows another shop\'s picture of the part', () => {
  const now = Date.parse('2026-06-15T12:00:00Z')
  const at = (h: number) => new Date(now - h * HOUR).toISOString()
  const offer = (shop: string, price: number, image?: string) => ({ shop, sku: shop, title: 't', url: `https://${shop}.test/`, price, currency: 'EUR' as const,
    inStock: true, lastSeen: at(1), history: [{ at: at(100), price: price + 1000, inStock: true }, { at: at(5), price, inStock: true }], ...(image ? { image } : {}) })
  const p: Product = { id: 'a', category: 'gpu', name: 'Card', brand: 'B', specs: {}, filters: {}, offers: [offer('s', 8000), offer('t', 10000, 'https://t.test/a.jpg')] }
  assert.deepEqual(alertItems([p], [], 'https://me.github.io/x/', now).map((i) => i.image), ['https://t.test/a.jpg'])
})
test('no webhook, no sending', async () => {
  const { store } = setup()
  assert.equal(await sendAlerts([item('a', 20)], { store, webhooks: { category: {} }, now: T0 + 80 * HOUR }), 0)
})

/** Real listings from the week of 01 Dec (data/prices.db), as [time, price or null, in stock] steps. */
const real = (shop: string, currency: 'EUR' | 'GBP', lastSeen: string, steps: [string, number | null, boolean][]) => ({
  shop, sku: shop, title: 't', url: `https://${shop}.test/`, currency, lastSeen,
  price: steps.at(-1)![1], inStock: steps.at(-1)![2], history: steps.map(([at, price, inStock]) => ({ at: `2026-${at}:00Z`, price, inStock })),
})
const part = (id: string, offers: ReturnType<typeof real>[]): Product => ({ id, category: 'psu', name: id, brand: 'B', specs: {}, filters: {}, offers })
const RATES = { '2026-12-04': 1.1989, '2026-12-07': 1.1952, '2026-12-08': 1.1977 }

test('T-254: a shop that sat 10.7% under Alternate all week is not posted (Caseking, SeaSonic CORE GC-750, 06 Dec)', () => {
  const p = part('gc-750', [
    real('alternate', 'EUR', '2026-12-05T12:12:00Z', [['12-01T22:27', 8390, true], ['12-03T00:12', 8390, false], ['12-03T11:10', 8390, true], ['12-04T12:12', 8390, false], ['12-05T12:12', 8390, true]]),
    real('scan', 'GBP', '2026-12-05T18:07:00Z', [['12-02T14:43', 7999, true], ['12-04T18:07', 7999, false]]),
    real('awd-it', 'GBP', '2026-12-05T18:07:00Z', [['12-02T14:48', 8395, true], ['12-05T06:11', 8395, false]]),
    real('caseking', 'EUR', '2026-12-05T17:15:00Z', [['12-04T11:52', 7490, true]]),
  ])
  assert.deepEqual(alertItems([p], [], '', Date.parse('2026-12-06T00:18:00Z'), RATES), [])
})

test('T-254: a part posted while its cheapest price rose is not posted (Scan, Core Ultra 9 285, 08 Dec)', () => {
  const p = part('ultra-9-285', [
    // Alternate had it in stock at €619 on 01-02 Dec: cheaper than Scan's €688.67 now.
    real('alternate', 'EUR', '2026-12-08T18:07:00Z', [['12-01T22:27', 61900, true], ['12-02T09:57', 61900, false], ['12-02T18:07', 67700, false], ['12-04T18:07', 68000, false], ['12-08T18:07', 67800, false]]),
    real('scan', 'GBP', '2026-12-08T18:07:00Z', [['12-02T14:43', 57998, true], ['12-08T18:07', 57499, true]]),
    real('overclockers', 'GBP', '2026-12-08T18:07:00Z', [['12-01T22:27', 57899, false]]),
    real('awd-it', 'GBP', '2026-12-08T18:07:00Z', [['12-02T14:44', 67995, true]]),
    real('caseking', 'EUR', '2026-12-06T15:56:00Z', [['12-04T11:30', 64247, true]]),
  ])
  assert.deepEqual(alertItems([p], [], '', Date.parse('2026-12-08T18:17:00Z'), RATES), [])
})

test('T-254: a true new cheapest price is still posted, with how far the cheapest fell (SeaSonic FOCUS GX-750 V4 White, 08 Dec)', async () => {
  const p = part('gx-750', [
    real('alternate', 'EUR', '2026-12-08T12:12:00Z', [['12-01T22:27', 12990, true], ['12-08T12:12', 8990, true]]),
    real('awd-it', 'GBP', '2026-12-08T12:07:00Z', [['12-02T14:48', 14195, true]]),
  ])
  const items = alertItems([p], [{ id: 'alternate', name: 'Alternate' }, { id: 'awd-it', name: 'AWD-IT' }], '', Date.parse('2026-12-08T12:17:00Z'), RATES)
  assert.deepEqual(items.map((i) => [i.shop, i.to, i.was, i.from, i.pct]), [['alternate', 8990, 12990, 17001, 47.1]])
  const { posts, send } = setup()
  await send(items, 80)
  assert.match(posts[0]!.body.embeds![0]!.description, /The cheapest at any shop fell from €129\.90 to €89\.90\./)
})
