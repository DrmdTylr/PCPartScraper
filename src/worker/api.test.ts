import test from 'node:test'
import assert from 'node:assert/strict'
import { handle, type Env } from './api.ts'
import { sqliteD1 } from './sqlite-d1.ts'

const SITE = 'https://owner.github.io/PCPartScraper/'
const ADMIN = 'admin-secret-admin-secret-admin-secret-123'
const KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

function setup() {
  const env: Env = { DB: sqliteD1(), SITE_URL: SITE, DATA_KEY: KEY, ADMIN_TOKEN: ADMIN, OWNER: 'owner' }
  let now = Date.parse('2026-12-04T12:00:00Z')
  const deps = { now: () => now, iterations: 1000 }
  const call = async (method: string, path: string, opts: { body?: unknown; raw?: Uint8Array<ArrayBuffer>; token?: string; origin?: string | null; ip?: string } = {}) => {
    const headers: Record<string, string> = { 'content-type': opts.raw ? 'image/jpeg' : 'application/json' }
    if (opts.token) headers.authorization = `Bearer ${opts.token}`
    if (opts.origin !== null) headers.origin = opts.origin ?? 'https://owner.github.io'
    if (opts.ip) headers['cf-connecting-ip'] = opts.ip
    const body = opts.raw ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined)
    const res = await handle(new Request(`https://api.example${path}`, { method, headers, ...(body !== undefined ? { body } : {}) }), env, deps)
    if (res.headers.get('content-type') === 'image/jpeg') return { status: res.status, json: {} as Record<string, any>, headers: res.headers, bytes: new Uint8Array(await res.arrayBuffer()) }
    return { status: res.status, json: await res.json() as Record<string, any>, headers: res.headers, bytes: null }
  }
  const admin = (path: string, body?: unknown, method = 'POST') => call(method, `/admin/${path}`, { token: ADMIN, origin: null, body })
  let ip = 0
  /** Signs up (each from its own address) and returns the session. */
  const login = async (username: string, password = 'correct horse') => {
    const r = await call('POST', '/signup', { body: { username, password }, ip: `10.0.0.${++ip}` })
    assert.equal(r.status, 200, JSON.stringify(r.json))
    return r.json.session as string
  }
  return { env, call, admin, login, tick: (ms: number) => { now += ms } }
}

test('sign up gives a session and the data key; the username is then taken, whatever its case', async () => {
  const t = setup()
  const r = await t.call('POST', '/signup', { body: { username: 'Owner', password: 'correct horse' } })
  assert.equal(r.status, 200)
  assert.equal(r.json.dataKey, KEY)
  assert.equal((await t.call('GET', '/me', { token: r.json.session })).json.username, 'Owner')
  assert.equal((await t.call('POST', '/signup', { body: { username: 'owner', password: 'another one' } })).status, 409)
})

test('usernames and passwords are checked', async () => {
  const t = setup()
  assert.equal((await t.call('POST', '/signup', { body: { username: 'ab', password: 'correct horse' } })).status, 400)
  assert.equal((await t.call('POST', '/signup', { body: { username: 'has space', password: 'correct horse' } })).status, 400)
  assert.equal((await t.call('POST', '/signup', { body: { username: 'fine', password: 'short' } })).status, 400)
})

test('log in with the right password; a wrong password or unknown name gets the same answer', async () => {
  const t = setup()
  await t.login('owner')
  const ok = await t.call('POST', '/login', { body: { username: 'OWNER', password: 'correct horse' } })
  assert.equal(ok.status, 200)
  assert.equal(ok.json.dataKey, KEY)
  const wrong = await t.call('POST', '/login', { body: { username: 'owner', password: 'wrong horse' } })
  const nobody = await t.call('POST', '/login', { body: { username: 'nobody', password: 'wrong horse' } })
  assert.equal(wrong.status, 401)
  assert.deepEqual(wrong.json, nobody.json)
})

test('ten wrong passwords lock the username for 15 minutes', async () => {
  const t = setup()
  await t.login('owner')
  for (let i = 0; i < 10; i++) await t.call('POST', '/login', { body: { username: 'owner', password: 'wrong horse' } })
  assert.equal((await t.call('POST', '/login', { body: { username: 'owner', password: 'correct horse' } })).status, 429)
  t.tick(16 * 60_000)
  assert.equal((await t.call('POST', '/login', { body: { username: 'owner', password: 'correct horse' } })).status, 200)
})

