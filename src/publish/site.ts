import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ALLOWED = /^(index\.html|\.nojekyll|backup\.bin|assets\/[\w.-]+\.(js|css|woff2)|data\/manifest\.bin|data\/[0-9a-z]+\/[a-z0-9-]+\.bin)$/
const REQUIRED = ['index.html', 'data/manifest.bin']

/** Throws if anything that must stay private is about to be published. */
export function checkSite(dist: string, secrets: string[]): void {
  const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/'))
    .filter((f) => statSync(join(dist, f)).isFile())
  for (const f of files) {
    if (!ALLOWED.test(f)) throw new Error(`${f} is not allowed on the site`)
    const text = readFileSync(join(dist, f)).toString('latin1')
    const found = secrets.find((s) => text.includes(Buffer.from(s, 'utf8').toString('latin1')))
    if (found) throw new Error(`readable data in ${f}`)
  }
  for (const f of REQUIRED) {
    if (!existsSync(join(dist, f)) || statSync(join(dist, f)).size === 0) throw new Error(`${f} is missing or empty`)
  }
}

/** Replaces the gh-pages branch with one commit, without touching the checkout. */
export function pushSite(repo: string, dist: string): void {
  const dir = mkdtempSync(join(tmpdir(), 'pages-'))
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index'), GIT_TERMINAL_PROMPT: '0' }
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', ...args], { cwd: repo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    git('--work-tree', dist, 'add', '--all', '--force', '.')
    const tree = git('write-tree')
    const commit = git('commit-tree', tree, '-m', 'Publish')
    git('push', '--force', '--quiet', 'origin', `${commit}:refs/heads/gh-pages`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
