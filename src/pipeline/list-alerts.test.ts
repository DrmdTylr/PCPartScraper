import test from 'node:test'
import assert from 'node:assert/strict'
import type { Product } from '../derive/products.ts'
import type { AdminAccount, Build, Item } from '../worker/api.ts'
import { listAlerts, sendListAlerts } from './list-alerts.ts'
import { openStore } from './store.ts'

const HOUR = 3_600_000
const NOW = Date.parse('2026-12-04T12:00:00Z')
const SITE = 'https://me.github.io/x/'
const prices = { shops: [{ id: 'ash', name: 'Ash Parts', country: 'IE' as const, host: 'ash.example', currency: 'EUR' as const },
  { id: 'birch', name: 'Birch PC', country: 'IE' as const, host: 'birch.example', currency: 'EUR' as const }], rates: {} }
const HOOK = 'https://discord.com/api/webhooks/1/abc'

/** A part at one shop: [hours ago, euro cents] steps. */
const product = (id: string, steps: [number, number][], o: { capacity?: number; inStock?: boolean } = {}): Product => {
  const history = steps.map(([h, price]) => ({ at: new Date(NOW - h * HOUR).toISOString(), price, inStock: o.inStock ?? true }))
  return {
    id, category: 'ram', name: `Kit ${id}`, brand: 'Brand', specs: { capacity: o.capacity ?? 32 }, filters: {},
    offers: [{ shop: 'ash', sku: id, title: id, url: `https://ash.example/${id}`, price: history.at(-1)!.price, currency: 'EUR',
      inStock: o.inStock ?? true, lastSeen: new Date(NOW - HOUR).toISOString(), history }],
  }
}
/** A part at Ash Parts for `price` (down from `price` + €10 an hour ago), and at Birch PC for `next`, held for 48 hours. */
const onSale = (id: string, price = 9000, next = 10000, history: [number, number][] = []): Product => {
  const p = product(id, [...history, [48, price + 1000], [1, price]])
  const birch = product(id, [[48, next]]).offers[0]!
  return { ...p, offers: [...p.offers, { ...birch, shop: 'birch', url: `https://birch.example/${id}` }] }
}
const part = (id: number, partId: string, target: number | null = null): Item => ({ id, kind: 'part', category: 'ram', partId, query: null, label: partId, target })
const watch = (id: number, query: string, target: number): Item => ({ id, kind: 'watch', category: 'ram', partId: null, query, label: 'Cheap RAM', target })
const account = (items: Item[], webhook: string | null = HOOK): AdminAccount => ({ id: 7, username: 'alice', webhook, lists: [{ id: 1, name: 'L', items }] })

function poster() {
  const posts: string[] = []
  const fetchFn = (async (_url: string, init: RequestInit) => {
    // One entry per alert: each embed, or a plain message.
    const body = JSON.parse(String(init.body)) as { content?: string; embeds?: { description: string }[] }
    posts.push(...(body.embeds?.map((e) => e.description) ?? [body.content!]))
    return new Response('{}', { status: 200 })
  }) as unknown as typeof fetch
  return { posts, fetchFn }
}

test('a tracked part 5% or more under the next cheapest shop is posted once per price', async () => {
  const store = openStore(':memory:')
  const { posts, fetchFn } = poster()
  const send = (p: Product, at = NOW) => sendListAlerts([p], [account([part(1, 'a')])], prices, SITE, { store, now: at, fetch: fetchFn })
  await send(onSale('a'))
  assert.equal(posts.length, 1)
  assert.match(posts[0]!, /Kit a\*\* is €90\.00 at Ash Parts, 10% under the next cheapest shop \(€100\.00 at Birch PC\)/)
  // The same price is not posted again, however long it lasts.
  await send(onSale('a'), NOW + 6 * HOUR)
  await send(onSale('a'), NOW + 20 * HOUR)
  assert.equal(posts.length, 1)
  await send(onSale('a', 8000), NOW + 21 * HOUR)
  assert.equal(posts.length, 2)
})

test('under 5%, a shop as cheap, a single shop, out of stock, or old prices are not posted', () => {
  const store = openStore(':memory:')
  const gone = onSale('gone')
  const alerts = listAlerts([
    onSale('small', 9600), onSale('tie', 10000), product('alone', [[48, 9000]]),
    { ...gone, offers: gone.offers.map((o) => (o.shop === 'ash' ? { ...o, inStock: false } : o)) },
  ], account(['small', 'tie', 'alone', 'gone'].map((id, i) => part(i + 1, id))), prices, SITE, NOW, store)
  assert.deepEqual(alerts, [])
  assert.deepEqual(listAlerts([onSale('old')], account([part(1, 'old')]), prices, SITE, NOW + 48 * HOUR, store), [])
})

