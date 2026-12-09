import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ALLOWED = /^(index\.html|\.nojekyll|backup(-previous)?\.bin|assets\/[\w.-]+\.(js|css|woff2|png|webp)|data\/manifest\.bin|data\/[0-9a-z]+\/[a-z0-9-]+\.bin)$/
const REQUIRED = ['index.html', 'data/manifest.bin']

/** Encrypted bytes look random: about 37% of them happen to be printable. */
function looksReadable(bytes: Buffer): boolean {
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) return true
  if (bytes.length < 64) return false
  const printable = bytes.reduce((n, b) => n + (b >= 32 && b < 127 ? 1 : 0), 0)
  return printable / bytes.length > 0.6
}

/** Throws if anything that must stay private is about to be published. */
export function checkSite(dist: string, secrets: string[]): void {
  const needles = [...new Set(secrets.flatMap((s) => [s, JSON.stringify(s).slice(1, -1)]))].map((s) => Buffer.from(s, 'utf8'))
  const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/'))
    .filter((f) => statSync(join(dist, f)).isFile())
  for (const f of files) {
    if (!ALLOWED.test(f)) throw new Error(`${f} is not allowed on the site`)
    const bytes = readFileSync(join(dist, f))
    if (needles.some((n) => bytes.includes(n))) throw new Error(`readable data in ${f}`)
    if (f.endsWith('.bin') && looksReadable(bytes)) throw new Error(`${f} is not encrypted`)
  }
  for (const f of REQUIRED) {
    if (!existsSync(join(dist, f)) || statSync(join(dist, f)).size === 0) throw new Error(`${f} is missing or empty`)
  }
}

function run(repo: string, args: string[], extra: Record<string, string> = {}): Buffer {
  // Unattended: Git Credential Manager must use what it has stored, never open a sign-in window.
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }
  for (const name of ['UNLOCK_CODE', 'GIT_DIR', 'GIT_WORK_TREE', ...(extra.GIT_INDEX_FILE ? [] : ['GIT_INDEX_FILE'])]) delete env[name]
  return execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', '-c', 'credential.interactive=false', ...args], {
    cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 300_000, maxBuffer: 256 * 1024 * 1024,
  })
}

/** A file from the published site, or null if there is none. Throws if the remote cannot be reached. */
export function published(repo: string, path: string): Buffer | null {
  if (!run(repo, ['ls-remote', '--heads', 'origin', 'refs/heads/gh-pages']).toString().trim()) return null
  run(repo, ['fetch', '--quiet', '--depth=1', '--no-tags', 'origin', '+refs/heads/gh-pages:refs/published/gh-pages'])
  if (!run(repo, ['ls-tree', 'refs/published/gh-pages', '--', path]).toString().trim()) return null
  return run(repo, ['cat-file', 'blob', `refs/published/gh-pages:${path}`])
}

/** With two GitHub accounts signed in, naming the owner stops the wrong one from being used. */
export function pushUrl(origin: string): string {
  const m = origin.match(/^https:\/\/github\.com\/([\w.-]+)\//)
  return m ? origin.replace('https://github.com/', `https://${m[1]}@github.com/`) : origin
}

/** Replaces the gh-pages branch with one commit, without touching the checkout. */
export function pushSite(repo: string, dist: string): void {
  const dir = mkdtempSync(join(tmpdir(), 'pages-'))
  try {
    const git = (...args: string[]) => run(repo, args, { GIT_INDEX_FILE: join(dir, 'index') }).toString().trim()
    git('--work-tree', dist, 'add', '--all', '--force', '.')
    const tree = git('write-tree')
    const commit = git('commit-tree', tree, '-m', 'Publish')
    git('push', '--force', '--quiet', pushUrl(git('remote', 'get-url', 'origin')), `${commit}:refs/heads/gh-pages`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
