// The build's total by day, stacked by part in each part's graph colour (T-141), as a stepped area per part.
import { useEffect, useRef, useState } from 'react'
import type { Day } from '../builds.ts'
import { axis } from '../chart.ts'
import { formatDay, formatEuro } from './bits.tsx'

const TALL = 260
const round = (n: number) => Math.round(n * 10) / 10
const M = { top: 12, right: 12, bottom: 28, left: 64 }
/** The part page's eight series colours (tokens.css), in turn. */
export const colour = (i: number) => `var(--s${(i % 8) + 1})`

/**
 * legend: false when the page draws its own key in these colours (This Build, T-303). fill: the chart takes the height its
 * box is given in CSS, so it fits a full page, instead of 260 px. lit: the part whose band stands out, the others faded,
 * as when its key is hovered (T-314).
 */
export function BuildChart({ days, names, legend = true, fill = false, lit = null }: { days: Day[]; names: string[]; legend?: boolean; fill?: boolean; lit?: number | null }) {
  const [width, setWidth] = useState(720)
  const [tall, setTall] = useState(TALL)
  const HEIGHT = fill ? tall : TALL
  const [at, setAt] = useState<number | null>(null)
  // Where the pointer is, so the line follows it rather than jumping from day to day (T-313); null for the keys.
  const [px, setPx] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const [spoken, setSpoken] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!box.current) return
    const watch = new ResizeObserver(([e]) => {
      if (!e) return
      setWidth(Math.max(280, e.contentRect.width))
      if (fill) setTall(Math.max(140, Math.round(e.contentRect.height)))
    })
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [table, fill])

  const priced = days.filter((d) => d.total !== null)
  const toggle = <button type="button" aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'Show graph' : 'Show table'}</button>
  if (!priced.length) return <p className="muted">No day yet has a price for every part.</p>
  if (table) {
    return (
      <div className="stack">
        <div className="row">{toggle}</div>
        <div className="table-scroll">
          <table>
            <caption className="sr">The build's total by day</caption>
            <thead><tr><th>Day</th><th className="right">Total</th></tr></thead>
            <tbody>{[...days].reverse().map((d) => <tr key={d.at}><td>{formatDay(d.at)}</td><td className="right num">{d.total === null ? 'A part had no price' : formatEuro(d.total)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    )
  }

  const ax = axis(0, Math.max(...priced.map((d) => d.total!)))
  const plot = width - M.left - M.right
  const step = plot / days.length
  // Each day is a step as wide as the day: its left edge, and its middle for the cursor and tip.
  const edge = (i: number) => round(M.left + i * step)
  const x = (i: number) => M.left + (i + 0.5) * step
  const y = (v: number) => round(M.top + (1 - (v - ax.min) / (ax.max - ax.min)) * (HEIGHT - M.top - M.bottom))
  const bands = stacked(days, names.length).map(({ run, tops, bottoms }) => ({
    run,
    // Stepped across the run along each part's top, then back along its bottom.
    areas: tops.map((top, i) => {
      let line = `M${edge(run[0]!)} ${y(top[0]!)}`
      run.forEach((d, j) => { line += `${j ? `V${y(top[j]!)}` : ''}H${edge(d + 1)}` })
      let back = ''
      for (let j = run.length - 1; j >= 0; j--) back += `V${y(bottoms[i]![j]!)}H${edge(run[j]!)}`
      return { line, area: `${line}${back}Z` }
    }),
  }))
  const pick = (clientX: number) => {
    const r = box.current!.getBoundingClientRect()
    setPx(Math.min(M.left + plot, Math.max(M.left, clientX - r.left)))
    setAt(Math.min(days.length - 1, Math.max(0, Math.floor((clientX - r.left - M.left) / step))))
  }
  const describe = (d: Day) => `${formatDay(d.at)}: ${d.total === null ? 'a part had no price' : `total ${formatEuro(d.total)}`}`
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && at !== null) { e.preventDefault(); return setAt(null) }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const i = Math.min(days.length - 1, Math.max(0, (at ?? days.length - 1) + (e.key === 'ArrowLeft' ? -1 : 1)))
    setAt(i)
    setPx(null)
    setSpoken(describe(days[i]!))
  }
  const shown = at === null ? null : days[at]!
  const cross = at === null ? null : px ?? x(at)
  // Highest price first; parts with no price that day go last.
  const readings = shown ? names.map((name, i) => ({ name, i, v: shown.parts[i] ?? null })).sort((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity)) : []
  const last = priced.at(-1)!
  const band = (i: number) => (lit === null ? 'band' : i === lit ? 'band lit' : 'band dim')
  return (
    <div className="stack">
      <div className="row">{toggle}</div>
      {legend && (
        <ul className="legend">
          {names.map((n, i) => <li key={i}><svg width="12" height="12" aria-hidden="true"><rect width="12" height="12" rx="2" fill={colour(i)} /></svg>{n}</li>)}
        </ul>
      )}
      <div className={fill ? 'chart-box fill' : 'chart-box'} ref={box}>
        <svg height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="img" tabIndex={0}
          aria-label={`The build's total by day, in euro, stacked by part. Latest: ${describe(last)}. Use the left and right arrow keys to read days, or show the table.`}
          onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}>
          {ax.ticks.map((t) => (
            <g key={t}><line className="grid" x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} /><text x={M.left - 8} y={y(t) + 4} textAnchor="end">{formatEuro(t).replace(/\.00$/, '')}</text></g>
          ))}
          <text x={M.left} y={HEIGHT - 8} textAnchor="start">{formatDay(days[0]!.at)}</text>
          <text x={width - M.right} y={HEIGHT - 8} textAnchor="end">{formatDay(days.at(-1)!.at)}</text>
          {/* A day without a total is left empty: a gap, not a fall. */}
          {bands.map(({ run, areas }) => (
            <g key={run[0]}>
              {areas.map((a, i) => <path key={`a${i}`} className={`${band(i)} area`} d={a.area} fill={colour(i)} stroke="none" />)}
              {areas.map((a, i) => <path key={`l${i}`} className={`series ${band(i)}`} d={a.line} stroke={colour(i)} />)}
            </g>
          ))}
          {cross !== null && <line className="cross" x1={cross} x2={cross} y1={M.top} y2={HEIGHT - M.bottom} />}
        </svg>
        <div className="sr" role="status">{spoken}</div>
        <div className={shown ? 'tip' : 'tip off'} aria-hidden="true" ref={(el) => {
          if (el) el.style.left = `${Math.max(0, Math.min(width - 220, (cross ?? 0) + 12))}px`
        }}>
          {shown && <>
            <strong>{formatDay(shown.at)}</strong>
            <div><span>Total</span>:<span className="num">{shown.total === null ? 'a part had no price' : formatEuro(shown.total)}</span></div>
            {readings.map(({ name, i, v }) => <div key={i}><span style={{ color: colour(i) }}>{name}</span>:<span className="num">{v === null ? 'no price' : formatEuro(v)}</span></div>)}
          </>}
        </div>
      </div>
    </div>
  )
}

/**
 * The runs of days that have a total, and for each part its top and bottom in the stack on each day of the run: a part
 * sits on the parts before it.
 */
export function stacked(days: Day[], parts: number): { run: number[]; tops: number[][]; bottoms: number[][] }[] {
  const runs: number[][] = []
  days.forEach((d, i) => {
    if (d.total === null) return
    const last = runs.at(-1)
    if (last && last.at(-1) === i - 1) last.push(i)
    else runs.push([i])
  })
  return runs.map((run) => {
    const tops: number[][] = Array.from({ length: parts }, () => [])
    const bottoms: number[][] = Array.from({ length: parts }, () => [])
    for (const d of run) {
      let base = 0
      for (let i = 0; i < parts; i++) {
        bottoms[i]!.push(base)
        base += days[d]!.parts[i] ?? 0
        tops[i]!.push(base)
      }
    }
    return { run, tops, bottoms }
  })
}
