// Reading the benchmark sources and merging them into one Bench (T-171). No network here: sync.ts fetches.
import { gpuChip } from '../derive/specs.ts'
import { cpuKey, gpuKey, type Bench, type ChipScore, type HandEntry, type Source } from './bench.ts'

type TpuCard = { key: string; name: string; score: number | null; facts: Bench['gpuFacts'][string]; url: string }
type Rec = Record<string, unknown>
const rec = (v: unknown): Rec => (v && typeof v === 'object' ? (v as Rec) : {})
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Desktop cards from one TechPowerUp API answer. The free set withholds some records; those entries are skipped. */
export function fromTpu(json: unknown): TpuCard[] {
  const results = rec(json).results
  if (!Array.isArray(results)) return []
  return results.map(rec).filter((r) => typeof r.name === 'string' && r.mobile === false && r.workstation === false && r.igp === false)
    .map((r) => {
      const mem = num(r.memSize)
      return {
        key: gpuKey(r.name as string, mem ? Math.round(mem / 1024) : null), name: r.name as string,
        score: num(rec(r.relativePerformance).score), url: typeof r.url === 'string' ? r.url : 'https://www.techpowerup.com/gpu-specs/',
        facts: { length: num(r.length), tdp: num(r.tdp), plugs: typeof r.powerPlugs === 'string' ? r.powerPlugs : null },
      }
    })
}

const SCENES = ['monster', 'junkshop', 'classroom']
const GPU_BACKENDS = new Set(['OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'])
const newer = (a: string, b: string) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return false
}
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

/**
 * Blender Open Data runs: a run's score is its samples per minute summed over the three current scenes (as the
 * Blender site ranks devices). Per device, the newest Blender version with at least `min` runs counts, the median
 * run of the best backend there (OptiX usually beats CUDA). Multi-GPU runs and older scenes are skipped.
 */
export function fromBlender(rows: Iterable<unknown>, min = 5): { cpu: Map<string, number>; gpu: Map<string, number> } {
  // kind|key → version → backend → run scores
  const runs = new Map<string, Map<string, Map<string, number[]>>>()
  for (const row of rows) {
    const data = rec(row).data
    if (!Array.isArray(data)) continue
    const sums = new Map<string, { kind: string; key: string; version: string; backend: string; total: number; scenes: Set<string> }>()
    for (const d of data.map(rec)) {
      const spm = num(rec(d.stats).samples_per_minute)
      const scene = rec(d.scene).label
      const version = rec(d.blender_version).version
      const info = rec(d.device_info)
      const backend = info.device_type
      if (spm === null || typeof scene !== 'string' || !SCENES.includes(scene) || typeof version !== 'string' || typeof backend !== 'string') continue
      let kind: string, key: string | null
      if (backend === 'CPU') {
        const cpu = (rec(d.system_info).devices as unknown[] | undefined)?.map(rec).find((x) => x.type === 'CPU')
        ;[kind, key] = ['cpu', typeof cpu?.name === 'string' ? cpuKey(cpu.name) : null]
      } else if (GPU_BACKENDS.has(backend)) {
        const devices = Array.isArray(info.compute_devices) ? info.compute_devices.map(rec) : []
        const chip = devices.length === 1 && typeof devices[0]!.name === 'string' ? gpuChip(devices[0]!.name) : null
        ;[kind, key] = ['gpu', chip ? gpuKey(chip.chipset, null).split('|')[0]! : null]
      } else continue
      if (!key) continue
      const id = `${kind}|${key}|${version}|${backend}`
      const s = sums.get(id) ?? { kind, key, version, backend, total: 0, scenes: new Set<string>() }
      s.total += spm
      s.scenes.add(scene)
      sums.set(id, s)
    }
    for (const s of sums.values()) {
      if (s.scenes.size !== SCENES.length) continue
      const byVersion = runs.get(`${s.kind}|${s.key}`) ?? new Map<string, Map<string, number[]>>()
      const byBackend = byVersion.get(s.version) ?? new Map<string, number[]>()
      byBackend.set(s.backend, [...(byBackend.get(s.backend) ?? []), s.total])
      byVersion.set(s.version, byBackend)
      runs.set(`${s.kind}|${s.key}`, byVersion)
    }
  }
  const out = { cpu: new Map<string, number>(), gpu: new Map<string, number>() }
  for (const [id, byVersion] of runs) {
    const [kind, key] = id.split('|') as ['cpu' | 'gpu', string]
    let best: { version: string; score: number } | null = null
    for (const [version, byBackend] of byVersion) {
      const scores = [...byBackend.values()].filter((r) => r.length >= min).map(median)
      if (scores.length && (!best || newer(version, best.version))) best = { version, score: Math.max(...scores) }
    }
    if (best) out[kind].set(key, Math.round(best.score * 10) / 10)
  }
  return out
}

