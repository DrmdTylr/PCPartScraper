// CPU and graphics card scores (T-170): their shape, the hand-kept tables, and how a part finds its chip's scores.

export type Source = { name: string; url: string; date?: string }
/** key: cpuKey/gpuKey. gaming/work: null when no source has it, never 0. */
export type ChipScore = { key: string; name: string; gaming: number | null; work: number | null; gamingFrom: Source | null; workFrom: Source | null }
/** gpuFacts: TechPowerUp's length (mm), TDP (W) and power plugs per gpuKey, used where a card's own specs lack them. */
export type Bench = {
  builtAt: string
  cpu: ChipScore[]
  gpu: ChipScore[]
  gpuFacts: Record<string, { length: number | null; tdp: number | null; plugs: string | null }>
}
/** One typed-in score, with the review it came from. vram: for chips sold in two memory sizes. */
export type HandEntry = { name: string; score: number; source: string; url: string; date: string; vram?: number; note?: string }

const CPU_MODEL = /\b(ryzen (?:threadripper|[3579])|core (?:ultra [3579]|i[3579]|[3579])|athlon|pentium(?: gold)?|celeron)(?: (pro))? ?-?([a-z]?\d{3,5}[a-z0-9]*)\b/i

/** "AMD Ryzen 7 9800X3D" → "ryzen 7 9800x3d"; "Intel Core i5-14600K" → "core i5 14600k". null when no model is named. */
export function cpuKey(name: string): string | null {
  const m = name.match(CPU_MODEL)
  return m ? `${m[1]!.toLowerCase().replace(/\s+/g, ' ')}${m[2] ? ' pro' : ''} ${m[3]!.toLowerCase()}` : null
}

/** Chips sold in two memory sizes that perform differently; their keys carry the size. */
export const TWO_SIZES = new Set(['rtx 5060 ti', 'rtx 4060 ti', 'rtx 3060', 'rx 9060 xt', 'arc a770'])

/** "GeForce RTX 4070" → "rtx 4070"; "Radeon RX 9060 XT 16 GB" → "rx 9060 xt|16". */
export function gpuKey(chipset: string, vram: number | null): string {
  const size = chipset.match(/\b(\d{1,2}) ?GB\b/i)
  const chip = chipset.toLowerCase().replace(/\b\d{1,2} ?gb\b/g, '').replace(/\b(nvidia|geforce|amd|radeon|intel)\b/g, '').replace(/\s+/g, ' ').trim()
  const gb = vram ?? (size ? Number(size[1]) : null)
  return TWO_SIZES.has(chip) && gb ? `${chip}|${gb}` : chip
}

/** A part's chip scores: graphics cards by chipset and memory size (then chipset alone), CPUs by model. */
export function benchFor(bench: Bench, p: { category: string; name: string; specs: Record<string, unknown> }): ChipScore | null {
  if (p.category === 'cpu') {
    const key = cpuKey(p.name)
    return key ? bench.cpu.find((c) => c.key === key) ?? null : null
  }
  if (p.category !== 'gpu' || typeof p.specs.chipset !== 'string') return null
  const vram = typeof p.specs.vram === 'number' ? p.specs.vram : null
  const sized = gpuKey(p.specs.chipset, vram)
  const plain = sized.split('|')[0]!
  return bench.gpu.find((g) => g.key === sized) ?? bench.gpu.find((g) => g.key === plain) ?? null
}

/** A hand-kept table, checked: every entry needs a name, a numeric score, its source, a link and a date. */
export function readHandTable(json: unknown): HandEntry[] {
  if (!Array.isArray(json)) throw new Error('a hand-kept table must be a list')
  return json.map((e: Record<string, unknown>, i) => {
    const at = `entry ${i + 1} (${String(e?.name)})`
    if (typeof e?.name !== 'string' || !e.name) throw new Error(`${at}: name missing`)
    if (typeof e.score !== 'number' || !(e.score > 0)) throw new Error(`${at}: score must be a positive number`)
    if (typeof e.source !== 'string' || !e.source) throw new Error(`${at}: source missing`)
    if (typeof e.url !== 'string' || !/^https:\/\//.test(e.url)) throw new Error(`${at}: url missing or not https`)
    if (typeof e.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) throw new Error(`${at}: date must be YYYY-MM-DD`)
    return {
      name: e.name, score: e.score, source: e.source, url: e.url, date: e.date,
      ...(typeof e.vram === 'number' ? { vram: e.vram } : {}), ...(typeof e.note === 'string' ? { note: e.note } : {}),
    }
  })
}
