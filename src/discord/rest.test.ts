import test from 'node:test'
import assert from 'node:assert/strict'
import { alertsMember, ensureChannel, ensureWebhook, hiddenFor, ow, P, type Api, type Channel } from './rest.ts'

const BOT = '100000000000000002', SAM = '100000000000000003', GUILD = '100000000000000001'

test('setup again keeps a member\'s own hide on a shared channel, and replaces the rest (T-198)', async () => {
  const hide = ow(SAM, 1, 0n, P.view)
  const all: Channel[] = [{ id: '5', name: 'cpu-drops', type: 0, parent_id: '1', permission_overwrites: [ow(GUILD, 0, 0n), ow(BOT, 1, 0n), hide] }]
  const sent: any[] = []
  const api = (async (_m: string, _p: string, body: unknown) => (sent.push(body), {})) as Api
  const want = [ow(GUILD, 0, P.view), ow(BOT, 1, P.view)]
  await ensureChannel(api, GUILD, all, { name: 'cpu-drops', type: 0, parent: '1', overwrites: want, keepMembers: true, botId: BOT })
  assert.deepEqual(sent[0].permission_overwrites, [...want, hide])
  await ensureChannel(api, GUILD, all, { name: 'cpu-drops', type: 0, parent: '1', overwrites: want })
  assert.deepEqual(sent[1].permission_overwrites, want)
  assert.equal(hiddenFor(all[0]!, SAM), true)
  assert.equal(hiddenFor(all[0]!, BOT), false)
})

test("a person's member is read off their #alerts channel", () => {
  const all: Channel[] = [{ id: '9', name: 'alerts-sam', type: 0, parent_id: null, permission_overwrites: [ow(GUILD, 0, 0n, P.view), ow(BOT, 1, P.view), ow(SAM, 1, P.view)] }]
  assert.equal(alertsMember(all, 'Sam', BOT), SAM)
  assert.equal(alertsMember(all, 'kim', BOT), null)
})

test('a webhook still named "Price alerts" is kept and renamed PartCatcher (T-252)', async () => {
  const calls: { method: string; path: string; body: any }[] = []
  const api = (async (method: string, path: string, body: unknown) => {
    calls.push({ method, path, body })
    return method === 'GET' ? [{ id: '7', name: 'Price alerts', token: 'tok' }] : {}
  }) as Api
  assert.equal(await ensureWebhook(api, '5'), 'https://discord.com/api/webhooks/7/tok')
  assert.deepEqual(calls.slice(1), [{ method: 'PATCH', path: '/webhooks/7', body: { name: 'PartCatcher' } }])
})
