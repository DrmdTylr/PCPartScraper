import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { WINDOWS, type Window } from '../../derive/prices.ts'
import type { FilterDef, Query, Range } from '../facets.ts'
import { formatEuro } from './bits.tsx'

type Props = {
  defs: FilterDef[]; query: Query; counts: Record<string, Map<string, number>>; names: Record<string, string>
  /** Lowest and highest value of each range filter across the category, for the sliders. */
  bounds: Record<string, [number, number]>
  onChange: (q: Query) => void; onClear: () => void; done?: ReactNode
}
/** Options shown before "Show all". */
const SHOWN = 8
/** Memory slots are drawn as this many bars, whatever the boards on the page have. */
const SLOT_BARS: [number, number] = [1, 16]

const icon = (d: ReactNode, size = 16) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)
export const SLIDERS = icon(<><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></>, 18)
const COLLAPSE = icon(<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />, 14)
const EXPAND = icon(<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />, 14)
const HELP = icon(<><circle cx="12" cy="12" r="10" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></>)
const CHEVRON = icon(<path d="m18 15-6-6-6 6" />, 18)
const CHECK = icon(<path d="M20 6 9 17l-5-5" />, 14)
const CLOSE = icon(<path d="M18 6 6 18M6 6l12 12" />, 20)
const SEARCH = icon(<><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></>)

/** The makers' own logos (supplied by the owner), with a copy for dark mode whose black lettering is light. */
const LOGOS = import.meta.glob<string>('../logos/*.png', { eager: true, import: 'default' })
const logo = (file: string) => (
  <span className="mark logo">
    <img className="logo-light" src={LOGOS[`../logos/${file}.png`]} alt="" />
    <img className="logo-dark" src={LOGOS[`../logos/${file}-dark.png`]} alt="" />
  </span>
)
/** Makers shown as their logo on a large button; others show their name plainly. */
const MARKS: Record<string, ReactNode> = {
  AMD: logo('amd'), Intel: logo('intel'), NVIDIA: logo('nvidia'), ASUS: logo('asus'), Gigabyte: logo('gigabyte'),
  MSI: logo('msi'), ASRock: logo('asrock'), Palit: logo('palit'),
  // SPL tiers, coloured from best to worst.
  ...Object.fromEntries(['A', 'B', 'C', 'D', 'E', 'F'].map((t) => [t, <span className={`tier-badge tier-bg-${t}`}>{t}</span>])),
}
/** Swatch colours; RGB is a colour wheel. Anything else is grey. */
const SWATCH: Record<string, string> = {
  Black: '#000', Grey: '#808080', White: '#fff', Silver: '#c0c0c0', Red: '#d22', Gold: '#d4a72c', Orange: '#f08020', Yellow: '#f2d000',
  Green: '#2a9d40', Blue: '#2563eb', Purple: '#8b3fd1', Brown: '#7a4a2a', Pink: '#f06aa8',
  RGB: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)',
}

/** A titled part of the panel that can be folded away, with a note on what it means. */
export function Section({ id, title, help, open, onToggle, children }: { id: string; title: string; help?: string | undefined; open: boolean; onToggle: () => void; children: ReactNode }) {
  const [helpOpen, setHelpOpen] = useState(false)
  const body = useId()
  return (
    <div className="section" data-section={id}>
      <div className="section-head">
        <h3 onClick={onToggle}>{title}</h3>
        {help && (
          <button type="button" className="icon" aria-label={`About ${title}`} aria-expanded={helpOpen} onClick={() => setHelpOpen(!helpOpen)}>{HELP}</button>
        )}
        <button type="button" className={`icon chevron${open ? '' : ' closed'}`} aria-label={`${open ? 'Hide' : 'Show'} ${title}`} aria-expanded={open} aria-controls={body} onClick={onToggle}>{CHEVRON}</button>
      </div>
      {helpOpen && <p className="help small" role="note">{help}</p>}
      <div id={body} hidden={!open}>{children}</div>
    </div>
  )
}

