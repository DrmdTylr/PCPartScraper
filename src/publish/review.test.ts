// Findings from the site review.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { backup, restore } from './backup.ts'
import { addLine, deployArgs, guardShrink } from './safety.ts'
import { checkSite, published, pushSite } from './site.ts'
import { openStore } from '../pipeline/store.ts'
import { importKey, newCode } from '../shared/crypto.ts'
import type { Listing } from '../shared/types.ts'

const temp = () => mkdtempSync(join(tmpdir(), 'rv-'))
const listing = (sku: string): Listing => ({ shop: 's', sku, category: 'cpu', title: sku, url: `https://s.test/${sku}`, price: 100, currency: 'GBP', inStock: true })
const fill = (path: string, n: number) => {
  const store = openStore(path)
  const all = Array.from({ length: n }, (_, i) => listing(`p${i}`))
  store.commitRun({ shop: 's', category: 'cpu', at: '2026-01-01T00:00:00Z', complete: true, short: false, listings: all, hold: [], seen: [] })
  return store
}

test('restore keeps every price and refuses leftovers of another database', async () => {
  const dir = temp()
  const key = await importKey(newCode(), true)
  const db = join(dir, 'prices.db')
  const store = fill(db, 50)
  writeFileSync(join(dir, 'b.bin'), await backup(db, key))
  store.close()
  renameSync(db, join(dir, 'away.db'))
  writeFileSync(`${db}-wal`, 'left over')
  await assert.rejects(restore(join(dir, 'b.bin'), db, key), /prices\.db-wal/)
  assert.ok(!existsSync(db))
  renameSync(`${db}-wal`, join(dir, 'away.db-wal2'))
  await restore(join(dir, 'b.bin'), db, key)
  const back = openStore(db)
  assert.equal(back.current('s', 'cpu').length, 50)
  assert.equal(back.priceRows(), 50)
  back.close()
})
test('a damaged or wrong file restores nothing', async () => {
  const dir = temp()
  const key = await importKey(newCode(), true)
  writeFileSync(join(dir, 'b.bin'), Buffer.alloc(500, 7))
  await assert.rejects(restore(join(dir, 'b.bin'), join(dir, 'prices.db'), key))
  assert.ok(!existsSync(join(dir, 'prices.db')))
})
test('a database that is not intact restores nothing', async () => {
  const dir = temp()
  const key = await importKey(newCode(), true)
  const { encrypt } = await import('../shared/crypto.ts')
  writeFileSync(join(dir, 'b.bin'), await encrypt(key, 'backup.bin', new TextEncoder().encode('not a database at all')))
  await assert.rejects(restore(join(dir, 'b.bin'), join(dir, 'prices.db'), key))
  assert.ok(!existsSync(join(dir, 'prices.db')))
  assert.ok(!existsSync(join(dir, 'prices.db.restoring')))
})

test('deploy refuses when the history has shrunk', () => {
  guardShrink(1000, null, false)
  guardShrink(1000, 1000, false)
  guardShrink(1000, 900, false)
  assert.throws(() => guardShrink(10, 1000, false), /1000.*10|shrunk/)
  guardShrink(10, 1000, true)
})
test('only known deploy arguments are accepted', () => {
  assert.deepEqual(deployArgs([]), { dryRun: false, replace: false })
  assert.deepEqual(deployArgs(['--dry-run']), { dryRun: true, replace: false })
  for (const bad of ['--dryrun', '-dry-run', 'dry', '--dry-run=no']) assert.throws(() => deployArgs([bad]))
})
test('adding to a file without a final newline starts a new line', () => {
  const f = join(temp(), '.env')
  writeFileSync(f, 'A=1')
  addLine(f, 'B=2')
  assert.equal(readFileSync(f, 'utf8'), 'A=1\nB=2\n')
  const g = join(temp(), '.env')
  addLine(g, 'B=2')
  assert.equal(readFileSync(g, 'utf8'), 'B=2\n')
})

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
function site() {
  const dir = temp()
  git(dir, 'init', '-q', '--bare', 'remote.git')
  git(dir, 'init', '-q', '-b', 'main', 'repo')
  const repo = join(dir, 'repo')
  git(repo, 'config', 'user.name', 'T')
  git(repo, 'config', 'user.email', 't@example.com')
  git(repo, 'remote', 'add', 'origin', join(dir, 'remote.git'))
  const dist = join(dir, 'dist')
  mkdirSync(join(dist, 'data'), { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<html>')
  writeFileSync(join(dist, 'data/manifest.bin'), Buffer.from(crypto.getRandomValues(new Uint8Array(400))))
  return { dir, repo, dist }
}
test('reads a published file back, or null when nothing is published', () => {
  const { repo, dist } = site()
  assert.equal(published(repo, 'data/manifest.bin'), null)
  pushSite(repo, dist)
  assert.deepEqual(published(repo, 'data/manifest.bin'), readFileSync(join(dist, 'data/manifest.bin')))
  assert.equal(published(repo, 'backup.bin'), null)
})
test('an unreachable remote is an error, not "nothing published"', () => {
  const { repo, dir } = site()
  git(repo, 'remote', 'set-url', 'origin', join(dir, 'missing'))
  assert.throws(() => published(repo, 'data/manifest.bin'))
})
test('unencrypted data files are refused', () => {
  for (const body of [JSON.stringify({ a: 'some readable text'.repeat(10) }), gzipSync('x'.repeat(500)), 'plain text '.repeat(30)]) {
    const { dist } = site()
    writeFileSync(join(dist, 'data/manifest.bin'), body)
    assert.throws(() => checkSite(dist, []), /not encrypted/)
  }
})
test('titles with quotes are found in their JSON form too', () => {
  const { dist } = site()
  writeFileSync(join(dist, 'index.html'), '"Drive 3.5\\" 4TB"')
  assert.throws(() => checkSite(dist, ['Drive 3.5" 4TB']), /readable/)
})
test('the unlock code is not passed to git', () => {
  const { repo, dist } = site()
  mkdirSync(join(repo, '.git/hooks'), { recursive: true })
  const out = join(repo, 'seen.txt').replaceAll('\\', '/')
  writeFileSync(join(repo, '.git/hooks/pre-push'), `#!/bin/sh\necho "code=$UNLOCK_CODE" > "${out}"\n`, { mode: 0o755 })
  process.env.UNLOCK_CODE = 'SECRET'
  try {
    pushSite(repo, dist)
  } finally {
    delete process.env.UNLOCK_CODE
  }
  if (existsSync(out)) assert.equal(readFileSync(out, 'utf8').trim(), 'code=')
})
test('backups stay readable while the database is open', async () => {
  const dir = temp()
  const key = await importKey(newCode(), true)
  const store = fill(join(dir, 'prices.db'), 5)
  const sealed = await backup(join(dir, 'prices.db'), key)
  store.close()
  writeFileSync(join(dir, 'b.bin'), sealed)
  await restore(join(dir, 'b.bin'), join(dir, 'c.db'), key)
  assert.equal(Object.values(new DatabaseSync(join(dir, 'c.db')).prepare('SELECT count(*) FROM price').get()!)[0], 5)
})