test('at most five sign-ups an hour from one address', async () => {
  const t = setup()
  for (let i = 0; i < 5; i++) assert.equal((await t.call('POST', '/signup', { body: { username: `user${i}`, password: 'correct horse' }, ip: '1.2.3.4' })).status, 200)
  assert.equal((await t.call('POST', '/signup', { body: { username: 'user5', password: 'correct horse' }, ip: '1.2.3.4' })).status, 429)
  assert.equal((await t.call('POST', '/signup', { body: { username: 'user5', password: 'correct horse' }, ip: '5.6.7.8' })).status, 200)
})

test('changing the password needs the current one and logs out other browsers', async () => {
  const t = setup()
  const one = await t.login('owner')
  const two = (await t.call('POST', '/login', { body: { username: 'owner', password: 'correct horse' } })).json.session
  assert.equal((await t.call('POST', '/me/password', { token: one, body: { current: 'nope', password: 'battery staple' } })).status, 400)
  assert.equal((await t.call('POST', '/me/password', { token: one, body: { current: 'correct horse', password: 'battery staple' } })).status, 200)
  assert.equal((await t.call('GET', '/me', { token: one })).status, 200)
  assert.equal((await t.call('GET', '/me', { token: two })).status, 401)
  assert.equal((await t.call('POST', '/login', { body: { username: 'owner', password: 'battery staple' } })).status, 200)
})

test('passwords are kept only as salted hashes', async () => {
  const t = setup()
  await t.login('anna', 'correct horse')
  await t.login('bert', 'correct horse')
  const rows = (await t.env.DB.prepare('SELECT password_hash FROM account').all<{ password_hash: string }>()).results
  assert.ok(rows.every((r) => r.password_hash.startsWith('pbkdf2-sha256$') && !r.password_hash.includes('correct')))
  assert.notEqual(rows[0]!.password_hash, rows[1]!.password_hash)
})

test('each person reads and writes only their own lists', async () => {
  const t = setup()
  const a = await t.login('alice')
  const b = await t.login('bob')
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
  const a = await t.login('alice')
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
  const a = await t.login('alice')
  const list = (await t.call('POST', '/lists', { token: a, body: { name: 'L' } })).json.id
  const add = (target: number) => t.call('POST', `/lists/${list}/items`, { token: a, body: { kind: 'part', category: 'cpu', partId: 'abcd', label: 'x', target } })
  await add(100)
  await add(200)
  const items = (await t.call('GET', '/lists', { token: a })).json.lists[0].items
  assert.deepEqual(items.map((i: { target: number }) => i.target), [200])
})

test('removing an account stops it at its next request and keeps it out; the owner can reset a password', async () => {
  const t = setup()
  const a = await t.login('alice')
  assert.equal((await t.call('GET', '/me', { token: a })).status, 200)
  await t.admin('remove', { username: 'alice' })
  assert.equal((await t.call('GET', '/me', { token: a })).status, 401)
  assert.equal((await t.call('POST', '/login', { body: { username: 'alice', password: 'correct horse' } })).status, 401)
  assert.equal((await t.call('POST', '/signup', { body: { username: 'alice', password: 'correct horse' } })).status, 409)
  await t.admin('restore', { username: 'alice' })
  await t.admin('password', { username: 'alice', password: 'new password' })
  assert.equal((await t.call('POST', '/login', { body: { username: 'alice', password: 'new password' } })).status, 200)
})

test('log out ends only that session', async () => {
  const t = setup()
  const one = await t.login('alice')
  const two = (await t.call('POST', '/login', { body: { username: 'alice', password: 'correct horse' } })).json.session
  await t.call('POST', '/logout', { token: one })
  assert.equal((await t.call('GET', '/me', { token: one })).status, 401)
  assert.equal((await t.call('GET', '/me', { token: two })).status, 200)
})

