import test from 'node:test'
import assert from 'node:assert/strict'
import type { Product } from '../derive/products.ts'
import type { AdminAccount, Item } from '../worker/api.ts'
import { listAlerts, sendListAlerts } from './list-alerts.ts'
import { openStore } from './store.ts'

const HOUR = 3_600_000
const NOW = Date.parse('2026-12-04T12:00:00Z')
const SITE = 'https://me.github.io/x/'
const prices = { shops: [{ id: 'ash', name: 'Ash Parts', country: 'IE' as const, host: 'ash.example', currency: 'EUR' as const }], rates: {} }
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

test('a tracked part falling more than 5% in a day is posted once, and again only when it falls further', async () => {
  const store = openStore(':memory:')
  const { posts, fetchFn } = poster()
  const send = (p: Product, at = NOW) => sendListAlerts([p], [account([part(1, 'a')])], prices, SITE, { store, now: at, fetch: fetchFn })
  await send(product('a', [[48, 10000], [10, 9000]]))
  assert.equal(posts.length, 1)
  assert.match(posts[0]!, /Kit a\*\* is down 10% at Ash Parts/)
  await send(product('a', [[48, 10000], [10, 9000]]), NOW + 6 * HOUR)
  assert.equal(posts.length, 1)
  await send(product('a', [[48, 10000], [10, 9000], [2, 8000]]), NOW + 6 * HOUR)
  assert.equal(posts.length, 2)
})

test('5% or less, out of stock, or old prices are not posted', () => {
  const store = openStore(':memory:')
  const alerts = listAlerts([
    product('small', [[48, 10000], [10, 9500]]),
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
  const p = product('a', [[48, 10000], [10, 9000]])
  assert.equal(await sendListAlerts([p], [account([part(1, 'a')], null)], prices, SITE, { store, now: NOW, fetch: fetchFn }), 0)
  await sendListAlerts([p], [account([part(1, 'a')])], prices, SITE, { store, now: NOW + HOUR, fetch: fetchFn })
  assert.equal(posts.length, 0)
})

test('a part tracked in two lists is posted once per run', async () => {
  const store = openStore(':memory:')
  const { posts, fetchFn } = poster()
  const two: AdminAccount = { ...account([]), lists: [{ id: 1, name: 'A', items: [part(1, 'a')] }, { id: 2, name: 'B', items: [part(2, 'a')] }] }
  await sendListAlerts([product('a', [[48, 10000], [10, 9000]])], [two], prices, SITE, { store, now: NOW, fetch: fetchFn })
  assert.equal(posts.length, 1)
})

test('a broken webhook is logged and the next person is still told', async () => {
  const store = openStore(':memory:')
  const seen: string[] = []
  const fetchFn = (async (url: string) => {
    seen.push(url)
    return new Response('{}', { status: url.includes('bad') ? 404 : 200 })
  }) as unknown as typeof fetch
  const p = product('a', [[48, 10000], [10, 9000]])
  const log: string[] = []
  const told = await sendListAlerts([p], [{ ...account([part(1, 'a')], 'https://discord.com/api/webhooks/1/bad'), id: 1 }, { ...account([part(1, 'a')]), id: 2 }],
    prices, SITE, { store, now: NOW, fetch: fetchFn, log: (l) => log.push(l) })
  assert.equal(told, 1)
  assert.match(log[0]!, /account 1 not sent: Discord answered 404/)
})
