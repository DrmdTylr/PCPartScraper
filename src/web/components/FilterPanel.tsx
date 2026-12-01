import { useEffect, useRef, useState, type ReactNode } from 'react'
import { WINDOWS, type Window } from '../../derive/prices.ts'
import type { FilterDef, Query, Range } from '../facets.ts'

type Props = {
  defs: FilterDef[]; query: Query; counts: Record<string, Map<string, number>>; names: Record<string, string>
  onChange: (q: Query) => void; onClear: () => void; done?: ReactNode
}
const SHOWN = 8
const unitOf = (d: FilterDef, v: string) => (d.unit && v !== 'Unknown' ? `${v} ${d.unit}` : v)

function ordered(counts: Map<string, number>, chosen: string[]): [string, number][] {
  const all = new Map([...chosen.map((c) => [c, 0] as const), ...counts])
  return [...all].sort(([a], [b]) => (a === 'Unknown' ? 1 : b === 'Unknown' ? -1 : a.localeCompare(b, 'en', { numeric: true })))
}

/** Opens by itself when a filter in it is set, but never closes under the reader. */
function Group({ label, active, startOpen = false, children }: { label: string; active: boolean; startOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen || active)
  useEffect(() => {
    if (active) setOpen(true)
  }, [active])
  return <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}><summary>{label}</summary>{children}</details>
}

