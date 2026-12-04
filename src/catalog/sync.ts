// Rebuilds catalog/ from the OpenDB commit pinned in catalog/lock.json.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CATEGORIES, type Category } from '../shared/types.ts'
import { isRecent, toPart } from './catalog.ts'

const FOLDERS: Record<Category, string> = {
  cpu: 'CPU', motherboard: 'Motherboard', ram: 'RAM', storage: 'Storage', gpu: 'GPU', psu: 'PSU', cooler: 'CPUCooler', case: 'PCCase',
}
const out = new URL('../../catalog/', import.meta.url)
const { commit } = JSON.parse(readFileSync(new URL('lock.json', out), 'utf8')) as { commit: string }
if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('lock.json needs a full commit hash')

const dir = mkdtempSync(join(tmpdir(), 'opendb-'))
try {
  const res = await fetch(`https://codeload.github.com/buildcores/buildcores-open-db/tar.gz/${commit}`)
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`)
  writeFileSync(join(dir, 'db.tgz'), Buffer.from(await res.arrayBuffer()))
  execFileSync('tar', ['-xzf', 'db.tgz', '--strip-components=1'], { cwd: dir })

  const report = ['# Catalogue coverage', '', `OpenDB commit ${commit}. Share of parts with each spec filled in.`, '']
  for (const category of CATEGORIES) {
    const folder = join(dir, 'open-db', FOLDERS[category])
    const all = readdirSync(folder).filter((f) => f.endsWith('.json')).sort()
      .map((f) => JSON.parse(readFileSync(join(folder, f), 'utf8')) as unknown)
    const parts = all.filter((r) => isRecent(category, r)).map((r) => toPart(category, r)).filter((p) => p.id && p.name)
    if (parts.length < 50) throw new Error(`${category}: only ${parts.length} parts, has OpenDB changed shape?`)
    writeFileSync(new URL(`${category}.json`, out), `[\n${parts.map((p) => JSON.stringify(p)).join(',\n')}\n]\n`)

    const filled = new Map<string, number>()
    for (const p of parts) {
      for (const [k, v] of Object.entries(p.specs)) {
        if (v !== null && v !== '' && !(Array.isArray(v) && !v.length)) filled.set(k, (filled.get(k) ?? 0) + 1)
      }
    }
    report.push(`## ${category}: ${parts.length} of ${all.length} parts`, '')
    for (const [k, n] of [...filled].sort((a, b) => b[1] - a[1])) report.push(`- ${k}: ${Math.round((100 * n) / parts.length)}%`)
    report.push('')
    console.log(category, parts.length, 'of', all.length)
  }
  writeFileSync(new URL('COVERAGE.md', out), report.join('\n'))
} finally {
  rmSync(dir, { recursive: true, force: true })
}