test('a deal at the lowest price any shop has had in 30 days is marked with fire', () => {
  const store = openStore(':memory:')
  const [hot] = listAlerts([onSale('a')], account([part(1, 'a')]), prices, SITE, NOW, store)
  assert.match(hot!.text, /^🔥 .*the lowest at any shop in 30 days. The cheapest at any shop fell from €100/)
  // Birch PC was €80 for a day ten days ago: before the week a new low is judged against (T-254), inside the 30 days of 🔥.
  const b = onSale('b')
  const birch = { ...b.offers[1]!, history: [{ at: new Date(NOW - 240 * HOUR).toISOString(), price: 8000, inStock: true },
    { at: new Date(NOW - 216 * HOUR).toISOString(), price: 10000, inStock: true }, ...b.offers[1]!.history] }
  const [plain] = listAlerts([{ ...b, offers: [b.offers[0]!, birch] }], account([part(1, 'b')]), prices, SITE, NOW, store)
  assert.doesNotMatch(plain!.text, /🔥|lowest/)
})

test('under 10%, out of stock, or old prices are not posted', () => {
  const store = openStore(':memory:')
  const alerts = listAlerts([
    product('small', [[48, 10000], [10, 9100]]),
    product('gone', [[48, 10000], [10, 8000]], { inStock: false }),
  ], account([part(1, 'small'), part(2, 'gone')]), prices, SITE, NOW, store)
  assert.deepEqual(alerts, [])
  assert.deepEqual(listAlerts([product('old', [[100, 10000], [60, 8000]])], account([part(1, 'old')]), prices, SITE, NOW + 48 * HOUR, store), [])
})

test('going under a target is posted once; back over and under again is posted again', async () => {
  const store = openStore(':memory:')
  const { posts, fetchFn } = poster()
  const send = (price: number, at: number) =>
    sendListAlerts([product('a', [[400, price]])], [account([part(1, 'a', 9000)])], prices, SITE, { store, now: at, fetch: fetchFn })
  await send(8900, NOW)
  await send(8900, NOW + 6 * HOUR)
  assert.equal(posts.length, 1)
  assert.match(posts[0]!, /under your target of €90\.00/)
  await send(9100, NOW + 12 * HOUR)
  await send(8800, NOW + 18 * HOUR)
  assert.equal(posts.length, 2)
})

test('a watch posts the matches under its target, and not their drops', () => {
  const store = openStore(':memory:')
  const products = [product('cheap1', [[48, 10000], [10, 7000]]), product('cheap2', [[400, 20000]]), product('other', [[400, 5000]])]
  const alerts = listAlerts(products, account([watch(1, 'q=cheap', 15000)]), prices, SITE, NOW, store)
  assert.deepEqual(alerts.map((a) => a.text.split('**')[1]), ['Kit cheap1'])
  assert.match(alerts[0]!.text, /matches your watch "Cheap RAM" and is €70\.00/)
  assert.deepEqual(listAlerts(products, account([watch(1, 'q=cheap', 6000)]), prices, SITE, NOW, store), [])
})

test('without a webhook nothing is posted, and setting one later does not post the backlog', async () => {
  const store = openStore(':memory:')
  const { posts, fetchFn } = poster()
  const p = onSale('a')
  assert.equal(await sendListAlerts([p], [account([part(1, 'a')], null)], prices, SITE, { store, now: NOW, fetch: fetchFn }), 0)
  await sendListAlerts([p], [account([part(1, 'a')])], prices, SITE, { store, now: NOW + HOUR, fetch: fetchFn })
  assert.equal(posts.length, 0)
})

test('a part tracked in two lists is posted once per run', async () => {
  const store = openStore(':memory:')
  const { posts, fetchFn } = poster()
  const two: AdminAccount = { ...account([]), lists: [{ id: 1, name: 'A', items: [part(1, 'a')] }, { id: 2, name: 'B', items: [part(2, 'a')] }] }
  await sendListAlerts([onSale('a')], [two], prices, SITE, { store, now: NOW, fetch: fetchFn })
  assert.equal(posts.length, 1)
})

