import test from 'node:test'
import assert from 'node:assert/strict'
import { classify, countPrices, probe } from './probe.mjs'

test('counts each price format', () => {
  assert.equal(countPrices('<li data-price="349.98"></li><li data-price="10.00"></li>'), 2)
  assert.equal(countPrices('"offers":{"@type":"Offer","price": "249.95"}'), 1)
  assert.equal(countPrices('\\"price\\":358,'), 1)
  assert.equal(countPrices('<b>1.299,00 €</b> <b>&pound;99.95</b>'), 2)
  assert.equal(countPrices('"price":1 <b>£9.99</b> <b>£8.99</b>'), 2)
  assert.equal(countPrices('<p>no prices</p>'), 0)
})

test('classifies refusals, challenges and layout changes', () => {
  assert.equal(classify(403, '"price":358'), 'refused')
  assert.equal(classify(503, ''), 'error')
  assert.equal(classify(200, '<title>Verifying your connection...</title>'), 'refused')
  assert.equal(classify(200, '<title>Just a moment...</title>'), 'refused')
  assert.equal(classify(200, '<p>none</p>'), 'no-prices')
  assert.equal(classify(200, '"price":1,'.repeat(5)), 'ok')
})

const shop = { name: 'X', url: 'https://x.test/cpu' }
const fake = (routes, seen = []) => async (url) => {
  seen.push(String(url))
  const r = routes[url]
  if (!r) throw new Error('timeout')
  return new Response(r[1], { status: r[0], headers: r[2] ?? {} })
}

test('robots failure or disallow blocks the listing request', async () => {
  for (const robots of [[500, ''], [403, ''], [200, 'User-agent: *\nDisallow: /cpu']]) {
    const seen = []
    const r = await probe(shop, fake({ 'https://x.test/robots.txt': robots }, seen))
    assert.equal(r.result, 'robots-blocked')
    assert.deepEqual(seen, ['https://x.test/robots.txt'])
  }
})

test('redirects re-check robots on the destination', async () => {
  const r = await probe(shop, fake({
    'https://x.test/robots.txt': [404, ''],
    'https://x.test/cpu': [301, '', { location: 'https://y.test/cpu' }],
    'https://y.test/robots.txt': [200, 'User-agent: *\nDisallow: /'],
  }))
  assert.equal(r.result, 'robots-blocked')
})

test('a timeout is reported, not thrown', async () => {
  const r = await probe(shop, fake({}))
  assert.equal(r.result, 'error')
})

test('follows a redirected robots.txt', async () => {
  const r = await probe(shop, fake({
    'https://x.test/robots.txt': [301, '', { location: 'https://www.x.test/robots.txt' }],
    'https://www.x.test/robots.txt': [200, 'User-agent: *\nDisallow: /cpu'],
  }))
  assert.equal(r.result, 'robots-blocked')
  assert.equal(r.robots, 200)
  const ok = await probe(shop, fake({
    'https://x.test/robots.txt': [301, '', { location: 'https://www.x.test/robots.txt' }],
    'https://www.x.test/robots.txt': [200, 'User-agent: *\nAllow: /'],
    'https://x.test/cpu': [200, '"price":1,'.repeat(5)],
  }))
  assert.equal(ok.result, 'ok')
})
