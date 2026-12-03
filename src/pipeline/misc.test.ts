import test from 'node:test'
import assert from 'node:assert/strict'
import type { Product } from '../derive/products.ts'
import { miscSummary, sendMiscSummary } from './misc.ts'
import { openStore } from './store.ts'

const SITE = 'https://example.test/site/'
const part = (id: string, category: Product['category'], why?: string[]): Product => ({
  id, category, name: `Part ${id} @everyone`, brand: 'X', specs: {}, filters: why ? { misc: ['Yes'] } : {}, offers: [],
  ...(why ? { miscWhy: why } : {}),
})
const parts = [
  part('a', 'psu', ['Manufacturer: not on the list or not recognised']),
  part('b', 'psu', ['Manufacturer: not on the list or not recognised']),
  part('c', 'gpu', ['Chipset: "GeForce GT 710" is not one of the options', 'Memory Type: "DDR3" is not one of the options']),
  part('d', 'gpu'),
]

test('the summary counts misc parts by category and by reason, and links the misc page', () => {
  const text = miscSummary(parts, SITE, new Set(['a']))!
  assert.match(text, /\*\*3 misc parts\*\*, 2 new since the last summary/)
  assert.match(text, /GPUs 1 · PSUs 2/)
  assert.match(text, /2 × Manufacturer: not on the list or not recognised/)
  assert.match(text, /1 × Chipset: "GeForce GT 710" is not one of the options/)
  assert.match(text, /<https:\/\/example\.test\/site\/#\/misc>/)
  assert.ok(!text.includes('@everyone'))
  assert.equal(miscSummary([parts[3]!], SITE, new Set()), null)
})

test('a summary is sent only when new misc parts have appeared since the last one', async () => {
  const store = openStore(':memory:')
  const sent: string[] = []
  const fetch = (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)).content)
    return new Response('{}')
  }) as typeof globalThis.fetch
  const send = (ps: Product[]) => sendMiscSummary(ps, { store, webhook: 'https://discord.com/api/webhooks/1/x', site: SITE, fetch })
  assert.equal(await send(parts), true)
  assert.equal(await send(parts), false)
  assert.equal(await send([...parts, part('e', 'ram', ['Type: "DDR3" is not one of the options'])]), true)
  assert.match(sent.at(-1)!, /\*\*4 misc parts\*\*, 1 new since the last summary/)
  // Parts leaving misc send nothing, but are forgotten, so they count as new if they come back.
  assert.equal(await send(parts.slice(1)), false)
  assert.equal(await send(parts), true)
  assert.match(sent.at(-1)!, /1 new since the last summary/)
  assert.equal(sent.length, 3)
  assert.equal(await sendMiscSummary(parts, { store, webhook: undefined, site: SITE, fetch }), false)
})
