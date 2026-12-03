import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { shops } from '../adapters/index.ts'
import { targets } from './targets.ts'

const manifest = JSON.parse(readFileSync(new URL('../../extension/manifest.json', import.meta.url), 'utf8')) as {
  host_permissions: string[]
  content_scripts: { matches: string[] }[]
}
const patterns = targets.map((t) => `https://${t.host}${t.path ?? '/'}*`).sort()

test('the extension reads exactly the capture shops, and may reach only them and the local server', () => {
  assert.deepEqual([...manifest.content_scripts[0]!.matches].sort(), patterns)
  assert.deepEqual([...manifest.host_permissions].sort(), [...patterns, 'http://127.0.0.1:4182/*'].sort())
})

test('an adapter read through the extension is one of the capture shops, on the same host', () => {
  for (const s of shops.filter((x) => x.capture)) {
    assert.equal(targets.find((t) => t.id === s.id)?.host, s.host, s.id)
  }
  for (const t of targets) assert.ok(!shops.some((s) => s.id === t.id && !s.capture), `${t.id} must be marked capture`)
})