test('a broken webhook is logged and the next person is still told', async () => {
  const store = openStore(':memory:')
  const seen: string[] = []
  const fetchFn = (async (url: string) => {
    seen.push(url)
    return new Response('{}', { status: url.includes('bad') ? 404 : 200 })
  }) as unknown as typeof fetch
  const p = onSale('a')
  const log: string[] = []
  const told = await sendListAlerts([p], [{ ...account([part(1, 'a')], 'https://discord.com/api/webhooks/1/bad'), id: 1 }, { ...account([part(1, 'a')]), id: 2 }],
    prices, SITE, { store, now: NOW, fetch: fetchFn, log: (l) => log.push(l) })
  assert.equal(told, 1)
  assert.match(log[0]!, /account 1 not sent: Discord answered 404/)
})

// Builds (T-142).
const builder = (builds: AdminAccount['builds'], items: Item[] = []): AdminAccount => ({ ...account(items), builds })
/** The product as last seen an hour before the run at t, so it is current then. */
const seenAt = (p: Product, t: number): Product => ({ ...p, offers: p.offers.map((o) => ({ ...o, lastSeen: new Date(t - HOUR).toISOString() })) })
const inBuild = (id: number, partId: string, o: { quantity?: number; shop?: string | null } = {}) =>
  ({ id, category: 'ram', partId, label: partId, quantity: o.quantity ?? 1, shop: o.shop ?? null })

