import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkSite, pushSite, pushUrl } from './site.ts'

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'site-'))
  const remote = join(dir, 'remote.git')
  const repo = join(dir, 'repo')
  const dist = join(dir, 'dist')
  git(dir, 'init', '-q', '--bare', remote)
  git(dir, 'init', '-q', '-b', 'main', repo)
  git(repo, 'config', 'user.name', 'Test')
  git(repo, 'config', 'user.email', 'test@example.com')
  git(repo, 'remote', 'add', 'origin', remote)
  writeFileSync(join(repo, 'a.txt'), 'work')
  git(repo, 'add', '.')
  git(repo, 'commit', '-qm', 'first')
  writeFileSync(join(repo, 'a.txt'), 'uncommitted')
  mkdirSync(join(dist, 'data/b1'), { recursive: true })
  mkdirSync(join(dist, 'assets'))
  writeFileSync(join(dist, 'index.html'), '<html></html>')
  writeFileSync(join(dist, '.nojekyll'), '')
  writeFileSync(join(dist, 'assets/app.js'), 'app')
  writeFileSync(join(dist, 'data/manifest.bin'), Buffer.from([1, 2, 3]))
  writeFileSync(join(dist, 'data/b1/index-cpu.bin'), Buffer.from([4, 5, 6]))
  return { dir, remote, repo, dist }
}

test('publishes one commit and leaves the checkout alone', () => {
  const { repo, remote, dist } = setup()
  const head = git(repo, 'rev-parse', 'HEAD')
  pushSite(repo, dist)
  pushSite(repo, dist)
  assert.equal(git(remote, 'rev-list', '--count', 'gh-pages'), '1')
  assert.deepEqual(git(remote, 'ls-tree', '-r', '--name-only', 'gh-pages').split('\n').sort(),
    ['.nojekyll', 'assets/app.js', 'data/b1/index-cpu.bin', 'data/manifest.bin', 'index.html'])
  assert.equal(git(repo, 'rev-parse', 'HEAD'), head)
  assert.equal(git(repo, 'branch', '--show-current'), 'main')
  assert.equal(readFileSync(join(repo, 'a.txt'), 'utf8'), 'uncommitted')
  assert.equal(git(repo, 'status', '--short'), 'M a.txt')
  assert.ok(!existsSync(join(dist, '.git')))
})
test('binary files are stored byte for byte', () => {
  const { repo, remote, dist } = setup()
  const bytes = Buffer.from([13, 10, 10, 0, 255, 13, 10])
  writeFileSync(join(dist, 'data/manifest.bin'), bytes)
  git(repo, 'config', 'core.autocrlf', 'true')
  pushSite(repo, dist)
  assert.deepEqual(execFileSync('git', ['show', 'gh-pages:data/manifest.bin'], { cwd: remote }), bytes)
})
test('git is never allowed to stop and ask for a password', () => {
  const { repo, dist } = setup()
  const seen = join(repo, 'env.txt').replaceAll('\\', '/')
  mkdirSync(join(repo, '.git/hooks'), { recursive: true })
  writeFileSync(join(repo, '.git/hooks/pre-push'), `#!/bin/sh\necho "$GCM_INTERACTIVE $GIT_TERMINAL_PROMPT" > "${seen}"\n`, { mode: 0o755 })
  pushSite(repo, dist)
  if (existsSync(seen)) assert.equal(readFileSync(seen, 'utf8').trim(), 'never 0')
})
test('GitHub pushes name the repository owner, so the right account signs in', () => {
  assert.equal(pushUrl('https://github.com/DrmdTylr/PCPartScraper.git'), 'https://DrmdTylr@github.com/DrmdTylr/PCPartScraper.git')
  assert.equal(pushUrl('https://someone@github.com/DrmdTylr/PCPartScraper.git'), 'https://someone@github.com/DrmdTylr/PCPartScraper.git')
  assert.equal(pushUrl('C:/repos/remote.git'), 'C:/repos/remote.git')
  assert.equal(pushUrl('git@github.com:DrmdTylr/PCPartScraper.git'), 'git@github.com:DrmdTylr/PCPartScraper.git')
})
test('a failed push leaves the published site as it was', () => {
  const { repo, remote, dist } = setup()
  pushSite(repo, dist)
  const before = git(remote, 'rev-parse', 'gh-pages')
  git(repo, 'remote', 'set-url', 'origin', join(remote, 'missing'))
  writeFileSync(join(dist, 'index.html'), 'new')
  assert.throws(() => pushSite(repo, dist))
  assert.equal(git(remote, 'rev-parse', 'gh-pages'), before)
})
test('an allowed site passes', () => {
  const { dist } = setup()
  checkSite(dist, ['Secret title'])
})
test('logo pictures may be published', () => {
  const { dist } = setup()
  writeFileSync(join(dist, 'assets/amd-dark-D80XjZRo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  checkSite(dist, [])
})
for (const path of ['.env', 'data/prices.db', 'data/x.json', 'assets/app.js.map', 'assets/x.svg', 'data/logo.png', 'notes.txt', 'data/b1/.env']) {
  test(`refuses to publish ${path}`, () => {
    const { dist } = setup()
    writeFileSync(join(dist, path), 'x')
    assert.throws(() => checkSite(dist, []), /not allowed/)
  })
}
test('refuses readable data anywhere', () => {
  const { dist } = setup()
  writeFileSync(join(dist, 'assets/app.js'), 'const a = "Secret title"')
  assert.throws(() => checkSite(dist, ['Secret title']), /readable/)
})
test('refuses an incomplete site', () => {
  const { dist } = setup()
  writeFileSync(join(dist, 'index.html'), '')
  assert.throws(() => checkSite(dist, []), /empty/)
})