const BLENDER: Source = { name: 'Blender Open Data', url: 'https://opendata.blender.org/' }
const handSource = (e: HandEntry): Source => ({ name: e.source, url: e.url, date: e.date })
/** Each chip as a share of the best in-scope chip, best = 100, to one decimal. */
export const scaled = (raw: Map<string, number>, keys: string[]) => {
  const plain = (k: string) => k.split('|')[0]!
  const top = Math.max(0, ...keys.map((k) => raw.get(plain(k)) ?? 0))
  return (k: string) => {
    const v = raw.get(plain(k))
    return v === undefined || !top ? null : Math.round((1000 * v) / top) / 10
  }
}

/**
 * One Bench for the in-scope chips. Gaming: TechPowerUp's API, else the hand-kept tables. Work: Blender, scaled so
 * the best in-scope chip of its kind is 100. A chip no source has gets null scores.
 */
export function mergeBench(o: {
  tpu: TpuCard[]; blender: ReturnType<typeof fromBlender>; cpuGaming: HandEntry[]; gpuExtra: HandEntry[]
  cpuChips: { key: string; name: string }[]; gpuChips: { key: string; name: string }[]; builtAt: string
}): Bench {
  const cpuWork = scaled(o.blender.cpu, o.cpuChips.map((c) => c.key))
  const gpuWork = scaled(o.blender.gpu, o.gpuChips.map((c) => c.key))
  const cpuHand = new Map(o.cpuGaming.flatMap((e) => { const k = cpuKey(e.name); return k ? [[k, e] as const] : [] }))
  const gpuHand = new Map(o.gpuExtra.map((e) => [gpuKey(e.name, e.vram ?? null), e] as const))
  const find = <T>(m: Map<string, T>, k: string) => m.get(k) ?? m.get(k.split('|')[0]!)
  const tpu = new Map(o.tpu.filter((c) => c.score !== null).map((c) => [c.key, c] as const))
  const cpu: ChipScore[] = o.cpuChips.map(({ key, name }) => {
    const hand = cpuHand.get(key)
    const work = cpuWork(key)
    return { key, name, gaming: hand?.score ?? null, gamingFrom: hand ? handSource(hand) : null, work, workFrom: work === null ? null : BLENDER }
  })
  const gpu: ChipScore[] = o.gpuChips.map(({ key, name }) => {
    const api = find(tpu, key)
    const hand = api ? undefined : find(gpuHand, key)
    const work = gpuWork(key)
    return {
      key, name,
      gaming: api?.score ?? hand?.score ?? null,
      gamingFrom: api ? { name: 'TechPowerUp', url: api.url } : hand ? handSource(hand) : null,
      work, workFrom: work === null ? null : BLENDER,
    }
  })
  const gpuFacts: Bench['gpuFacts'] = {}
  for (const c of o.tpu) gpuFacts[c.key] = c.facts
  return { builtAt: o.builtAt, cpu, gpu, gpuFacts }
}
