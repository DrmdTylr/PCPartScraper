import test from 'node:test'
import assert from 'node:assert/strict'
import { updateRates } from './fx.ts'
import { openStore } from './store.ts'

const reply = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

test('stores dated rates and never rewrites one', async () => {
  const store = openStore(':memory:')
  await updateRates(store, '2026-12-01T00:00:00Z', reply({ rates: { '2026-11-30': { EUR: 1.19 }, '2026-12-01': { EUR: 1.2 } } }))
  await updateRates(store, '2026-12-02T00:00:00Z', reply({ rates: { '2026-12-01': { EUR: 1.3 }, '2026-12-02': { EUR: 1.21 } } }))
  assert.deepEqual(store.rates(), { '2026-11-30': 1.19, '2026-12-01': 1.2, '2026-12-02': 1.21 })
})
test('asks only for days since the last stored rate', async () => {
  const store = openStore(':memory:')
  store.saveRates({ '2026-11-30': 1.19 })
  let asked = ''
  await updateRates(store, '2026-12-02T00:00:00Z', (async (u: string) => {
    asked = u
    return new Response('{"rates":{}}')
  }) as unknown as typeof fetch)
  assert.match(asked, /2026-11-30\.\./)
})
test('implausible rates and failures change nothing', async () => {
  const store = openStore(':memory:')
  await assert.rejects(updateRates(store, '2026-12-01T00:00:00Z', reply({ rates: { '2026-12-01': { EUR: 0 } } })))
  await assert.rejects(updateRates(store, '2026-12-01T00:00:00Z', reply({ rates: { '2026-12-01': { EUR: 120 } } })))
  await assert.rejects(updateRates(store, '2026-12-01T00:00:00Z', reply({ nope: 1 })))
  await assert.rejects(updateRates(store, '2026-12-01T00:00:00Z', reply({}, 500)))
  assert.deepEqual(store.rates(), {})
})
