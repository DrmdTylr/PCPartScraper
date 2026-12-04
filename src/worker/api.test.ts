import test from 'node:test'
import assert from 'node:assert/strict'
import { handle, type Env } from './api.ts'
import { sqliteD1 } from './sqlite-d1.ts'

const SITE = 'https://owner.github.io/PCPartScraper/'
const ADMIN = 'admin-secret-admin-secret-admin-secret-123'
const KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

function setup() {
  const env: Env = { DB: sqliteD1(), SITE_URL: SITE, DATA_KEY: KEY, ADMIN_TOKEN: ADMIN }
  let now = Date.parse('2026-12-04T12:00:00Z')
  const mail: { to: string; link: string }[] = []
  const deps = { now: () => now, send: async (to: string, link: string) => void mail.push({ to, link }) }
  const call = async (method: string, path: string, opts: { body?: unknown; token?: string; origin?: string | null } = {}) => {
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (opts.token) headers.authorization = `Bearer ${opts.token}`
    if (opts.origin !== null) headers.origin = opts.origin ?? 'https://owner.github.io'
    const res = await handle(new Request(`https://api.example${path}`, { method, headers, ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}) }), env, deps)
    return { status: res.status, json: await res.json() as Record<string, any>, headers: res.headers }
  }
  const admin = (path: string, body?: unknown, method = 'POST') => call(method, `/admin/${path}`, { token: ADMIN, origin: null, body })
  /** Invites the email and logs in with the mailed link. */
  const login = async (email: string) => {
    await admin('invite', { email })
    await call('POST', '/login', { body: { email } })
    const token = mail.at(-1)!.link.split('#/login/')[1]
    const r = await call('POST', '/session', { body: { token } })
    assert.equal(r.status, 200, JSON.stringify(r.json))
    return r.json.session as string
  }
  return { env, call, admin, login, mail, tick: (ms: number) => { now += ms } }
}