test('a build is posted when its total falls more than 5% since the last post, naming the parts that got cheaper', async () => {
  const store = openStore(':memory:')
  const { posts, fetchFn } = poster()
  const build = { id: 3, name: 'Gaming PC', target: null, shared: null, image: null, votes: 0, featured: null, description: null, items: [inBuild(1, 'a', { quantity: 2 }), inBuild(2, 'b')] }
  const send = (a: number, b: number, at: number) =>
    sendListAlerts([seenAt(product('a', [[200, a]]), at), seenAt(product('b', [[200, b]]), at)], [builder([build])], prices, SITE, { store, now: at, fetch: fetchFn })
  // First seen: the total is kept, nothing is posted.
  await send(10000, 20000, NOW)
  assert.deepEqual(posts, [])
  // Down 4.9%: not yet.
  await send(9000, 20000, NOW + HOUR)
  assert.deepEqual(posts, [])
  await send(8000, 20000, NOW + 2 * HOUR)
  assert.equal(posts.length, 1)
  assert.match(posts[0]!, /^\*\*Gaming PC\*\* is down 10%: €400\.00 → €360\.00/)
  assert.match(posts[0]!, /Kit a: €100\.00 → €80\.00 at Ash Parts/)
  assert.doesNotMatch(posts[0]!, /Kit b/)
  assert.match(posts[0]!, /\[open the build\]\(<https:\/\/me\.github\.io\/x\/#\/b\/3>\)/)
  // The same total again is not posted again; only a further fall from it is.
  await send(8000, 20000, NOW + 80 * HOUR)
  assert.equal(posts.length, 1)
  await send(8000, 18000, NOW + 81 * HOUR)
  assert.equal(posts.length, 2)
})

test('a build is posted when it crosses below its target, once; changing its parts is not a fall', async () => {
  const store = openStore(':memory:')
  const { posts, fetchFn } = poster()
  let build: Build = { id: 4, name: 'NAS', target: 30000, shared: null, image: null, votes: 0, featured: null, description: null, items: [inBuild(1, 'a')] }
  const send = (a: number, at: number, extra: Product[] = []) =>
    sendListAlerts([product('a', [[200, a]]), ...extra].map((p) => seenAt(p, at)), [builder([build])], prices, SITE, { store, now: at, fetch: fetchFn })
  await send(31000, NOW)
  await send(30000, NOW + HOUR)
  assert.equal(posts.length, 1)
  assert.match(posts[0]!, /NAS\*\* is €300\.00, under your target of €300\.00/)
  await send(30000, NOW + 100 * HOUR)
  assert.equal(posts.length, 1)
  // Back over, and under again: posted again.
  await send(32000, NOW + 101 * HOUR)
  await send(29000, NOW + 102 * HOUR)
  // Under the target again, and 6.5% under the total first seen: both are posted.
  assert.equal(posts.length, 3)
  assert.match(posts.at(-1)!, /under your target/)
  assert.ok(posts.at(-2)!.startsWith('**NAS** is down 6.5%: €310.00 → €290.00'))
  // A part taken out is not a fall in the total.
  build = { ...build, target: null, shared: null, image: null, votes: 0, featured: null, description: null, items: [inBuild(1, 'a'), inBuild(2, 'b')] }
  await send(29000, NOW + 103 * HOUR, [product('b', [[200, 50000]])])
  build = { ...build, items: [inBuild(1, 'a')] }
  await send(29000, NOW + 104 * HOUR)
  assert.equal(posts.length, 3)
})

test('build parts are tracked parts: a deal is posted once, though the part is in a list and a build', () => {
  const store = openStore(':memory:')
  const fall = onSale('a')
  const alerts = listAlerts([fall], builder([{ id: 5, name: 'B', target: null, shared: null, image: null, votes: 0, featured: null, description: null, items: [inBuild(1, 'a')] }], [part(1, 'a')]), prices, SITE, NOW, store)
  assert.equal(alerts.filter((a) => a.text.includes('10% under the next cheapest shop')).length, 1)
  // A build with a part that has no price has no total: nothing about it.
  const none = listAlerts([product('gone', [[48, 10000]], { inStock: false })], builder([{ id: 6, name: 'C', target: 1, shared: null, image: null, votes: 0, featured: null, description: null, items: [inBuild(1, 'gone')] }]), prices, SITE, NOW, store)
  assert.deepEqual(none, [])
})

test("each person's own % for part deals and build falls, and part or build alerts turned off (T-198)", () => {
  const store = openStore(':memory:')
  // Every target is above the price, so each posts.
  const b = { id: 5, name: 'B', target: 1_000_000, shared: null, image: null, votes: 0, featured: null, description: null, items: [inBuild(1, 'a')] }
  const withPrefs = (alerts: AdminAccount['alerts']) => ({ ...builder([b], [part(1, 'a', 1_000_000), watch(2, 'q=Kit', 1_000_000)]), alerts })
  const texts = (alerts: AdminAccount['alerts']) => listAlerts([onSale('a', 9500)], withPrefs(alerts), prices, SITE, NOW, store).filter((x) => x.text).map((x) => x.text)
  // 5% under the next shop: posted at the default 5%, not when the person asks for 6%.
  assert.equal(texts(undefined).filter((t) => t.includes('under the next cheapest shop')).length, 1)
  assert.equal(texts({ parts: { on: true, pct: 6 }, builds: { on: true, pct: 5 } }).filter((t) => t.includes('under the next cheapest shop')).length, 0)
  // Parts off: no deals or targets for tracked parts or watches; the build's own alerts and its parts' deals stay.
  const noParts = texts({ parts: { on: false, pct: 5 }, builds: { on: true, pct: 5 } })
  const listTargets = (ts: string[]) => ts.filter((t) => t.startsWith('**Kit a**') && t.includes('under your target')).length
  // The tracked part and the watch, at each of the two shops.
  assert.equal(listTargets(texts(undefined)), 4)
  assert.equal(listTargets(noParts), 0)
  assert.ok(noParts.some((t) => t.startsWith('**B**')))
  assert.ok(noParts.some((t) => t.includes('under the next cheapest shop')))
  // Builds off: nothing about the build, and its parts count as tracked only through the lists.
  const noBuilds = listAlerts([onSale('a', 9500)], { ...builder([b]), alerts: { parts: { on: true, pct: 5 }, builds: { on: false, pct: 5 } } }, prices, SITE, NOW, store)
  assert.deepEqual(noBuilds, [])
})

test("a build's fall uses the person's own %", async () => {
  const store = openStore(':memory:')
  const { posts, fetchFn } = poster()
  const b = { id: 9, name: 'B', target: null, shared: null, image: null, votes: 0, featured: null, description: null, items: [inBuild(1, 'a')] }
  const send = (price: number, at: number, pct: number) => sendListAlerts([seenAt(product('a', [[200, price]]), at)],
    [{ ...builder([b]), alerts: { parts: { on: true, pct: 5 }, builds: { on: true, pct } } }], prices, SITE, { store, now: at, fetch: fetchFn })
  await send(10000, NOW, 10)
  await send(9200, NOW + HOUR, 10)
  assert.equal(posts.length, 0)
  await send(9200, NOW + 2 * HOUR, 5)
  assert.equal(posts.length, 1)
  assert.match(posts[0]!, /\*\*B\*\* is down 8%/)
})
