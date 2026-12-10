import { useEffect, useMemo, useRef, useState } from 'react'
import { axis, stepPath, valueAt, type Segment } from '../chart.ts'
import { formatDay, formatEuro, formatTime, Segmented } from './bits.tsx'

export type Series = { id: string; name: string; slot: number; segments: Segment[] }
const RANGES = { '7d': 7, '30d': 30, '90d': 90, all: 0 } as const
type RangeKey = keyof typeof RANGES
const DAY = 86_400_000
const HEIGHT = 300
const M = { top: 12, right: 112, bottom: 28, left: 64 }

export function PriceChart({ series, now }: { series: Series[]; now: number }) {
  const [range, setRange] = useState<RangeKey>('all')
  const [table, setTable] = useState(false)
  const [width, setWidth] = useState(720)
  const [at, setAt] = useState<number | null>(null)
  // The pointer's height in the box, so the tip sits just above it; null from the keyboard.
  const [atY, setAtY] = useState<number | null>(null)
  const [spoken, setSpoken] = useState('')
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!box.current) return
    const watch = new ResizeObserver(([e]) => e && setWidth(Math.max(280, e.contentRect.width)))
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [table])

  const first = Math.min(...series.flatMap((s) => s.segments.map((g) => g.from)))
  const last = Math.max(...series.flatMap((s) => s.segments.map((g) => g.to)))
  const end = Math.max(last, Math.min(now, last + DAY))
  const start = range === 'all' ? Math.min(first, end - DAY) : end - RANGES[range] * DAY

  const view = useMemo(() => series.map((s) => ({
    ...s,
    segments: s.segments.filter((g) => g.to >= start && g.from <= end).map((g) => ({ ...g, from: Math.max(g.from, start), to: Math.min(g.to, end) })),
  })).filter((s) => s.segments.length), [series, start, end])

  const controls = (
    <div className="row">
      <Segmented label="Time range" value={range} onChange={setRange} options={[['7d', '7 days'], ['30d', '30 days'], ['90d', '90 days'], ['all', 'All']]} />
      <button type="button" aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'Show graph' : 'Show table'}</button>
    </div>
  )
  if (!view.length) return <div className="stack">{controls}<p className="muted">No prices were recorded in this period.</p></div>

  if (table) {
    const changes = view.flatMap((s) => s.segments.map((g) => ({ ...g, name: s.name }))).sort((a, b) => b.from - a.from)
    return (
      <div className="stack">
        {controls}
        <div className="table-scroll">
          <table>
            <caption className="sr">Price changes</caption>
            <thead><tr><th>From</th><th>Until</th><th>Shop</th><th className="right">Price</th></tr></thead>
            <tbody>{changes.map((g, i) => <tr key={i}><td>{formatTime(g.from)}</td><td>{formatTime(g.to)}</td><td>{g.name}</td><td className="right num">{formatEuro(g.eur)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    )
  }

  const compact = width < 520
  const right = compact ? 12 : M.right
  const prices = view.flatMap((s) => s.segments.map((g) => g.eur))
  const ax = axis(Math.min(...prices), Math.max(...prices))
  const x = (t: number) => M.left + ((t - start) / (end - start)) * (width - M.left - right)
  const y = (v: number) => M.top + (1 - (v - ax.min) / (ax.max - ax.min)) * (HEIGHT - M.top - M.bottom)
  const ticks = compact ? [0, 1] : [0, 0.5, 1]
  const tickText = end - start <= 2 * DAY ? formatTime : formatDay
  const labels = !compact && view.length <= 4
    ? view.map((s) => ({ s, y: y(s.segments.at(-1)!.eur) })).sort((a, b) => a.y - b.y).map((l, i, all) => {
      const prev = all[i - 1]
      if (prev && l.y - prev.y < 15) l.y = prev.y + 15
      return l
    }) : []
  const pointer = (clientX: number, clientY: number) => {
    const r = box.current!.getBoundingClientRect()
    setAtY(clientY - r.top)
    const t = start + ((clientX - r.left - M.left) / (width - M.left - right)) * (end - start)
    setAt(Math.min(end, Math.max(start, t)))
  }
  const key = (e: React.KeyboardEvent) => {
    const step = (end - start) / 40
    const base = at ?? end
    // Escape first hides an open tip; only a second one closes the part's pop-up.
    if (e.key === 'Escape' && at !== null) { e.preventDefault(); return setAt(null) }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const t = e.key === 'ArrowLeft' ? Math.max(start, base - step) : Math.min(end, base + step)
    setAt(t)
    setAtY(null)
    // Announced for the keyboard only: the pointer would flood a screen reader.
    setSpoken(`${formatTime(t)}. ${view.map((s) => {
      const v = valueAt(s.segments, t)
      return `${s.name} ${v === null ? 'no price' : formatEuro(v)}`
    }).join(', ')}`)
  }
  // Shops with no price at this moment first, then highest price first.
  const readings = at === null ? [] : view.map((s) => ({ s, v: valueAt(s.segments, at) }))
    .sort((a, b) => (b.v ?? Infinity) - (a.v ?? Infinity))
  const summary = view.map((s) => `${s.name} ${formatEuro(s.segments.at(-1)!.eur)}`).join(', ')

  return (
    <div className="stack">
      {controls}
      {view.length > 1 && (
        <ul className="legend">
          {view.map((s) => <li key={s.id}><svg width="20" height="8" aria-hidden="true"><path d="M0 4H20" stroke={`var(--s${s.slot})`} strokeWidth="3" /></svg>{s.name}</li>)}
        </ul>
      )}
      <div className="chart-box" ref={box}>
        <svg height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="img" tabIndex={0}
          aria-label={`Price history in euro. Latest: ${summary}. Use the left and right arrow keys to read prices, or show the table.`}
          onPointerMove={(e) => pointer(e.clientX, e.clientY)} onPointerDown={(e) => pointer(e.clientX, e.clientY)} onPointerLeave={() => { setAt(null); setAtY(null) }} onKeyDown={key} onBlur={() => setAt(null)}>
          {ax.ticks.map((t) => (
            <g key={t}><line className="grid" x1={M.left} x2={width - right} y1={y(t)} y2={y(t)} /><text x={M.left - 8} y={y(t) + 4} textAnchor="end">{formatEuro(t).replace(/\.00$/, '')}</text></g>
          ))}
          {ticks.map((f) => <text key={f} x={M.left + f * (width - M.left - right)} y={HEIGHT - 8} textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}>{tickText(start + f * (end - start))}</text>)}
          {view.map((s) => <path key={s.id} className="series" stroke={`var(--s${s.slot})`} d={stepPath(s.segments, x, y)} />)}
          {labels.map(({ s, y: ly }) => <text key={s.id} className="tag" x={width - right + 6} y={ly + 4}>{s.name.length > 15 ? `${s.name.slice(0, 14)}…` : s.name}</text>)}
          {at !== null && <line className="cross" x1={x(at)} x2={x(at)} y1={M.top} y2={HEIGHT - M.bottom} />}
          {readings.map(({ s, v }) => v !== null && <circle key={s.id} cx={x(at!)} cy={y(v)} r="5" fill={`var(--s${s.slot})`} stroke="var(--panel)" strokeWidth="2" />)}
        </svg>
        <div className="sr" role="status">{spoken}</div>
        <div className={at === null ? 'tip off' : 'tip'} aria-hidden="true" ref={(el) => {
          if (!el) return
          // Centred just above the pointer (it may rise over the legend); below it when the window has no room above; at the top from the keyboard.
          const px = at === null ? 0 : x(at)
          const left = atY === null ? px + 12 : px - el.offsetWidth / 2
          el.style.left = `${Math.max(0, Math.min(width - el.offsetWidth, left))}px`
          const above = atY === null ? 0 : atY - el.offsetHeight - 12
          const room = box.current ? box.current.getBoundingClientRect().top + above >= 0 : true
          el.style.top = atY === null ? '0px' : `${room ? above : atY + 20}px`
        }}>
          {at !== null && <><strong>{formatTime(at)}</strong>{readings.map(({ s, v }) => <div key={s.id}><span style={{ color: `var(--s${s.slot})` }}>{s.name}</span>:<span className="num">{v === null ? 'no price' : formatEuro(v)}</span></div>)}</>}
        </div>
      </div>
    </div>
  )
}