/** Every option, searchable, in a window over the page. */
function AllOptions({ def, options, chosen, text, onToggle, onClose }: {
  def: FilterDef; options: [string, number][]; chosen: string[]; text: (v: string) => string; onToggle: (v: string) => void; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [search, setSearch] = useState('')
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  const found = search ? options.filter(([v]) => text(v).toLowerCase().includes(search.toLowerCase())) : options
  return (
    <dialog ref={dialog} className="options" aria-label={def.label} onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
      <div className="options-head">
        <h2>{def.label}</h2>
        <button type="button" className="icon" aria-label="Close" onClick={() => dialog.current?.close()}>{CLOSE}</button>
      </div>
      <label className="searchbox">
        {SEARCH}
        <input type="search" aria-label={`Search ${def.label}`} placeholder={`Search ${def.label}...`} value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <div className="options-list">
        {found.map(([v, n]) => (
          <label className="check" key={v}>
            <input type="checkbox" checked={chosen.includes(v)} disabled={n === 0 && !chosen.includes(v)} onChange={() => onToggle(v)} />
            {text(v)} <span className="num">{n}</span>
          </label>
        ))}
        {!found.length && <p className="small muted">Nothing matches.</p>}
      </div>
    </dialog>
  )
}

/** A filter's own options in their set order, with those no part has; otherwise the values present, by name. */
function ordered(def: FilterDef, counts: Map<string, number>, chosen: string[]): [string, number][] {
  if (def.options) return def.options.map((o) => [o, counts.get(o) ?? 0])
  const all = new Map([...chosen.map((c) => [c, 0] as const), ...counts])
  return [...all].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
}

function Choice({ def, query, counts, names, onChange }: { def: FilterDef } & Pick<Props, 'query' | 'names' | 'onChange'> & { counts: Map<string, number> }) {
  const [all, setAll] = useState(false)
  const chosen = query.choices[def.key] ?? []
  const options = ordered(def, counts, chosen)
  const text = (v: string) => names[`${def.key}:${v}`] ?? v
  const toggle = (v: string) => {
    const next = chosen.includes(v) ? chosen.filter((c) => c !== v) : [...chosen, v]
    const { [def.key]: _old, ...rest } = query.choices
    onChange({ ...query, page: 1, choices: next.length ? { ...rest, [def.key]: next } : rest })
  }
  // Folded: the first few options that have parts, and anything chosen.
  const present = options.filter(([v, n]) => n > 0 || chosen.includes(v))
  const some = def.order === 'popular' ? [...present].sort((a, b) => b[1] - a[1]) : present
  const byName = def.order === 'popular' || def.display === 'tiles' ? [...options].sort(([a], [b]) => a.localeCompare(b, 'en')) : options
  const shown = some.filter(([v], i) => i < SHOWN || chosen.includes(v))

  if (def.display === 'tiles' || def.display === 'swatches') {
    const limit = def.tiles ?? some.length
    const tiled = some.filter(([v], i) => i < limit || chosen.includes(v))
    return (
      <div>
        <div className={def.display} role="group" aria-label={def.label}>
          {tiled.map(([v, n]) => (
            <button type="button" key={v} className={def.display === 'tiles' ? 'tile' : 'swatch'} aria-pressed={chosen.includes(v)} aria-label={text(v)} onClick={() => toggle(v)}>
              {def.display === 'tiles' ? (MARKS[v] ?? <span className="mark">{text(v)}</span>)
                : <><span className="dot" style={{ background: SWATCH[v] ?? '#888' }} />{text(v)}</>}
              <span className="count num">{n}</span>
            </button>
          ))}
        </div>
        {options.length > tiled.length && <button type="button" className="show-all" onClick={() => setAll(true)}>Show all</button>}
        {all && <AllOptions def={def} options={byName} chosen={chosen} text={text} onToggle={toggle} onClose={() => setAll(false)} />}
      </div>
    )
  }
  return (
    <fieldset>
      <legend className="sr">{def.label}</legend>
      <div className="option-rows">
        {shown.map(([v, n]) => (
          <label className="check" key={v}>
            <input type="checkbox" checked={chosen.includes(v)} onChange={() => toggle(v)} />
            {text(v)} <span className="num">{n}</span>
          </label>
        ))}
      </div>
      {options.length > shown.length && <button type="button" className="show-all" onClick={() => setAll(true)}>Show all</button>}
      {all && <AllOptions def={def} options={byName} chosen={chosen} text={text} onToggle={toggle} onClose={() => setAll(false)} />}
    </fieldset>
  )
}

const STEPS = 1000
/** The number alone in the boxes under a slider: thousands marked, cents on money. */
const MONEY = new Intl.NumberFormat('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const PLAIN = new Intl.NumberFormat('en-IE', { maximumFractionDigits: 2 })
/**
 * Two handles on one track. Prices spread over three orders of magnitude, so they move on a log scale;
 * a handle at either end means no limit on that side. The boxes under it take a typed limit.
 */
export function Slider({ label, bounds: [lo, hi], value, log, format, money, slots, onChange }: {
  label: string; bounds: [number, number]; value: Range | undefined; log: boolean; format: (n: number) => string; money?: boolean; slots?: boolean
  onChange: (r: Range | null) => void
}) {
  const whole = Number.isInteger(lo) && Number.isInteger(hi) && !log
  // Whole numbers (cores, watts) sit on the track as themselves; others on 1,000 steps.
  const bottom = whole ? lo : 0
  const top = whole ? hi : STEPS
  const toValue = (p: number) => {
    if (whole) return p
    const v = log ? Math.exp(Math.log(lo) + (p / STEPS) * (Math.log(hi) - Math.log(lo))) : lo + (p / STEPS) * (hi - lo)
    return v >= 100 ? Math.round(v) : Math.round(v * 100) / 100
  }
  const toPos = (v: number) => {
    const c = Math.min(hi, Math.max(lo, v))
    if (whole) return Math.round(c)
    return Math.round(log ? ((Math.log(c) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * STEPS : ((c - lo) / (hi - lo)) * STEPS)
  }
  const fromValue = (r: Range | undefined): [number, number] => [r?.[0] == null ? bottom : toPos(r[0]), r?.[1] == null ? top : toPos(r[1])]
  const [pos, setPos] = useState(fromValue(value))
  const sent = useRef(JSON.stringify(value ?? null))
  // Only what the reader moved is sent, so a range from a link is not rounded to the track.
  const moved = useRef(false)
  // Take outside changes (clear, back, a link), but not echoes of what was dragged.
  const incoming = JSON.stringify(value ?? null)
  useEffect(() => {
    if (incoming === sent.current) return
    sent.current = incoming
    moved.current = false
    setPos(fromValue(value))
  }, [incoming, lo, hi])
  // Filter once the handle settles, not on every step of a drag.
  useEffect(() => {
    const range: Range | null = pos[0] <= bottom && pos[1] >= top ? null : [pos[0] <= bottom ? null : toValue(pos[0]), pos[1] >= top ? null : toValue(pos[1])]
    const text = JSON.stringify(range)
    if (!moved.current || text === sent.current) return
    const timer = setTimeout(() => {
      // A limit typed since the drag has already been sent.
      if (!moved.current) return
      sent.current = text
      onChange(range)
    }, 250)
    return () => clearTimeout(timer)
  }, [pos[0], pos[1]])

  const move = (i: 0 | 1, p: number) => {
    moved.current = true
    setPos(i ? [pos[0], Math.max(p, pos[0])] : [Math.min(p, pos[1]), pos[1]])
  }
  // What a box shows: a typed or linked limit as it is, a dragged one as the track has it.
  const shown = (i: 0 | 1) => (!moved.current && value?.[i] != null ? value[i] : toValue(pos[i]))
  const [draft, setDraft] = useState<[string, string] | null>(null)
  const cancel = useRef(false)
  const digits = money ? MONEY : PLAIN
  const text = (i: 0 | 1) => draft?.[i] ?? digits.format(shown(i))
  // A typed limit is sent as typed, kept inside the track and on its own side of the other handle.
  const type = (i: 0 | 1) => {
    const raw = cancel.current ? null : draft?.[i]
    cancel.current = false
    setDraft(null)
    if (raw == null) return
    const typed = Number(raw.replace(/,/g, '').trim())
    // Rounded as the box shows it: cents on money, whole numbers where the track has only those.
    const n = whole ? Math.round(typed) : Math.round(typed * 100) / 100
    if (raw.trim() === '' || !Number.isFinite(n)) return
    const other = shown(i ? 0 : 1)
    const v = Math.min(hi, Math.max(lo, i ? Math.max(n, other) : Math.min(n, other)))
    const ends: [number | null, number | null] = [pos[0] <= bottom ? null : shown(0), pos[1] >= top ? null : shown(1)]
    ends[i] = i ? (v >= hi ? null : v) : (v <= lo ? null : v)
    const range: Range | null = ends[0] == null && ends[1] == null ? null : ends
    moved.current = false
    sent.current = JSON.stringify(range)
    setPos(fromValue(range ?? undefined))
    onChange(range)
  }
  return (
    <div className="slider-box">
      {slots && (
        <div className="slots" aria-hidden="true">
          {Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map((n) => (
            <span key={n} className={n >= toValue(pos[0]) && n <= toValue(pos[1]) ? 'on' : ''} />
          ))}
        </div>
      )}
      <div className="slider" style={{ '--a': `${((pos[0] - bottom) / (top - bottom)) * 100}%`, '--b': `${((pos[1] - bottom) / (top - bottom)) * 100}%` } as CSSProperties}>
        {([0, 1] as const).map((i) => (
          <input key={i} type="range" min={bottom} max={top} step={1} value={pos[i]} aria-label={`${i ? 'Highest' : 'Lowest'} ${label.toLowerCase()}`}
            aria-valuetext={format(toValue(pos[i]))} onChange={(e) => move(i, Number(e.target.value))} />
        ))}
      </div>
      <div className="slider-values num">
        {([0, 1] as const).map((i) => (
          <input key={i} type="text" inputMode="decimal" className="num" aria-label={`${i ? 'Highest' : 'Lowest'} ${label.toLowerCase()}, ${format(shown(i))}`}
            value={text(i)} onFocus={(e) => e.target.select()}
            onChange={(e) => setDraft(i ? [draft?.[0] ?? text(0), e.target.value] : [e.target.value, draft?.[1] ?? text(1)])}
            onBlur={() => type(i)} onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              // Escape drops the typing, not the drawer or pop-up the slider sits in.
              if (e.key === 'Escape') { e.preventDefault(); cancel.current = true; e.currentTarget.blur() }
            }} />
        ))}
      </div>
    </div>
  )
}

const formatter = (unit: string | undefined, money: boolean) => (n: number) =>
  money ? formatEuro(Math.round(n * 100)) : unit ? `${n} ${unit}` : String(n)

export function FilterPanel({ defs, query, counts, names, bounds, onChange, onClear, done }: Props) {
  const [within, setWithin] = useState<Window>(query.drop?.[0] ?? '7d')
  const [closed, setClosed] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (query.drop) setWithin(query.drop[0])
  }, [query.drop])
  const setRange = (key: string) => (r: Range | null) => {
    const { [key]: _old, ...rest } = query.ranges
    onChange({ ...query, page: 1, ranges: r ? { ...rest, [key]: r } : rest })
  }
  const toggle = (id: string) => {
    const next = new Set(closed)
    if (!next.delete(id)) next.add(id)
    setClosed(next)
  }
  const section = (id: string, title: string, children: ReactNode, help?: string) => (
    <Section key={id} id={id} title={title} help={help} open={!closed.has(id)} onToggle={() => toggle(id)}>{children}</Section>
  )

  const slider = (key: string, label: string, unit: string | undefined, money: boolean, help?: string, slots = false) => {
    const b = slots && bounds[key] ? SLOT_BARS : bounds[key]
    if (!b || !(b[1] > b[0])) return null
    return section(key, label, <Slider label={label} bounds={b} value={query.ranges[key]} log={money && b[1] / Math.max(b[0], 1) > 20}
      format={formatter(unit, money)} money={money} slots={slots && b[1] - b[0] <= 24} onChange={setRange(key)} />, help)
  }
  const group = (d: FilterDef) => {
    if (d.kind === 'range') return slider(d.key, d.label, d.unit === '€' ? undefined : d.unit, d.unit === '€', d.help, d.display === 'slots')
    const active = !!query.choices[d.key]?.length
    const options = counts[d.key]
    // No part could be put in any option.
    if (!active && (!options || ![...options.values()].some((n) => n > 0))) return null
    return section(d.key, d.label, <Choice def={d} query={query} counts={options ?? new Map()} names={names} onChange={onChange} />, d.help)
  }
  const sections = [
    'shop', 'country', 'deals', 'price', ...defs.map((d) => d.key),
  ]
  const allClosed = sections.every((s) => closed.has(s))

  return (
    <section className="filters" aria-label="Filters">
      <div className="filters-head">
        <h2>{SLIDERS} Filters</h2>
        <button type="button" className="pill small" onClick={() => setClosed(allClosed ? new Set() : new Set(sections))}>
          {allClosed ? EXPAND : COLLAPSE} {allClosed ? 'Expand all' : 'Collapse all'}
        </button>
      </div>
      <div className="row filters-actions">
        <button type="button" className="pill toggle" aria-pressed={query.stock} onClick={() => onChange({ ...query, page: 1, stock: !query.stock })}>
          <span className="tick">{query.stock && CHECK}</span> In stock
        </button>
        <button type="button" className="plain" onClick={onClear}>Clear all</button>
        {done}
      </div>
      {/* Where and how to buy come first, then what the part is. */}
      {group({ key: 'shop', label: 'Shop', kind: 'choice' })}
      {group({ key: 'country', label: 'Shop country', kind: 'choice' })}
      {section('deals', 'Deals', (
        <fieldset>
          <legend className="sr">Deals</legend>
          <label className="check"><input type="checkbox" checked={query.low} onChange={(e) => onChange({ ...query, page: 1, low: e.target.checked })} />At its lowest since tracking began</label>
          <div className="range">
            <label>Dropped by at least (%)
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
      ), 'Parts at their lowest price so far, or that have dropped in price recently.')}
      {slider('price', 'Price', undefined, true, 'The best current price, in euro.')}
      {defs.map(group)}
      {(query.misc || (counts.misc?.get('Yes') ?? 0) > 0) && (
        <label className="check misc">
          <input type="checkbox" checked={query.misc} onChange={(e) => onChange({ ...query, page: 1, misc: e.target.checked })} />
          Misc: show only other makers and types <span className="num muted">{counts.misc?.get('Yes') ?? 0}</span>
        </label>
      )}
    </section>
  )
}
