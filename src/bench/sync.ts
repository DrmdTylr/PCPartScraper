// Rebuilds catalog/bench.json (T-171): TechPowerUp's free GPU API, the Blender Open Data snapshot (CC0) and the
// hand-kept tables in catalog/bench/. Run on demand (about monthly, or when new chips launch): `npm run bench:sync`.
// `npm run bench:sync -- --passmark` writes catalog/bench-passmark.json from PassMark's tables instead (T-209); nothing
// publishes that file until PassMark gives permission (docs/terms-review.md, T-213).
import { execFileSync } from 'node:child_process'
import { createReadStream, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { loadCatalog } from '../catalog/catalog.ts'
import { flattenSpecs, inScope } from '../derive/specs.ts'
import { cpuKey, gpuKey, readHandTable, type Bench } from './bench.ts'
import { parsePassmark, passmarkBench, x3dFactor, type PassmarkRow } from './passmark.ts'
import { fromBlender, fromTpu, mergeBench } from './sources.ts'

const out = new URL('../../catalog/', import.meta.url)
const hand = (name: string) => readHandTable(JSON.parse(readFileSync(new URL(`bench/${name}`, out), 'utf8')))
const cpuGaming = hand('cpu-gaming.json')
const gpuExtra = hand('gpu-gaming-extra.json')

// The in-scope chips, named as the catalogue names them (the shortest name per chip).
const named = new Map<string, Map<string, string>>([['cpu', new Map()], ['gpu', new Map()]])
for (const part of loadCatalog()) {
  if (part.category !== 'cpu' && part.category !== 'gpu') continue
  const specs = flattenSpecs(part)
  if (!inScope(part.category, part.name, specs)) continue
  let key: string | null, name: string
  if (part.category === 'cpu') [key, name] = [cpuKey(part.name), part.name.replace(/\s+(OEM\/Tray|Boxed|Tray)$/i, '')]
  else if (typeof specs.chipset === 'string') {
    key = gpuKey(specs.chipset, typeof specs.vram === 'number' ? specs.vram : null)
    name = specs.chipset.replace(/\s+\d{1,2} ?GB$/i, '') + (key.includes('|') ? ` ${key.split('|')[1]} GB` : '')
  } else continue
  if (!key) continue
  const m = named.get(part.category)!
  if (!m.has(key) || name.length < m.get(key)!.length) m.set(key, name)
}
const chips = (c: string) => [...named.get(c)!].map(([key, name]) => ({ key, name })).sort((a, b) => (a.key < b.key ? -1 : 1))
const cpuChips = chips('cpu')
const gpuChips = chips('gpu')

// TechPowerUp: one request per chip, ten seconds apart (a request a second was refused as "repeated loading" on
// 05 Dec). The free set answers a few cards per query, so ask by exact name. On a refusal, stop asking and keep the
// cards the last good run stored, so a blocked run never wipes the scores.
const previous = (() => {
  try {
    const old = JSON.parse(readFileSync(new URL('bench.json', out), 'utf8')) as Bench
    return old.gpu.filter((g) => g.gamingFrom?.name === 'TechPowerUp' && g.gaming !== null)
      .map((g) => ({ key: g.key, name: g.name, score: g.gaming, url: g.gamingFrom!.url, facts: old.gpuFacts[g.key] ?? { length: null, tdp: null, plugs: null } }))
  } catch {
    return []
  }
})()
let tpu: ReturnType<typeof fromTpu> = []
// `npm run bench:sync -- --no-tpu`: after editing only the hand-kept tables, reuse the last good run's cards
// rather than asking TechPowerUp again (T-184).
const usePassmark = process.argv.includes('--passmark')
const askTpu = !process.argv.includes('--no-tpu') && !usePassmark
if (!askTpu && !usePassmark) {
  console.log(`TechPowerUp not asked (--no-tpu); keeping the ${previous.length} cards from the last good run`)
  tpu = previous
}
for (const query of askTpu ? [...new Set(gpuChips.map((c) => c.name.replace(/\s+\d{1,2} GB$/, '')))] : []) {
  const res = await fetch(`https://www.techpowerup.com/gpu-specs/api/v1/cards?q=${encodeURIComponent(query)}`, { headers: { 'user-agent': 'Mozilla/5.0 (part price tracker)' } })
  if (!res.ok) {
    console.warn(`TechPowerUp refused (${query}: HTTP ${res.status}); keeping the ${previous.length} cards from the last good run`)
    tpu = previous
    break
  }
  tpu.push(...fromTpu(await res.json()))
  await new Promise((r) => setTimeout(r, 10_000))
}

// Blender Open Data: the daily snapshot is a zip holding one large JSON-lines file; it is streamed, not loaded.
const dir = mkdtempSync(join(tmpdir(), 'blender-'))
let blender: ReturnType<typeof fromBlender>
try {
  const res = await fetch('https://opendata.blender.org/snapshots/opendata-latest.zip')
  if (!res.ok) throw new Error(`Blender snapshot: HTTP ${res.status}`)
  writeFileSync(join(dir, 'snap.zip'), Buffer.from(await res.arrayBuffer()))
  // Git's GNU tar cannot read a zip; Windows' own bsdtar can.
  if (process.platform === 'win32') execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', 'snap.zip'], { cwd: dir })
  else execFileSync('unzip', ['-oq', 'snap.zip'], { cwd: dir })
  const file = readdirSync(dir).find((f) => f.endsWith('.jsonl'))
  if (!file) throw new Error('Blender snapshot: no .jsonl file inside')
  const rows: unknown[] = []
  for await (const line of createInterface({ input: createReadStream(join(dir, file)) })) {
    // Only runs of the current scenes can count; skipping the rest early keeps memory low.
    if (!line.includes('samples_per_minute')) continue
    const run = JSON.parse(line) as { data?: Record<string, Record<string, unknown>>[] }
    if (!Array.isArray(run.data)) continue
    // Kept slim: only the fields fromBlender reads.
    rows.push({
      data: run.data.map((d) => ({
        blender_version: { version: d.blender_version?.version }, scene: { label: d.scene?.label },
        stats: { samples_per_minute: d.stats?.samples_per_minute },
        device_info: { device_type: d.device_info?.device_type, compute_devices: d.device_info?.compute_devices },
        system_info: { devices: d.system_info?.devices },
      })),
    })
  }
  blender = fromBlender(rows)
} finally {
  rmSync(dir, { recursive: true, force: true })
}

let bench: Bench
if (usePassmark) {
  // Seven pages, five seconds apart. Their prices are not read.
  const read = async (url: string): Promise<PassmarkRow[]> => {
    await new Promise((r) => setTimeout(r, 5_000))
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (part price tracker)' } })
    if (!res.ok) throw new Error(`PassMark refused ${url}: HTTP ${res.status}; nothing written`)
    return parsePassmark(await res.text(), url)
  }
  const single = await read('https://www.cpubenchmark.net/singleThread.html')
  const multi: PassmarkRow[] = []
  for (const tier of ['high_end_cpus', 'mid_range_cpus', 'low_end_cpus']) multi.push(...await read(`https://www.cpubenchmark.net/${tier}.html`))
  const g3d: PassmarkRow[] = []
  for (const tier of ['high_end_gpus', 'mid_range_gpus', 'low_end_gpus']) g3d.push(...await read(`https://www.videocardbenchmark.net/${tier}.html`))
  const st = new Map(single.flatMap((r) => { const k = cpuKey(r.name); return k ? [[k, r.score] as const] : [] }))
  const { factor, pairs } = x3dFactor(st)
  console.log(`X3D factor ${factor} (median of ${pairs.map((p) => `${p.x3d} ${p.ratio.toFixed(3)}`).join(', ')})`)
  // TechPowerUp's card length, power draw and plugs from the last good run stay; the compatibility checks use them.
  const old = JSON.parse(readFileSync(new URL('bench.json', out), 'utf8')) as Bench
  bench = passmarkBench({ single, multi, g3d, x3d: factor, gpuWork: blender.gpu, gpuFacts: old.gpuFacts, cpuChips, gpuChips, builtAt: new Date().toISOString() }).bench
  writeFileSync(new URL('bench-passmark.json', out), `${JSON.stringify({ ...bench, x3dFactor: factor }, null, 1)}\n`)
} else {
  bench = mergeBench({ tpu, blender, cpuGaming, gpuExtra, cpuChips, gpuChips, builtAt: new Date().toISOString() })
  writeFileSync(new URL('bench.json', out), `${JSON.stringify(bench, null, 1)}\n`)
}
for (const [kind, list] of [['CPUs', bench.cpu], ['Graphics chips', bench.gpu]] as const) {
  const gaming = list.filter((c) => c.gaming !== null).length
  const work = list.filter((c) => c.work !== null).length
  console.log(`${kind}: ${list.length} in scope, ${gaming} with a gaming score, ${work} with a work score`)
  console.log(`  no gaming score: ${list.filter((c) => c.gaming === null).map((c) => c.name).join(', ') || 'none'}`)
}