test('only the site may call it from a browser, and the admin needs its token', async () => {
  const t = setup()
  const other = await t.call('POST', '/login', { body: { username: 'alice', password: 'x' }, origin: 'https://evil.example' })
  assert.equal(other.status, 403)
  assert.equal(other.headers.get('access-control-allow-origin'), null)
  const ok = await t.call('POST', '/login', { body: { username: 'alice', password: 'x' } })
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://owner.github.io')
  assert.equal((await t.call('GET', '/admin/accounts', { token: 'wrong', origin: null })).status, 401)
  assert.equal((await t.call('GET', '/admin/accounts', { origin: null })).status, 401)
})

test('a webhook must be a Discord webhook; the admin list carries it for the scheduled run', async () => {
  const t = setup()
  const a = await t.login('alice')
  assert.equal((await t.call('PATCH', '/me', { token: a, body: { webhook: 'https://evil.example/x' } })).status, 400)
  const hook = 'https://discord.com/api/webhooks/123456789012/abcdefghijklmnopqrstuvwxyz_-0123'
  assert.equal((await t.call('PATCH', '/me', { token: a, body: { webhook: hook } })).json.webhook, true)
  assert.equal((await t.call('GET', '/me', { token: a })).json.webhook, true)
  const list = (await t.call('POST', '/lists', { token: a, body: { name: 'L' } })).json.id
  await t.call('POST', `/lists/${list}/items`, { token: a, body: { kind: 'part', category: 'cpu', partId: 'abcd', label: 'x' } })
  const accounts = (await t.admin('accounts', undefined, 'GET')).json.accounts
  assert.equal(accounts[0].webhook, hook)
  assert.equal(accounts[0].username, 'alice')
  assert.equal(accounts[0].lists[0].items[0].partId, 'abcd')
})


test('builds: each person reads and writes only their own (T-139)', async () => {
  const t = setup()
  const a = await t.login('alice')
  const b = await t.login('bob')
  const build = (await t.call('POST', '/builds', { token: a, body: { name: 'Gaming PC', target: 150000 } })).json.id
  const item = (await t.call('POST', `/builds/${build}/items`, { token: a, body: { category: 'cpu', partId: 'ryzen-7-9800x3d', label: 'AMD Ryzen 7 9800X3D' } })).json.id
  const mine = (await t.call('GET', '/builds', { token: a })).json.builds
  assert.deepEqual(mine, [{ id: build, name: 'Gaming PC', target: 150000, shared: null, image: null, votes: 0, featured: null, description: null, items: [{ id: item, category: 'cpu', partId: 'ryzen-7-9800x3d', label: 'AMD Ryzen 7 9800X3D', quantity: 1, shop: null }] }])

  assert.deepEqual((await t.call('GET', '/builds', { token: b })).json.builds, [])
  assert.equal((await t.call('PATCH', `/builds/${build}`, { token: b, body: { name: 'mine' } })).status, 404)
  assert.equal((await t.call('DELETE', `/builds/${build}`, { token: b })).status, 404)
  assert.equal((await t.call('POST', `/builds/${build}/copy`, { token: b, body: {} })).status, 404)
  assert.equal((await t.call('POST', `/builds/${build}/items`, { token: b, body: { category: 'gpu', partId: 'xxxx', label: 'x' } })).status, 404)
  assert.equal((await t.call('PATCH', `/build-items/${item}`, { token: b, body: { quantity: 2 } })).status, 404)
  assert.equal((await t.call('DELETE', `/build-items/${item}`, { token: b })).status, 404)
  assert.equal((await t.call('GET', '/builds', { token: a })).json.builds[0].items.length, 1)
  assert.equal((await t.call('GET', '/builds')).status, 401)
})

