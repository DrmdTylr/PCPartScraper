// The build's total by day, stacked by part in each part's graph colour (T-141).
import { useEffect, useRef, useState } from 'react'
import type { Day } from '../builds.ts'
import { axis } from '../chart.ts'
import { formatDay, formatEuro } from './bits.tsx'

const TALL = 260
const M = { top: 12, right: 12, bottom: 28, left: 64 }
/** The part page's eight series colours (tokens.css), in turn. */
export const colour = (i: number) => `var(--s${(i % 8) + 1})`

/**
 * legend: false when the page draws its own key in these colours (This Build, T-303). fill: the chart takes the height its
 * box is given in CSS, so it fits a full page, instead of 260 px.
 */
export function BuildChart({ days, names, legend = true, fill = false }: { days: Day[]; names: string[]; legend?: boolean; fill?: boolean }) {
  const [width, setWidth] = useState(720)
  const [tall, setTall] = useState(TALL)
  const HEIGHT = fill ? tall : TALL
  const [at, setAt] = useState<number | null>(null)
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
  const bar = Math.max(1, step * 0.8)
  const x = (i: number) => M.left + i * step + (step - bar) / 2
  const y = (v: number) => M.top + (1 - (v - ax.min) / (ax.max - ax.min)) * (HEIGHT - M.top - M.bottom)
  const pick = (clientX: number) => {
    const r = box.current!.getBoundingClientRect()
    setAt(Math.min(days.length - 1, Math.max(0, Math.floor((clientX - r.left - M.left) / step))))
  }
  const describe = (d: Day) => `${formatDay(d.at)}: ${d.total === null ? 'a part had no price' : `total ${formatEuro(d.total)}`}`
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && at !== null) { e.preventDefault(); return setAt(null) }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const i = Math.min(days.length - 1, Math.max(0, (at ?? days.length - 1) + (e.key === 'ArrowLeft' ? -1 : 1)))
    setAt(i)
    setSpoken(describe(days[i]!))
  }
  const shown = at === null ? null : days[at]!
  // Highest price first; parts with no price that day go last.
  const readings = shown ? names.map((name, i) => ({ name, i, v: shown.parts[i] ?? null })).sort((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity)) : []
  const last = priced.at(-1)!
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
          {days.map((d, di) => {
            // A day without a total is left empty: a gap, not a fall.
            if (d.total === null) return null
            let base = 0
            return (
              <g key={d.at} className={at === di ? 'day on' : 'day'}>
                {d.parts.map((v, i) => {
                  const top = base + v!
                  const rect = <rect key={i} x={x(di)} width={bar} y={y(top)} height={Math.max(0, y(base) - y(top))} fill={colour(i)} />
                  base = top
                  return rect
                })}
              </g>
            )
          })}
        </svg>
        <div className="sr" role="status">{spoken}</div>
        <div className={shown ? 'tip' : 'tip off'} aria-hidden="true" ref={(el) => {
          if (el) el.style.left = `${Math.max(0, Math.min(width - 220, (at === null ? 0 : x(at)) + 12))}px`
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
