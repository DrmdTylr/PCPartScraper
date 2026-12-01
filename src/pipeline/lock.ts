import { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'

function alive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}

const HOUR = 3_600_000

/** Dead owner, or so old that the pid has probably been reused. An empty file is one being created. */
function stale(file: string): boolean {
  const age = Date.now() - statSync(file).mtimeMs
  const owner = readFileSync(file, 'utf8')
  return age > 3 * HOUR || (owner ? !alive(Number(owner)) : age > 60_000)
}

/** Returns a release function, or null if another live process holds the lock. */
export function lock(file: string): (() => void) | null {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(file, String(process.pid), { flag: 'wx' })
      return () => rmSync(file, { force: true })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      if (!stale(file)) return null
      rmSync(file, { force: true })
    }
  }
  return null
}