test('builds: one part per slot, several memory kits and drives, quantities and pinned shops', async () => {
  const t = setup()
  const a = await t.login('alice')
  const id = (await t.call('POST', '/builds', { token: a, body: { name: 'NAS' } })).json.id
  const add = (category: string, partId: string, extra: Record<string, unknown> = {}) =>
    t.call('POST', `/builds/${id}/items`, { token: a, body: { category, partId, label: partId, ...extra } })
  await add('case', 'case-one')
  await add('case', 'case-two')
  await add('storage', 'drive-a')
  await add('storage', 'drive-a')
  await add('storage', 'drive-b', { shop: 'scan' })
  const items = () => t.call('GET', '/builds', { token: a }).then((r) => r.json.builds[0].items as { id: number; partId: string; quantity: number; shop: string | null }[])
  assert.deepEqual((await items()).map((i) => [i.partId, i.quantity, i.shop]), [['case-two', 1, null], ['drive-a', 2, null], ['drive-b', 1, 'scan']])

  const driveB = (await items()).find((i) => i.partId === 'drive-b')!.id
  assert.equal((await t.call('PATCH', `/build-items/${driveB}`, { token: a, body: { quantity: 3, shop: null } })).status, 200)
  assert.deepEqual((await items()).find((i) => i.id === driveB), { id: driveB, category: 'storage', partId: 'drive-b', label: 'drive-b', quantity: 3, shop: null })
  assert.equal((await t.call('PATCH', `/build-items/${driveB}`, { token: a, body: { quantity: 0 } })).status, 400)
  assert.equal((await t.call('PATCH', `/build-items/${driveB}`, { token: a, body: { shop: 'Not a shop!' } })).status, 400)
  assert.equal((await add('fridge', 'cold-one')).status, 400)
  assert.equal((await t.call('DELETE', `/build-items/${driveB}`, { token: a })).status, 200)
  assert.equal((await items()).length, 2)
})

test('builds: rename, target, copy and delete', async () => {
  const t = setup()
  const a = await t.login('alice')
  const id = (await t.call('POST', '/builds', { token: a, body: { name: 'First' } })).json.id
  await t.call('POST', `/builds/${id}/items`, { token: a, body: { category: 'gpu', partId: 'card-1', label: 'Card', shop: 'elm' } })
  assert.equal((await t.call('PATCH', `/builds/${id}`, { token: a, body: { name: 'Renamed', target: 99900 } })).status, 200)
  assert.equal((await t.call('PATCH', `/builds/${id}`, { token: a, body: { target: 0.5 } })).status, 400)
  // A description (T-304): set, kept trimmed, refused when too long or not text, copied with the build.
  assert.equal((await t.call('PATCH', `/builds/${id}`, { token: a, body: { description: '  Quiet 1440p gaming.  ' } })).status, 200)
  assert.equal((await t.call('PATCH', `/builds/${id}`, { token: a, body: { description: 'x'.repeat(2001) } })).status, 400)
  assert.equal((await t.call('PATCH', `/builds/${id}`, { token: a, body: { description: 5 } })).status, 400)
  const copy = (await t.call('POST', `/builds/${id}/copy`, { token: a, body: {} })).json.id
  const builds = (await t.call('GET', '/builds', { token: a })).json.builds
  assert.deepEqual(builds.map((b: { name: string; target: number; items: { partId: string; shop: string }[] }) => [b.name, b.target, b.items.map((i) => `${i.partId}@${i.shop}`)]),
    [['Renamed', 99900, ['card-1@elm']], ['Copy of Renamed', 99900, ['card-1@elm']]])
  assert.deepEqual(builds.map((b: { description: string | null }) => b.description), ['Quiet 1440p gaming.', 'Quiet 1440p gaming.'])
  // Empty removes it, from this build only.
  await t.call('PATCH', `/builds/${copy}`, { token: a, body: { description: ' ' } })
  assert.deepEqual((await t.call('GET', '/builds', { token: a })).json.builds.map((b: { description: string | null }) => b.description), ['Quiet 1440p gaming.', null])
  assert.equal((await t.call('DELETE', `/builds/${id}`, { token: a })).status, 200)
  assert.deepEqual((await t.call('GET', '/builds', { token: a })).json.builds.map((b: { id: number }) => b.id), [copy])
  // The admin list carries builds for the scheduled run's alerts (T-142).
  const accounts = (await t.admin('accounts', undefined, 'GET')).json.accounts
  assert.equal(accounts[0].builds[0].name, 'Copy of Renamed')
})

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9])

