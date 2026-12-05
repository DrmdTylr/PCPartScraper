import test from 'node:test'
import assert from 'node:assert/strict'
import { AVATAR } from '../discord/avatar.ts'
import { checkSignups, SIGNUP, type SignupEnv } from './discord-signup.ts'
import { sqliteD1 } from './sqlite-d1.ts'
import type { Channel, Message } from '../discord/rest.ts'

const GUILD = '100000000000000001'
const BOT = '100000000000000002'
const SAM = '100000000000000003'

/** A Discord with one server: its channels, #get-alerts' messages, and every call the bot made. */
function fakeDiscord(messages: Message[], members: { id: string; username: string }[] = []) {
  const channels: Channel[] = [
    { id: '1', name: 'get-alerts', type: 0, parent_id: null },
    { id: '2', name: '👤 My alerts', type: 4, parent_id: null },
  ]
  const calls: { method: string; path: string; body: any }[] = []
  let next = 10
  const fetchFn = (async (url: string, init: RequestInit) => {
    const path = url.replace('https://discord.com/api/v10', '').split('?')[0]!
    const method = init.method ?? 'GET'
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path, body })
    const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200 })
    if (method === 'GET' && path === `/guilds/${GUILD}/channels`) return json(channels)
    if (method === 'GET' && path === '/channels/1/messages') return json(messages)
    if (method === 'GET' && path === '/users/@me') return json({ id: BOT })
    if (method === 'GET' && path === `/guilds/${GUILD}/members/search`) {
      const q = new URL(url).searchParams.get('query')!.toLowerCase()
      return json(members.filter((m) => m.username.startsWith(q)).map((user) => ({ user })))
    }
    if (method === 'POST' && path === `/guilds/${GUILD}/channels`) {
      const c = { id: String(next++), name: body.name, type: body.type, parent_id: body.parent_id ?? null }
      channels.push(c)
      return json(c)
    }
    if (method === 'GET' && path.endsWith('/webhooks')) return json([])
    if (method === 'POST' && path.endsWith('/webhooks')) return json({ id: '900000000000000000', name: body.name, token: 'tok-tok-tok-tok-tok-tok-tok' })
    if (method === 'PUT') return new Response(null, { status: 204 })
    return json({ id: String(next++) })
  }) as unknown as typeof fetch
  return { fetchFn, calls, channels }
}

async function setup(messages: Message[], members?: { id: string; username: string }[], webhook: string | null = null) {
  const DB = sqliteD1()
  await DB.prepare("INSERT INTO account (username, password_hash, webhook, created_at) VALUES ('Sam', 'x', ?, '2026-12-04')").bind(webhook).run()
  const env: SignupEnv = { DB, SITE_URL: 'https://owner.github.io/PCPartScraper/', DISCORD_BOT_TOKEN: 't', DISCORD_GUILD_ID: GUILD }
  const d = fakeDiscord(messages, members)
  const n = await checkSignups(env, { fetch: d.fetchFn, sleep: async () => {} })
  const hook = (await DB.prepare("SELECT webhook FROM account WHERE username = 'Sam'").first<{ webhook: string | null }>())!.webhook
  const replies = d.calls.filter((c) => c.method === 'POST' && c.path === '/channels/1/messages').map((c) => c.body.content as string)
  const reactions = d.calls.filter((c) => c.method === 'PUT').map((c) => decodeURIComponent(c.path.split('/reactions/')[1]!.split('/')[0]!))
  return { n, hook, replies, reactions, ...d }
}

const msg = (id: string, content: string, o: Partial<Message> = {}): Message =>
  ({ id, content, author: { id: SAM, username: 'sam_builds', global_name: 'Sam' }, ...o })

test('the request is read the way the welcome message shows it', () => {
  assert.equal(SIGNUP.exec('new user alert for sam')?.[1], 'sam')
  assert.equal(SIGNUP.exec('  New User Alert for Sam ')?.[1], 'Sam')
  // The first version's form, with the Discord name, still works.
  assert.equal(SIGNUP.exec('new user alert for sam, sam_builds')?.[1], 'sam')
  assert.equal(SIGNUP.exec('new user alert for'), null)
  assert.equal(SIGNUP.exec('new user alert for sam smith'), null)
})

test('a request makes the private channel, sets the webhook on the account, and answers ✅', async () => {
  const t = await setup([msg('50', 'new user alert for sam')])
  assert.equal(t.n, 1)
  assert.equal(t.hook, 'https://discord.com/api/webhooks/900000000000000000/tok-tok-tok-tok-tok-tok-tok')
  const made = t.calls.find((c) => c.method === 'POST' && c.path === `/guilds/${GUILD}/channels`)!.body
  assert.equal(made.name, 'alerts-sam')
  assert.equal(made.parent_id, '2')
  // Hidden from everyone, seen by the bot and by Sam.
  assert.deepEqual(made.permission_overwrites.map((o: { id: string }) => o.id), [GUILD, BOT, SAM])
  assert.equal(made.permission_overwrites[0].deny, String(1n << 10n))
  assert.match(t.replies[0]!, /^Done: <#\d+> is your alerts channel for \*\*Sam\*\*/)
  assert.deepEqual(t.reactions, ['✅'])
})

test('the channel is for whoever sent the message, whatever name follows the comma', async () => {
  const t = await setup([msg('50', 'new user alert for sam, someone_else')])
  const made = t.calls.find((c) => c.method === 'POST' && c.path === `/guilds/${GUILD}/channels`)!.body
  assert.equal(made.permission_overwrites[2].id, SAM)
  assert.equal(t.calls.filter((c) => c.path.includes('/members/search')).length, 0)
  assert.deepEqual(t.reactions, ['✅'])
})

test('an unknown account and a garbled request get ❌ and what to fix', async () => {
  const t = await setup([
    msg('52', 'new user alert for nobody'),
    msg('51', 'hello can I have alerts'),
  ])
  assert.deepEqual(t.reactions, ['❌', '❌'])
  assert.match(t.replies[0]!, /did not understand.*new user alert for sam`/)
  assert.match(t.replies[1]!, /no account called \*\*nobody\*\*/)
  assert.equal(t.hook, null)
})

test('an account that already has a channel is not moved to someone else', async () => {
  const t = await setup([msg('50', 'new user alert for sam, sam_builds')], [], 'https://discord.com/api/webhooks/1/old')
  assert.equal(t.hook, 'https://discord.com/api/webhooks/1/old')
  assert.match(t.replies[0]!, /already has an alerts channel/)
  assert.deepEqual(t.reactions, ['❌'])
})

test('answered messages, the bot\'s own and empty ones (no Message Content Intent) are left alone', async () => {
  const t = await setup([
    msg('52', 'new user alert for sam, sam_builds', { reactions: [{ me: true, emoji: { name: '✅' } }] }),
    msg('51', 'Done', { author: { id: BOT, username: 'bot', bot: true } }),
    msg('50', ''),
  ])
  assert.equal(t.n, 0)
  assert.equal(t.calls.length, 2)
})

test('nothing happens without the bot token or the server', async () => {
  assert.equal(await checkSignups({ DB: sqliteD1(), SITE_URL: 'x' }), 0)
})

test('the webhook made for a new alerts channel carries the logo (T-202)', async () => {
  const t = await setup([msg('50', 'new user alert for sam')])
  const made = t.calls.find((c) => c.method === 'POST' && c.path.endsWith('/webhooks'))!.body
  assert.equal(made.avatar, AVATAR)
})