test('login is invite only and answers the same for any address', async () => {
  const t = setup()
  await t.admin('invite', { email: 'Owner@Example.com' })
  const a = await t.call('POST', '/login', { body: { email: 'stranger@example.com' } })
  const b = await t.call('POST', '/login', { body: { email: ' owner@example.com ' } })
  assert.deepEqual(a.json, b.json)
  assert.equal(t.mail.length, 1)
  assert.equal(t.mail[0]!.to, 'owner@example.com')
  assert.match(t.mail[0]!.link, /^https:\/\/owner\.github\.io\/PCPartScraper\/#\/login\/[\w-]{43}$/)
})

test('a login link works once, within 15 minutes, and gives the data key', async () => {
  const t = setup()
  await t.admin('invite', { email: 'a@example.com' })
  await t.call('POST', '/login', { body: { email: 'a@example.com' } })
  const token = t.mail[0]!.link.split('#/login/')[1]
  const ok = await t.call('POST', '/session', { body: { token } })
  assert.equal(ok.status, 200)
  assert.equal(ok.json.dataKey, KEY)
  assert.equal((await t.call('POST', '/session', { body: { token } })).status, 400)

  await t.call('POST', '/login', { body: { email: 'a@example.com' } })
  t.tick(16 * 60_000)
  assert.equal((await t.call('POST', '/session', { body: { token: t.mail[1]!.link.split('#/login/')[1] } })).status, 400)
})

test('at most five links an hour per account', async () => {
  const t = setup()
  await t.admin('invite', { email: 'a@example.com' })
  for (let i = 0; i < 7; i++) await t.call('POST', '/login', { body: { email: 'a@example.com' } })
  assert.equal(t.mail.length, 5)
})

test('each person reads and writes only their own lists', async () => {
  const t = setup()
  const a = await t.login('a@example.com')
  const b = await t.login('b@example.com')
  const list = (await t.call('POST', '/lists', { token: a, body: { name: 'Next PC' } })).json.id
  const item = (await t.call('POST', `/lists/${list}/items`, { token: a, body: { kind: 'part', category: 'gpu', partId: 'rtx-5070-abc', label: 'RTX 5070', target: 55000 } })).json.id
  assert.equal((await t.call('GET', '/lists', { token: a })).json.lists[0].items[0].target, 55000)

  assert.deepEqual((await t.call('GET', '/lists', { token: b })).json.lists, [])
  assert.equal((await t.call('PATCH', `/lists/${list}`, { token: b, body: { name: 'mine' } })).status, 404)
  assert.equal((await t.call('DELETE', `/lists/${list}`, { token: b })).status, 404)
  assert.equal((await t.call('POST', `/lists/${list}/items`, { token: b, body: { kind: 'part', category: 'gpu', partId: 'xxxx', label: 'x' } })).status, 404)
  assert.equal((await t.call('PATCH', `/items/${item}`, { token: b, body: { target: 1 } })).status, 404)
  assert.equal((await t.call('DELETE', `/items/${item}`, { token: b })).status, 404)
  assert.equal((await t.call('GET', '/lists', { token: a })).json.lists[0].items.length, 1)
})

test('lists: watches, targets, rename and delete', async () => {
  const t = setup()
  const a = await t.login('a@example.com')
  const list = (await t.call('POST', '/lists', { token: a, body: { name: 'Watches' } })).json.id
  await t.call('POST', `/lists/${list}/items`, { token: a, body: { kind: 'watch', category: 'ram', query: '?capacity=32', label: 'Any 32GB', target: 9000 } })
  const [item] = (await t.call('GET', '/lists', { token: a })).json.lists[0].items
  assert.equal(item.query, 'capacity=32')
  await t.call('PATCH', `/items/${item.id}`, { token: a, body: { target: null } })
  await t.call('PATCH', `/lists/${list}`, { token: a, body: { name: 'RAM' } })
  const after = (await t.call('GET', '/lists', { token: a })).json.lists[0]
  assert.equal(after.name, 'RAM')
  assert.equal(after.items[0].target, null)
  assert.equal((await t.call('POST', `/lists/${list}/items`, { token: a, body: { kind: 'part', category: 'cpu', partId: 'abcd', label: 'x', target: 1.5 } })).status, 400)
  await t.call('DELETE', `/lists/${list}`, { token: a })
  assert.deepEqual((await t.call('GET', '/lists', { token: a })).json.lists, [])
})

test('tracking a part twice in one list keeps one item with the new target', async () => {
  const t = setup()
  const a = await t.login('a@example.com')
  const list = (await t.call('POST', '/lists', { token: a, body: { name: 'L' } })).json.id
  const add = (target: number) => t.call('POST', `/lists/${list}/items`, { token: a, body: { kind: 'part', category: 'cpu', partId: 'abcd', label: 'x', target } })
  await add(100)
  await add(200)
  const items = (await t.call('GET', '/lists', { token: a })).json.lists[0].items
  assert.deepEqual(items.map((i: { target: number }) => i.target), [200])
})

test('removing an account stops it at its next request and keeps it out', async () => {
  const t = setup()
  const a = await t.login('a@example.com')
  assert.equal((await t.call('GET', '/me', { token: a })).status, 200)
  await t.admin('remove', { email: 'a@example.com' })
  assert.equal((await t.call('GET', '/me', { token: a })).status, 401)
  await t.call('POST', '/login', { body: { email: 'a@example.com' } })
  assert.equal(t.mail.length, 1)
})

test('log out ends only that session', async () => {
  const t = setup()
  const one = await t.login('a@example.com')
  await t.call('POST', '/login', { body: { email: 'a@example.com' } })
  const two = (await t.call('POST', '/session', { body: { token: t.mail.at(-1)!.link.split('#/login/')[1] } })).json.session
  await t.call('POST', '/logout', { token: one })
  assert.equal((await t.call('GET', '/me', { token: one })).status, 401)
  assert.equal((await t.call('GET', '/me', { token: two })).status, 200)
})

test('only the site may call it from a browser, and the admin needs its token', async () => {
  const t = setup()
  const other = await t.call('POST', '/login', { body: { email: 'a@example.com' }, origin: 'https://evil.example' })
  assert.equal(other.status, 403)
  assert.equal(other.headers.get('access-control-allow-origin'), null)
  const ok = await t.call('POST', '/login', { body: { email: 'a@example.com' } })
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://owner.github.io')
  assert.equal((await t.call('GET', '/admin/accounts', { token: 'wrong', origin: null })).status, 401)
  assert.equal((await t.call('GET', '/admin/accounts', { origin: null })).status, 401)
})

test('a webhook must be a Discord webhook; the admin list carries it for the scheduled run', async () => {
  const t = setup()
  const a = await t.login('a@example.com')
  assert.equal((await t.call('PATCH', '/me', { token: a, body: { webhook: 'https://evil.example/x' } })).status, 400)
  const hook = 'https://discord.com/api/webhooks/123456789012/abcdefghijklmnopqrstuvwxyz_-0123'
  assert.equal((await t.call('PATCH', '/me', { token: a, body: { webhook: hook } })).json.webhook, true)
  assert.equal((await t.call('GET', '/me', { token: a })).json.webhook, true)
  const list = (await t.call('POST', '/lists', { token: a, body: { name: 'L' } })).json.id
  await t.call('POST', `/lists/${list}/items`, { token: a, body: { kind: 'part', category: 'cpu', partId: 'abcd', label: 'x' } })
  const accounts = (await t.admin('accounts', undefined, 'GET')).json.accounts
  assert.equal(accounts[0].webhook, hook)
  assert.equal(accounts[0].lists[0].items[0].partId, 'abcd')
})

test('the owner can make a login link without mail', async () => {
  const t = setup()
  await t.admin('invite', { email: 'a@example.com' })
  const link = (await t.admin('link', { email: 'a@example.com' })).json.link as string
  assert.equal((await t.call('POST', '/session', { body: { token: link.split('#/login/')[1] } })).status, 200)
  assert.equal((await t.admin('link', { email: 'nobody@example.com' })).status, 404)
})

test('without a mail key no link is made, and the answer says mail is not set up, whoever asks', async () => {
  const env: Env = { DB: sqliteD1(), SITE_URL: SITE, DATA_KEY: KEY, ADMIN_TOKEN: ADMIN }
  const ask = async (email: string) => (await handle(new Request('https://api.example/login', {
    method: 'POST', headers: { origin: 'https://owner.github.io' }, body: JSON.stringify({ email }),
  }), env)).json()
  await handle(new Request('https://api.example/admin/invite', { method: 'POST', headers: { authorization: `Bearer ${ADMIN}` }, body: JSON.stringify({ email: 'a@example.com' }) }), env)
  assert.deepEqual(await ask('a@example.com'), { sent: true, mail: false })
  assert.deepEqual(await ask('nobody@example.com'), { sent: true, mail: false })
  assert.equal((await env.DB.prepare('SELECT count(*) AS n FROM login_link').first<{ n: number }>())!.n, 0)
})