test('All Builds: a build shows to others only once shared, with its owner, picture and votes (T-165)', async () => {
  const t = setup()
  const a = await t.login('alice')
  const b = await t.login('bob')
  const id = (await t.call('POST', '/builds', { token: a, body: { name: 'White build' } })).json.id
  await t.call('POST', `/builds/${id}/items`, { token: a, body: { category: 'cpu', partId: 'ryzen-7-9800x3d', label: 'AMD Ryzen 7 9800X3D' } })
  assert.equal((await t.call('PUT', `/builds/${id}/image`, { token: a, raw: JPEG })).status, 200)

  // Not shared yet: others see nothing, not even the picture.
  assert.deepEqual((await t.call('GET', '/shared-builds', { token: b })).json.builds, [])
  assert.equal((await t.call('GET', `/builds/${id}/image`, { token: b })).status, 404)
  assert.equal((await t.call('POST', `/builds/${id}/vote`, { token: b })).status, 404)
  assert.deepEqual((await t.call('GET', `/builds/${id}/image`, { token: a })).bytes, JPEG)

  assert.equal((await t.call('PATCH', `/builds/${id}`, { token: a, body: { shared: true } })).status, 200)
  const [seen] = (await t.call('GET', '/shared-builds', { token: b })).json.builds
  assert.equal(seen.owner, 'alice')
  assert.equal(seen.name, 'White build')
  assert.equal(seen.mine, false)
  assert.equal(seen.shared, '2026-12-04T12:00:00.000Z')
  assert.equal(seen.image, '2026-12-04T12:00:00.000Z')
  assert.equal(seen.items[0].partId, 'ryzen-7-9800x3d')
  const picture = await t.call('GET', `/builds/${id}/image`, { token: b })
  assert.deepEqual(picture.bytes, JPEG)
  assert.equal(picture.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(picture.headers.get('access-control-allow-origin'), 'https://owner.github.io')
  // Others can look but not change it.
  assert.equal((await t.call('PATCH', `/builds/${id}`, { token: b, body: { shared: false } })).status, 404)
  assert.equal((await t.call('PUT', `/builds/${id}/image`, { token: b, raw: JPEG })).status, 404)

  // One vote each, and not for your own.
  assert.deepEqual((await t.call('POST', `/builds/${id}/vote`, { token: b })).json, { votes: 1, voted: true })
  assert.deepEqual((await t.call('POST', `/builds/${id}/vote`, { token: b })).json, { votes: 1, voted: true })
  assert.equal((await t.call('POST', `/builds/${id}/vote`, { token: a })).status, 400)
  const [voted] = (await t.call('GET', '/shared-builds', { token: b })).json.builds
  assert.equal(voted.votes, 1)
  assert.equal(voted.voted, true)
  assert.equal((await t.call('GET', '/shared-builds', { token: a })).json.builds[0].mine, true)
  assert.deepEqual((await t.call('DELETE', `/builds/${id}/vote`, { token: b })).json, { votes: 0, voted: false })

  // Unshared, it is gone from All Builds again; a removed account's builds go too.
  await t.call('PATCH', `/builds/${id}`, { token: a, body: { shared: false } })
  assert.deepEqual((await t.call('GET', '/shared-builds', { token: b })).json.builds, [])
  await t.call('PATCH', `/builds/${id}`, { token: a, body: { shared: true } })
  await t.admin('remove', { username: 'alice' })
  assert.deepEqual((await t.call('GET', '/shared-builds', { token: b })).json.builds, [])
  assert.equal((await t.call('GET', `/builds/${id}/image`, { token: b })).status, 404)
})

test('build pictures: only JPEGs, not too big, and they can be taken off; deleting a build takes its picture, share and votes', async () => {
  const t = setup()
  const a = await t.login('alice')
  const b = await t.login('bob')
  const id = (await t.call('POST', '/builds', { token: a, body: { name: 'Box' } })).json.id
  assert.equal((await t.call('PUT', `/builds/${id}/image`, { token: a, raw: new TextEncoder().encode('<svg onload=alert(1)>') })).status, 400)
  const big = new Uint8Array(900_000)
  big.set([0xff, 0xd8, 0xff])
  assert.equal((await t.call('PUT', `/builds/${id}/image`, { token: a, raw: big })).status, 413)
  assert.equal((await t.call('PATCH', `/builds/${id}`, { token: a, body: { shared: 'yes' } })).status, 400)

  await t.call('PUT', `/builds/${id}/image`, { token: a, raw: JPEG })
  t.tick(60_000)
  assert.equal((await t.call('PUT', `/builds/${id}/image`, { token: a, raw: JPEG })).json.image, '2026-12-04T12:01:00.000Z')
  assert.equal((await t.call('DELETE', `/builds/${id}/image`, { token: a })).status, 200)
  assert.equal((await t.call('GET', '/builds', { token: a })).json.builds[0].image, null)

  await t.call('PUT', `/builds/${id}/image`, { token: a, raw: JPEG })
  await t.call('PATCH', `/builds/${id}`, { token: a, body: { shared: true } })
  await t.call('POST', `/builds/${id}/vote`, { token: b })
  assert.equal((await t.call('DELETE', `/builds/${id}`, { token: a })).status, 200)
  assert.deepEqual((await t.call('GET', '/shared-builds', { token: b })).json.builds, [])
  assert.equal((await t.call('GET', `/builds/${id}/image`, { token: a })).status, 404)
})

test('Copy to my builds: anyone can copy a shared build, not one its owner keeps to themselves (T-185)', async () => {
  const t = setup()
  const a = await t.login('alice')
  const b = await t.login('bob')
  const id = (await t.call('POST', '/builds', { token: a, body: { name: 'White build', target: 150000 } })).json.id
  await t.call('POST', `/builds/${id}/items`, { token: a, body: { category: 'cpu', partId: 'ryzen-7-9800x3d', label: 'Ryzen 7 9800X3D', shop: 'scan' } })
  assert.equal((await t.call('POST', `/builds/${id}/copy`, { token: b })).status, 404)
  await t.call('PATCH', `/builds/${id}`, { token: a, body: { shared: true } })
  const copy = await t.call('POST', `/builds/${id}/copy`, { token: b })
  assert.equal(copy.status, 200)
  const [mine] = (await t.call('GET', '/builds', { token: b })).json.builds
  assert.equal(mine.id, copy.json.id)
  assert.equal(mine.name, 'Copy of White build')
  assert.equal(mine.shared, null)
  assert.deepEqual(mine.items.map((i: any) => [i.partId, i.shop]), [['ryzen-7-9800x3d', 'scan']])
  // The copy is bob's own; alice's build is as it was.
  assert.equal((await t.call('GET', '/builds', { token: a })).json.builds[0].items.length, 1)
  await t.admin('remove', { username: 'alice' })
  assert.equal((await t.call('POST', `/builds/${id}/copy`, { token: b })).status, 404)
})

test('Featured builds: only the owner account features a shared build; everyone sees which (T-186)', async () => {
  const t = setup()
  const o = await t.login('Owner')
  const a = await t.login('alice')
  assert.equal((await t.call('GET', '/me', { token: o })).json.owner, true)
  assert.equal((await t.call('GET', '/me', { token: a })).json.owner, false)
  const id = (await t.call('POST', '/builds', { token: a, body: { name: 'White build' } })).json.id
  assert.equal((await t.call('PUT', `/builds/${id}/feature`, { token: o })).status, 404)
  await t.call('PATCH', `/builds/${id}`, { token: a, body: { shared: true } })
  assert.equal((await t.call('PUT', `/builds/${id}/feature`, { token: a })).status, 403)
  assert.equal((await t.call('PUT', `/builds/${id}/feature`, { token: o })).status, 200)
  assert.equal((await t.call('GET', '/shared-builds', { token: a })).json.builds[0].featured, '2026-12-04T12:00:00.000Z')
  assert.equal((await t.call('GET', '/builds', { token: a })).json.builds[0].featured, '2026-12-04T12:00:00.000Z')
  // Unshared, it is no longer featured.
  await t.call('PATCH', `/builds/${id}`, { token: a, body: { shared: false } })
  await t.call('PATCH', `/builds/${id}`, { token: a, body: { shared: true } })
  assert.equal((await t.call('GET', '/shared-builds', { token: a })).json.builds[0].featured, null)
  await t.call('PUT', `/builds/${id}/feature`, { token: o })
  assert.equal((await t.call('DELETE', `/builds/${id}/feature`, { token: a })).status, 403)
  assert.equal((await t.call('DELETE', `/builds/${id}/feature`, { token: o })).status, 200)
  assert.equal((await t.call('GET', '/shared-builds', { token: a })).json.builds[0].featured, null)
})

test('template builds: the scheduled run keeps one featured build per budget in the owner account (T-186)', async () => {
  const t = setup()
  const template = (budget: number, partId: string) => ({ budget, name: `€${budget / 100} gaming PC`, items: [{ category: 'cpu', partId, label: partId, quantity: 1, shop: null }] })
  assert.equal((await t.admin('templates', { templates: [template(50000, 'ryzen-5-7600')] })).status, 404)
  const o = await t.login('owner')
  const a = await t.login('alice')
  const first = await t.admin('templates', { templates: [template(50000, 'ryzen-5-7600'), template(100000, 'ryzen-7-7700')] })
  assert.equal(first.status, 200, JSON.stringify(first.json))
  const shared = (await t.call('GET', '/shared-builds', { token: a })).json.builds
  assert.deepEqual(shared.map((b: any) => [b.owner, b.name, !!b.featured, b.items[0].partId]).sort(), [['owner', '€1000 gaming PC', true, 'ryzen-7-7700'], ['owner', '€500 gaming PC', true, 'ryzen-5-7600']])
  const id = shared.find((b: any) => b.name === '€500 gaming PC').id
  await t.call('POST', `/builds/${id}/vote`, { token: a })
  // Prices changed: the same build gets the new parts and keeps its votes.
  t.tick(60_000)
  assert.equal((await t.admin('templates', { templates: [template(50000, 'ryzen-5-8400f')] })).status, 200)
  const again = (await t.call('GET', '/builds', { token: o })).json.builds
  assert.equal(again.length, 2)
  const kept = again.find((b: any) => b.id === id)
  assert.deepEqual(kept.items.map((i: any) => i.partId), ['ryzen-5-8400f'])
  assert.equal(kept.votes, 1)
  // A template the owner deleted comes back at the next run.
  await t.call('DELETE', `/builds/${id}`, { token: o })
  await t.admin('templates', { templates: [template(50000, 'ryzen-5-8400f')] })
  assert.equal((await t.call('GET', '/builds', { token: o })).json.builds.length, 2)
  assert.equal((await t.admin('templates', { templates: [{ budget: 50000, name: 'x', items: [{ category: 'nope', partId: 'ryzen-5-7600', label: 'x' }] }] })).status, 400)
})

test('template builds: the owner script sets a budget build\'s picture, and it stays through the next run (T-317)', async () => {
  const t = setup()
  const template = { budget: 50000, name: '€500 gaming PC', items: [{ category: 'cpu', partId: 'ryzen-5-7600', label: 'x', quantity: 1, shop: null }] }
  const put = (budget: number, raw: Uint8Array<ArrayBuffer>, token = ADMIN) => t.call('PUT', `/admin/templates/${budget}/image`, { token, origin: null, raw })
  await t.login('owner')
  const a = await t.login('alice')
  assert.equal((await put(50000, JPEG)).status, 404)
  await t.admin('templates', { templates: [template] })
  assert.equal((await put(50000, JPEG, 'wrong')).status, 401)
  assert.equal((await put(50000, new TextEncoder().encode('<svg>'))).status, 400)
  assert.equal((await put(50000, JPEG)).status, 200)
  await t.admin('templates', { templates: [template] })
  const [b] = (await t.call('GET', '/shared-builds', { token: a })).json.builds
  assert.ok(b.image)
  assert.deepEqual((await t.call('GET', `/builds/${b.id}/image`, { token: a })).bytes, JPEG)
})

test('notifications: part and build alerts each on or off with their own %; the admin list carries them (T-198)', async () => {
  const t = setup()
  const sam = await t.login('sam')
  const first = await t.call('GET', '/me/notifications', { token: sam })
  assert.deepEqual(first.json, { parts: { on: true, pct: 5 }, builds: { on: true, pct: 5 }, channels: null, why: 'Channels cannot be changed from the site yet.' })
  const r = await t.call('PATCH', '/me/notifications', { token: sam, body: { parts: { on: true, pct: 12 }, builds: { on: false, pct: 8 } } })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.deepEqual([r.json.parts, r.json.builds], [{ on: true, pct: 12 }, { on: false, pct: 8 }])
  // One kind alone leaves the other as it was.
  await t.call('PATCH', '/me/notifications', { token: sam, body: { parts: { on: false, pct: 12 } } })
  const [a] = (await t.admin('accounts', undefined, 'GET')).json.accounts
  assert.deepEqual(a.alerts, { parts: { on: false, pct: 12 }, builds: { on: false, pct: 8 } })
  for (const bad of [{ parts: { on: true, pct: 0 } }, { parts: { on: true, pct: 91 } }, { builds: { on: true, pct: 2.5 } }, { builds: { pct: 5 } }]) {
    assert.equal((await t.call('PATCH', '/me/notifications', { token: sam, body: bad })).status, 400, JSON.stringify(bad))
  }
  assert.equal((await t.call('PATCH', '/me/notifications', { token: sam, body: { channel: { name: 'cpu-drops', shown: false } } })).status, 503)
})

test('notifications: a shared channel is hidden and shown for the member whose #alerts channel it is, and only the shared ones (T-198)', async () => {
  const t = setup()
  const BOT = '100000000000000002', SAM = '100000000000000003', GUILD = '100000000000000001'
  const channels = [
    { id: '11', name: 'big-deals', type: 0, parent_id: null, permission_overwrites: [] as { id: string; type: 0 | 1; allow: string; deny: string }[] },
    { id: '12', name: 'cpu-drops', type: 0, parent_id: null, permission_overwrites: [] as { id: string; type: 0 | 1; allow: string; deny: string }[] },
    { id: '13', name: 'general', type: 0, parent_id: null, permission_overwrites: [] },
    { id: '14', name: 'alerts-sam', type: 0, parent_id: null, permission_overwrites: [{ id: BOT, type: 1 as const, allow: '1024', deny: '0' }, { id: SAM, type: 1 as const, allow: '1024', deny: '0' }] },
  ]
  const calls: string[] = []
  const discord = (async (url: string, init: RequestInit) => {
    const path = url.replace('https://discord.com/api/v10', '')
    const method = init.method ?? 'GET'
    calls.push(`${method} ${path}`)
    if (path === `/guilds/${GUILD}/channels`) return new Response(JSON.stringify(channels))
    if (path === '/users/@me') return new Response(JSON.stringify({ id: BOT }))
    const m = /^\/channels\/(\d+)\/permissions\/(\d+)$/.exec(path)
    if (m) {
      const c = channels.find((x) => x.id === m[1])!
      c.permission_overwrites = c.permission_overwrites.filter((o) => o.id !== m[2])
      if (method === 'PUT') c.permission_overwrites.push({ id: m[2]!, type: 1, allow: '0', deny: JSON.parse(String(init.body)).deny })
      return new Response(null, { status: 204 })
    }
    return new Response('{}', { status: 404 })
  }) as typeof fetch
  Object.assign(t.env, { DISCORD_BOT_TOKEN: 'bot', DISCORD_GUILD_ID: GUILD })
  const call = (method: string, body?: unknown, token?: string) =>
    handle(new Request('https://api.example/me/notifications', { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), t.env, { iterations: 1000, discord })
      .then(async (r) => ({ status: r.status, json: await r.json() as Record<string, any> }))
  const sam = await t.login('sam')
  const seen = await call('GET', undefined, sam)
  assert.deepEqual(seen.json.channels, [{ name: 'big-deals', label: 'Big deals', shown: true }, { name: 'cpu-drops', label: 'CPUs', shown: true }])
  const hid = await call('PATCH', { channel: { name: 'cpu-drops', shown: false } }, sam)
  assert.deepEqual(hid.json.channels.map((c: { shown: boolean }) => c.shown), [true, false])
  assert.deepEqual(channels[1]!.permission_overwrites, [{ id: SAM, type: 1, allow: '0', deny: '1024' }])
  assert.equal((await call('PATCH', { channel: { name: 'cpu-drops', shown: true } }, sam)).json.channels[1].shown, true)
  assert.deepEqual(channels[1]!.permission_overwrites, [])
  // Only the shared channels; and the member is kept, so the bot is not asked who it is again.
  assert.equal((await call('PATCH', { channel: { name: 'general', shown: false } }, sam)).status, 400)
  assert.equal(calls.filter((c) => c === 'GET /users/@me').length, 1)
  // Someone with no alerts channel is told how to get one, and cannot change channels.
  const kim = await t.login('kim')
  const none = await call('GET', undefined, kim)
  assert.equal(none.json.channels, null)
  assert.match(none.json.why, /get-alerts/)
  assert.equal((await call('PATCH', { channel: { name: 'cpu-drops', shown: false } }, kim)).status, 409)
})
