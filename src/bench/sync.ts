// Rebuilds catalog/bench.json (T-171, T-210): scores from PassMark (with PassMark's permission, T-213), graphics work
// from the Blender Open Data snapshot (CC0), and TechPowerUp's card length, power draw and plugs for the compatibility
// checks. Run on demand (about monthly, or when new chips launch): `npm run bench:sync`. `-- --no-tpu` keeps the card
// facts of the last run instead of asking TechPowerUp again.
import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { loadCatalog } from '../catalog/catalog.ts'
import { flattenSpecs, inScope } from '../derive/specs.ts'
import { cpuKey, gpuKey, type Bench } from './bench.ts'
import { blend, fitBlend, g3dLookup, parsePassmark, passmarkBench, rdna4Factor, x3dFactor, type PassmarkRow } from './passmark.ts'
import { fromBlender, fromTpu } from './sources.ts'

const out = new URL('../../catalog/', import.meta.url)
const benchFile = new URL('bench.json', out)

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

// TechPowerUp, for card facts only: one request per chip, ten seconds apart (a request a second was refused as
// "repeated loading" on 05 Dec). On a refusal, stop asking and keep the facts the last run stored.
const oldFacts: Bench['gpuFacts'] = existsSync(benchFile) ? (JSON.parse(readFileSync(benchFile, 'utf8')) as Bench).gpuFacts : {}
const gpuFacts: Bench['gpuFacts'] = { ...oldFacts }
if (process.argv.includes('--no-tpu')) console.log(`TechPowerUp not asked (--no-tpu); keeping the card facts of ${Object.keys(oldFacts).length} chips`)
else {
  for (const query of [...new Set(gpuChips.map((c) => c.name.replace(/\s+\d{1,2} GB$/, '')))]) {
    const res = await fetch(`https://www.techpowerup.com/gpu-specs/api/v1/cards?q=${encodeURIComponent(query)}`, { headers: { 'user-agent': 'Mozilla/5.0 (part price tracker)' } })
    if (!res.ok) {
      console.warn(`TechPowerUp refused (${query}: HTTP ${res.status}); keeping the last run's card facts for the rest`)
      break
    }
    for (const card of fromTpu(await res.json())) gpuFacts[card.key] = card.facts
    await new Promise((r) => setTimeout(r, 10_000))
  }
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

// PassMark: seven pages, five seconds apart. Their prices are not read.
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

const keyed = (rows: PassmarkRow[]) => {
  const m = new Map<string, number>()
  for (const r of rows) { const k = cpuKey(r.name); if (k && !m.has(k)) m.set(k, r.score) }
  return m
}
const st = keyed(single), mt = keyed(multi)
const fit = fitBlend(st, mt)
console.log(`CPU gaming: single-thread × (CPU Mark ÷ single-thread, at most ${fit.cap})^${fit.w} (fitted to ${fit.chips} review scores, typical miss ${fit.spread}%)`)
const x3d = x3dFactor(new Map([...st].flatMap(([k, s]) => { const m = mt.get(k); return m ? [[k, blend(s, m, fit.w, fit.cap)] as const] : [] })))
console.log(`X3D factor ${x3d.factor} (median of ${x3d.pairs.map((p) => `${p.x3d} ${p.ratio.toFixed(3)}`).join(', ')})`)
const look = g3dLookup(g3d)
const rdna4 = rdna4Factor((k) => look(k)?.score)
console.log(`RX 9000 factor ${rdna4.factor} (median of ${rdna4.cards.map((c) => `${c.key} ${c.ratio.toFixed(3)}`).join(', ')})`)

const bench = passmarkBench({
  single, multi, g3d, x3d: x3d.factor, w: fit.w, cap: fit.cap, rdna4: rdna4.factor, gpuWork: blender.gpu, gpuFacts, cpuChips, gpuChips, builtAt: new Date().toISOString(),
}).bench
writeFileSync(benchFile, `${JSON.stringify(bench, null, 1)}
`)
for (const [kind, list] of [['CPUs', bench.cpu], ['Graphics chips', bench.gpu]] as const) {
  const gaming = list.filter((c) => c.gaming !== null).length
  const work = list.filter((c) => c.work !== null).length
  console.log(`${kind}: ${list.length} in scope, ${gaming} with a gaming score, ${work} with a work score`)
  console.log(`  no gaming score: ${list.filter((c) => c.gaming === null).map((c) => c.name).join(', ') || 'none'}`)
}
