import { useState } from 'react'
import { WINDOWS, type Window } from '../../derive/prices.ts'
import type { FilterDef, Query, Range } from '../facets.ts'

type Props = {
  defs: FilterDef[]; query: Query; counts: Record<string, Map<string, number>>; names: Record<string, string>
  open: boolean; onClose: () => void; onChange: (q: Query) => void; onClear: () => void; showing: number
}
const SHOWN = 8
const unitOf = (d: FilterDef, v: string) => (d.unit && v !== 'Unknown' ? `${v} ${d.unit}` : v)

function ordered(counts: Map<string, number>, chosen: string[]): [string, number][] {
  const all = new Map([...chosen.map((c) => [c, 0] as const), ...counts])
  return [...all].sort(([a], [b]) => (a === 'Unknown' ? 1 : b === 'Unknown' ? -1 : a.localeCompare(b, 'en', { numeric: true })))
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

function RangeFilter({ label, unit, value, onChange }: { label: string; unit?: string | undefined; value: Range | undefined; onChange: (r: Range | null) => void }) {
  const set = (i: 0 | 1, text: string) => {
    const next: Range = [...(value ?? [null, null])] as Range
    const n = Number(text)
    next[i] = text === '' || !Number.isFinite(n) || n < 0 ? null : n
    onChange(next[0] === null && next[1] === null ? null : next)
  }
  return (
    <fieldset>
      <legend className="sr">{label}</legend>
      <div className="range">
        {([['From', 0], ['To', 1]] as const).map(([name, i]) => (
          <label key={name}>{name}{unit ? ` (${unit})` : ''}
            <input type="number" min="0" step="any" inputMode="decimal" value={value?.[i] ?? ''} onChange={(e) => set(i, e.target.value)} />
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function FilterPanel({ defs, query, counts, names, open, onClose, onChange, onClear, showing }: Props) {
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
      <details key={d.key} open={startOpen || active}>
        <summary>{d.label}</summary>
        {d.kind === 'choice'
          ? <Choice def={d} query={query} counts={options ?? new Map()} names={names} onChange={onChange} />
          : <RangeFilter label={d.label} unit={d.unit} value={query.ranges[d.key]} onChange={setRange(d.key)} />}
      </details>
    )
  }
  const [window, pct] = query.drop ?? ['7d' as Window, 0]
  return (
    <section className={open ? 'filters open' : 'filters'} aria-label="Filters" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="row">
        <h2>Filters</h2>
        <button type="button" className="plain" onClick={onClear}>Clear all</button>
        <button type="button" className="primary filter-toggle" onClick={onClose}>Show {showing} parts</button>
      </div>
      <details open><summary>Price</summary><RangeFilter label="Price" unit="€" value={query.ranges.price} onChange={setRange('price')} /></details>
      <div>
        {flag('stock', 'In stock only')}
        {flag('low', 'At its lowest since tracking began')}
      </div>
      <details open={!!query.drop}>
        <summary>Dropped by</summary>
        <div className="range">
          <label>At least (%)
            <input type="number" min="0" max="99" value={query.drop ? pct : ''} onChange={(e) => {
              const n = Math.round(Number(e.target.value))
              onChange({ ...query, page: 1, drop: e.target.value === '' || !(n >= 0 && n <= 99) ? null : [window, n] })
            }} />
          </label>
          <label>Within
            <select value={window} onChange={(e) => onChange({ ...query, page: 1, drop: [e.target.value as Window, pct] })}>
              {(Object.keys(WINDOWS) as Window[]).map((w) => <option key={w} value={w}>{w === '24h' ? '24 hours' : `${WINDOWS[w]} days`}</option>)}
            </select>
          </label>
        </div>
      </details>
      {group({ key: 'shop', label: 'Shop', kind: 'choice' }, true)}
      {group({ key: 'country', label: 'Shop country', kind: 'choice' }, false)}
      {group({ key: 'brand', label: 'Brand', kind: 'choice' }, true)}
      {defs.map((d, i) => group(d, i < 3))}
    </section>
  )
}
