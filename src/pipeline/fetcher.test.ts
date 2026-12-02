import test from 'node:test'
import assert from 'node:assert/strict'
import { createFetcher, Refused } from './fetcher.ts'

type Route = readonly [number, string, Record<string, string>?]
const OK_ROBOTS: Route = [200, 'User-agent: *\nAllow: /']

function setup(routes: Record<string, Route>) {
  const seen: string[] = []
  const sleeps: number[] = []
  let clock = 0
  const get = createFetcher({
    fetch: (async (url: string | URL | Request) => {
      seen.push(String(url))
      const r = routes[String(url)]
      if (!r) throw new Error('timeout')
      return new Response(r[1], { status: r[0], headers: r[2] })
    }) as typeof fetch,
    sleep: async (ms) => { sleeps.push(ms); clock += ms },
    now: () => clock,
  })
  return { get, seen, sleeps }
}

test('extra headers go with the page request, never replacing the user agent', async () => {
  const sent: Record<string, string>[] = []
  const get = createFetcher({
    fetch: (async (url: string, init: RequestInit) => {
      sent.push(init.headers as Record<string, string>)
      return new Response(url.endsWith('robots.txt') ? '' : 'hi', { status: url.endsWith('robots.txt') ? 404 : 200 })
    }) as unknown as typeof fetch,
    sleep: async () => {}, now: () => 0,
  })
  await get('https://x.test/a', 'x.test', { cookie: 'i18n-prefs=EUR', 'user-agent': 'Mozilla' })
  assert.equal(sent[1]?.cookie, 'i18n-prefs=EUR')
  assert.match(sent[1]?.['user-agent'] ?? '', /^PCPartPriceTracker/)
  assert.equal(sent[0]?.cookie, undefined)
})

test('returns the page', async () => {
  const { get } = setup({ 'https://x.test/robots.txt': OK_ROBOTS, 'https://x.test/a': [200, 'hi'] })
  assert.equal(await get('https://x.test/a', 'x.test'), 'hi')
})

const blocking: Route[] = [[500, ''], [403, ''], [200, 'User-agent: *\nDisallow: /a']]
for (const robots of blocking) {
  test(`robots ${robots[0]} ${robots[1].slice(14)} blocks before the page is requested`, async () => {
    const { get, seen } = setup({ 'https://x.test/robots.txt': robots, 'https://x.test/a': [200, 'hi'] })
    await assert.rejects(get('https://x.test/a', 'x.test'), Refused)
    assert.deepEqual(seen, ['https://x.test/robots.txt'])
  })
}

test('missing robots.txt allows', async () => {
  const { get } = setup({ 'https://x.test/robots.txt': [404, ''], 'https://x.test/a': [200, 'hi'] })
  assert.equal(await get('https://x.test/a', 'x.test'), 'hi')
})

test('follows a redirected robots.txt', async () => {
  const { get } = setup({
    'https://x.test/robots.txt': [301, '', { location: 'https://www.x.test/robots.txt' }],
    'https://www.x.test/robots.txt': [200, 'User-agent: *\nDisallow: /a'],
    'https://x.test/a': [200, 'hi'],
  })
  await assert.rejects(get('https://x.test/a', 'x.test'), Refused)
})

test('a redirect target is checked against robots too', async () => {
  const { get } = setup({
    'https://x.test/robots.txt': [200, 'User-agent: *\nDisallow: /private'],
    'https://x.test/a': [302, '', { location: '/private' }],
    'https://x.test/private': [200, 'secret'],
  })
  await assert.rejects(get('https://x.test/a', 'x.test'), Refused)
})

test('redirect to another host is rejected without a request', async () => {
  const { get, seen } = setup({
    'https://x.test/robots.txt': OK_ROBOTS,
    'https://x.test/a': [302, '', { location: 'https://evil.test/' }],
  })
  await assert.rejects(get('https://x.test/a', 'x.test'), /host/)
  assert.ok(!seen.some((u) => u.includes('evil')))
})

test('http, wrong host, ports and credentials are rejected', async () => {
  const { get, seen } = setup({})
  for (const u of ['http://x.test/a', 'https://y.test/a', 'https://u:p@x.test/a', 'https://x.test:8443/a']) {
    await assert.rejects(get(u, 'x.test'))
  }
  assert.deepEqual(seen, [])
})

test('waits 2s between requests to a host', async () => {
  const { get, sleeps } = setup({
    'https://x.test/robots.txt': OK_ROBOTS, 'https://x.test/a': [200, '1'], 'https://x.test/b': [200, '2'],
  })
  await get('https://x.test/a', 'x.test')
  await get('https://x.test/b', 'x.test')
  assert.deepEqual(sleeps, [2000, 2000])
})

test('concurrent callers are serialised per host', async () => {
  const { get, sleeps } = setup({
    'https://x.test/robots.txt': OK_ROBOTS, 'https://x.test/a': [200, '1'], 'https://x.test/b': [200, '2'],
  })
  await Promise.all([get('https://x.test/a', 'x.test'), get('https://x.test/b', 'x.test')])
  assert.deepEqual(sleeps, [2000, 2000])
})

test('honours a longer Crawl-delay', async () => {
  const { get, sleeps } = setup({
    'https://x.test/robots.txt': [200, 'User-agent: *\nCrawl-delay: 6'], 'https://x.test/a': [200, '1'],
  })
  await get('https://x.test/a', 'x.test')
  assert.deepEqual(sleeps, [6000])
})

test('retries once after Retry-After on 503, waiting that long', async () => {
  const { get, sleeps } = setup({
    'https://x.test/robots.txt': OK_ROBOTS, 'https://x.test/a': [503, '', { 'retry-after': '30' }],
  })
  await assert.rejects(get('https://x.test/a', 'x.test'), /503/)
  assert.deepEqual(sleeps, [2000, 30000])
})

for (const status of [401, 403, 429]) {
  test(`${status} is a refusal and later calls make no request`, async () => {
    const { get, seen } = setup({ 'https://x.test/robots.txt': OK_ROBOTS, 'https://x.test/a': [status, ''] })
    await assert.rejects(get('https://x.test/a', 'x.test'), Refused)
    const n = seen.length
    await assert.rejects(get('https://x.test/b', 'x.test'), Refused)
    assert.equal(seen.length, n)
  })
}

test('a challenge page with status 200 is a refusal', async () => {
  const { get } = setup({
    'https://x.test/robots.txt': OK_ROBOTS, 'https://x.test/a': [200, '<title>Just a moment...</title>'],
  })
  await assert.rejects(get('https://x.test/a', 'x.test'), Refused)
})

test('a body over 20 MB is rejected', async () => {
  const { get } = setup({
    'https://x.test/robots.txt': OK_ROBOTS, 'https://x.test/a': [200, 'x'.repeat(20 * 1024 * 1024 + 1)],
  })
  await assert.rejects(get('https://x.test/a', 'x.test'), /large/)
})
