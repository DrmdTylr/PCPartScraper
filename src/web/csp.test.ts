import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { shops } from '../adapters/index.ts'

test('the page may show pictures from every host a shop picture is kept from, and no others', () => {
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8')
  const imgSrc = html.match(/img-src ([^;]+);/)![1]!.split(' ')
  const hosts = [...new Set(shops.flatMap((s) => [s.host, ...(s.imageHosts ?? [])]))].map((h) => `https://${h}`)
  assert.deepEqual(imgSrc.filter((s) => s.startsWith('https://')).sort(), hosts.sort())
})