function Choice({ def, query, counts, names, onChange }: { def: FilterDef } & Pick<Props, 'query' | 'names' | 'onChange'> & { counts: Map<string, number> }) {
  const [all, setAll] = useState(false)
  const [search, setSearch] = useState('')
  const chosen = query.choices[def.key] ?? []
  const options = ordered(counts, chosen)
  const text = (v: string) => names[`${def.key}:${v}`] ?? unitOf(def, v)
  const found = search ? options.filter(([v]) => text(v).toLowerCase().includes(search.toLowerCase())) : options
  const shown = all || search ? found : found.filter(([v], i) => i < SHOWN || chosen.includes(v))
  const toggle = (v: string) => {
    const next = chosen.includes(v) ? chosen.filter((c) => c !== v) : [...chosen, v]
    const { [def.key]: _old, ...rest } = query.choices
    onChange({ ...query, page: 1, choices: next.length ? { ...rest, [def.key]: next } : rest })
  }
  return (
    <fieldset>
      <legend className={chosen.length ? '' : 'sr'}>{def.label}{chosen.length ? `: ${chosen.length} chosen` : ''}</legend>
      {options.length > SHOWN && <input type="search" aria-label={`Search ${def.label}`} placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />}
      <div>
        {shown.map(([v, n]) => (
          <label className="check" key={v}>
            <input type="checkbox" checked={chosen.includes(v)} onChange={() => toggle(v)} />
            {text(v)} <span className="num">{n}</span>
          </label>
        ))}
      </div>
      {!search && found.length > SHOWN && <button type="button" className="plain" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${found.length}`}</button>}
    </fieldset>
  )
}

const asText = (r: Range | undefined): [string, string] => [String(r?.[0] ?? ''), String(r?.[1] ?? '')]
/** null for no limit, undefined while the text is not a number yet. */
const asNumber = (s: string): number | null | undefined => (s.trim() === '' ? null : /^\d+(\.\d*)?$/.test(s.trim()) ? Number(s) : undefined)

function RangeFilter({ label, unit, value, onChange }: { label: string; unit?: string | undefined; value: Range | undefined; onChange: (r: Range | null) => void }) {
  const [text, setText] = useState(asText(value))
  const sent = useRef(JSON.stringify(value ?? null))
  // Take outside changes (clear, back, a link), but not echoes of what was typed.
  const incoming = JSON.stringify(value ?? null)
  useEffect(() => {
    if (incoming === sent.current) return
    sent.current = incoming
    setText(asText(value))
  }, [incoming])

  const [min, max] = text.map(asNumber) as [number | null | undefined, number | null | undefined]
  const backwards = typeof min === 'number' && typeof max === 'number' && min > max
  const type = (i: 0 | 1, s: string) => {
    const next: [string, string] = i ? [text[0], s] : [s, text[1]]
    setText(next)
    const [a, b] = next.map(asNumber) as [number | null | undefined, number | null | undefined]
    if (a === undefined || b === undefined || (a !== null && b !== null && a > b)) return
    const range: Range | null = a === null && b === null ? null : [a, b]
    sent.current = JSON.stringify(range)
    onChange(range)
  }
  return (
    <fieldset>
      <legend className="sr">{label}</legend>
      <div className="range">
        {(['From', 'To'] as const).map((name, i) => (
          <label key={name}>{name}{unit ? ` (${unit})` : ''}
            <input type="text" inputMode="decimal" autoComplete="off" value={text[i]} aria-invalid={backwards || (i ? max : min) === undefined} onChange={(e) => type(i as 0 | 1, e.target.value)} />
          </label>
        ))}
      </div>
      {backwards && <p className="small rise" role="status">From is more than To</p>}
    </fieldset>
  )
}

export function FilterPanel({ defs, query, counts, names, onChange, onClear, done }: Props) {
  const [within, setWithin] = useState<Window>(query.drop?.[0] ?? '7d')
  useEffect(() => {
    if (query.drop) setWithin(query.drop[0])
  }, [query.drop])
  const setRange = (key: string) => (r: Range | null) => {
    const { [key]: _old, ...rest } = query.ranges
    onChange({ ...query, page: 1, ranges: r ? { ...rest, [key]: r } : rest })
  }
  const flag = (key: 'stock' | 'low', label: string) => (
    <label className="check"><input type="checkbox" checked={query[key]} onChange={(e) => onChange({ ...query, page: 1, [key]: e.target.checked })} />{label}</label>
  )
  const group = (d: FilterDef, startOpen: boolean) => {
    const active = !!query.choices[d.key]?.length || !!query.ranges[d.key]
    const options = counts[d.key]
    // Nothing to choose between: every part shows the same unknown.
    if (d.kind === 'choice' && !active && (!options || [...options.keys()].every((k) => k === 'Unknown'))) return null
    return (
      <Group key={d.key} label={d.label} active={active} startOpen={startOpen}>
        {d.kind === 'choice'
          ? <Choice def={d} query={query} counts={options ?? new Map()} names={names} onChange={onChange} />
          : <RangeFilter label={d.label} unit={d.unit} value={query.ranges[d.key]} onChange={setRange(d.key)} />}
      </Group>
    )
  }
  return (
    <section className="filters" aria-label="Filters">
      <div className="row">
        <h2>Filters</h2>
        <button type="button" className="plain" onClick={onClear}>Clear all</button>
        {done}
      </div>
      <Group label="Price" active={!!query.ranges.price} startOpen><RangeFilter label="Price" unit="€" value={query.ranges.price} onChange={setRange('price')} /></Group>
      <fieldset>
        <legend className="sr">Availability</legend>
        {flag('stock', 'In stock only')}
        {flag('low', 'At its lowest since tracking began')}
      </fieldset>
      <Group label="Dropped by" active={!!query.drop}>
        <fieldset>
          <legend className="sr">Dropped by</legend>
          <div className="range">
            <label>At least (%)
              <input type="number" min="0" max="99" step="1" value={query.drop?.[1] ?? ''} onChange={(e) => {
                const n = Math.round(Number(e.target.value))
                onChange({ ...query, page: 1, drop: e.target.value === '' || !(n >= 0 && n <= 99) ? null : [within, n] })
              }} />
            </label>
            <label>Within
              <select value={within} onChange={(e) => {
                const w = e.target.value as Window
                setWithin(w)
                if (query.drop) onChange({ ...query, page: 1, drop: [w, query.drop[1]] })
              }}>
                {(Object.keys(WINDOWS) as Window[]).map((w) => <option key={w} value={w}>{w === '24h' ? '24 hours' : `${WINDOWS[w]} days`}</option>)}
              </select>
            </label>
          </div>
        </fieldset>
      </Group>
      {group({ key: 'shop', label: 'Shop', kind: 'choice' }, true)}
      {group({ key: 'country', label: 'Shop country', kind: 'choice' }, false)}
      {group({ key: 'brand', label: 'Brand', kind: 'choice' }, true)}
      {defs.map((d, i) => group(d, i < 3))}
    </section>
  )
}
