import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backup, restore } from './backup.ts'
import { makeBundle, type Manifest } from './bundle.ts'
import { decrypt, encrypt, importKey, newCode } from '../shared/crypto.ts'
import { openStore } from '../pipeline/store.ts'
import type { Product } from '../derive/products.ts'

const NOW = Date.parse('2026-06-15T12:00:00Z')
const product = (id: string, o: Partial<Product> = {}): Product => ({
  id, category: 'gpu', name: 'SECRETNAME Card', brand: 'ACME', specs: { chipset: 'X' }, filters: {},
  offers: [{
    shop: 'SECRETSHOP', sku: 'SECRETSKU', title: 'SECRETTITLE', url: 'https://secret.test/x', price: 123456, currency: 'GBP', inStock: true,
    lastSeen: '2026-06-15T11:00:00Z', history: [{ at: '2026-04-01T00:00:00Z', price: 200000, inStock: true }, { at: '2026-06-15T06:00:00Z', price: 123456, inStock: true }],
  }],
  ...o,
})
const extra = { shops: [], rates: { '2026-06-15': 1.2 }, runs: [], priceRows: 2 }
const code = newCode()
const make = async (products = [product('aaaa-1'), product('bbbb-2')]) => makeBundle(products, extra, await importKey(code, true), NOW)
const open = async <T>(files: Map<string, Uint8Array>, path: string, c = code): Promise<T> =>
  JSON.parse(new TextDecoder().decode(await decrypt(await importKey(c), path, files.get(path)!))) as T

test('codes are 256 bits and unique', () => {
  assert.match(code, /^[A-Za-z0-9_-]{43}$/)
  assert.notEqual(newCode(), newCode())
})
test('a malformed code is refused clearly', async () => {
  for (const bad of ['', 'abc', `${code}x`, code.slice(1), '*'.repeat(43)]) await assert.rejects(importKey(bad), /code/i)
})
test('spaces around a pasted code are ignored', async () => {
  const files = await make()
  await open(files, 'data/manifest.bin', `  ${code}\n`)
})
test('the bundle opens with the code', async () => {
  const files = await make()
  const m = await open<Manifest>(files, 'data/manifest.bin')
  assert.equal(m.builtAt, new Date(NOW).toISOString())
  assert.equal(m.counts.gpu, 2)
  const index = await open<{ products: { id: string; offers: { drops: unknown; history?: unknown }[] }[] }>(files, `data/${m.buildId}/index-gpu.bin`)
  assert.equal(index.products.length, 2)
  assert.ok(index.products[0]!.offers[0]!.drops)
  assert.equal(index.products[0]!.offers[0]!.history, undefined)
})
test('history is found in the shard named by the manifest rule', async () => {
  const { shardOf } = await import('../shared/shard.ts')
  const files = await make()
  const m = await open<Manifest>(files, 'data/manifest.bin')
  const shard = await open<Record<string, { points: unknown[] }[]>>(files, `data/${m.buildId}/hist-gpu-${shardOf('aaaa-1')}.bin`)
  assert.equal(shard['aaaa-1']?.[0]?.points.length, 2)
})
test('nothing readable is published', async () => {
  for (const [path, bytes] of await make()) {
    const text = `${path}${Buffer.from(bytes).toString('latin1')}`
    for (const secret of ['SECRET', 'ACME', '123456', 'secret.test']) assert.ok(!text.includes(secret), `${secret} in ${path}`)
  }
})
test('a wrong code, a moved file and one changed byte all fail', async () => {
  const files = await make()
  await assert.rejects(open(files, 'data/manifest.bin', newCode()))
  const moved = new Map([['data/other.bin', files.get('data/manifest.bin')!]])
  await assert.rejects(open(moved, 'data/other.bin'))
  const changed = Uint8Array.from(files.get('data/manifest.bin')!)
  changed[40]! ^= 1
  await assert.rejects(open(new Map([['data/manifest.bin', changed]]), 'data/manifest.bin'))
})
test('every file has its own iv, in every build', async () => {
  const ivs = [...(await make()).values(), ...(await make()).values()].map((b) => Buffer.from(b.slice(0, 12)).toString('hex'))
  assert.equal(new Set(ivs).size, ivs.length)
})
test('browser keys cannot be exported', async () => {
  await assert.rejects(crypto.subtle.exportKey('raw', await importKey(code)))
})
test('large data survives compression', async () => {
  const key = await importKey(code, true)
  const data = new TextEncoder().encode('x'.repeat(3_000_000))
  const sealed = await encrypt(key, 'p', data)
  assert.ok(sealed.length < 50_000)
  assert.equal((await decrypt(key, 'p', sealed)).length, data.length)
})
test('a backup restores to the same data and never overwrites a database', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bk-'))
  const store = openStore(join(dir, 'a.db'))
  store.saveRates({ '2026-01-01': 1.1 })
  const sealed = await backup(join(dir, 'a.db'), await importKey(code, true))
  store.close()
  writeFileSync(join(dir, 'b.bin'), sealed)
  await restore(join(dir, 'b.bin'), join(dir, 'c.db'), await importKey(code))
  const copy = openStore(join(dir, 'c.db'))
  assert.deepEqual(copy.rates(), { '2026-01-01': 1.1 })
  copy.close()
  const before = readFileSync(join(dir, 'c.db'))
  await assert.rejects(restore(join(dir, 'b.bin'), join(dir, 'c.db'), await importKey(code)), /exists/)
  assert.deepEqual(readFileSync(join(dir, 'c.db')), before)
})

test('the bundle carries bench.bin when scores are given (T-172)', async () => {
  const bench = { builtAt: '2026-12-05', cpu: [], gpu: [{ key: 'rtx 4070', name: 'GeForce RTX 4070', gaming: 102.6, work: 28, gamingFrom: { name: 'TechPowerUp', url: 'https://t.test' }, workFrom: null }], gpuFacts: {} }
  const files = await makeBundle([product('aaaa-1')], extra, await importKey(code, true), NOW, bench)
  const { buildId } = await open<Manifest>(files, 'data/manifest.bin')
  assert.deepEqual(await open(files, `data/${buildId}/bench.bin`), bench)
  const without = await make()
  const id = (await open<Manifest>(without, 'data/manifest.bin')).buildId
  assert.equal(without.has(`data/${id}/bench.bin`), false)
})
