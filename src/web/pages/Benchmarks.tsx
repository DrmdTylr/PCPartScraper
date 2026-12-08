// How fast each CPU and graphics card is, next to its price today (T-175). One row per chip; a heading sorts by its column.
// Two full pages scrolled one at a time like Home (T-260): the charts, one above the other, then the rankings.
import { useMemo, useState } from 'react'
import type { Source } from '../../bench/bench.ts'
import type { PageProps } from '../App.tsx'
import { formatEuro, Notice, Price } from '../components/bits.tsx'
import { Title } from '../components/Title.tsx'
import { FullPage } from '../components/FullPage.tsx'
import { chipRows, ranked, type RankedRow } from '../benchmarks.ts'
import { useAsync } from '../data/useAsync.ts'
import { emptyQuery, toQuery } from '../facets.ts'
import { useNow } from '../hooks.ts'
import { benchmarksLink, categoryLink } from '../route.ts'
import { toRows } from '../rows.ts'

type Key = 'rank' | 'brand' | 'name' | 'overall' | 'gaming' | 'work' | 'price' | 'perHundred'
/** The charts show the top chips by Overall among those listed. */
const CHARTED = 12

export function Benchmarks({ data, reload, tab }: PageProps & { tab: 'cpu' | 'gpu' }) {
  const now = useNow()
  const { value, error } = useAsync(async () => ({ bench: await data.bench(), products: await data.category(tab) }), [data, tab], reload, data.manifest.buildId)
  const { rows: chips, reference } = useMemo(() => (value?.bench ? ranked(chipRows(value.bench, tab, toRows(value.products, data.manifest, now))) : { rows: [], reference: null }), [value, tab, data, now])
  const [q, setQ] = useState('')
  // Ranked by Overall, as the wireframe; any heading sorts by its column instead.
  const [sort, setSort] = useState<{ key: Key; up: boolean }>({ key: 'rank', up: true })
  const columns: [Key, string][] = [['rank', 'Rank'], ['brand', 'Brand'], ['name', tab === 'cpu' ? 'Processor' : 'Graphics card'], ['overall', 'Overall'], ['gaming', 'Gaming'], ['work', 'Work'], ['price', 'Price Now'], ['perHundred', 'Gaming Per 100']]
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const list = chips.filter((c) => words.every((w) => `${c.brand} ${c.name}`.toLowerCase().includes(w)))
    const v = (c: RankedRow) => c[sort.key]
    return list.sort((a, b) => {
      const x = v(a), y = v(b)
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
      const d = typeof x === 'string' ? x.localeCompare(String(y), 'en', { numeric: true }) : x - (y as number)
      return sort.up ? d : -d
    })
  }, [chips, q, sort])
  const top = useMemo(() => chips.filter((c) => c.rank !== null).sort((a, b) => a.rank! - b.rank!).slice(0, CHARTED), [chips])
  const thing = tab === 'cpu' ? 'CPUs' : 'graphics cards'

  return (
    <FullPage className="bench-page board">
      <section aria-labelledby="title">
        <div className="trends-head">
          <div className="stack">
            <Title>Benchmarks</Title>
            <p className="muted small">
              Scores from <a href="https://www.cpubenchmark.net/" target="_blank" rel="noopener noreferrer">PassMark</a> (used with permission) and <a href="https://opendata.blender.org/" target="_blank" rel="noopener noreferrer">Blender Open Data</a>, indexed so the {reference ?? 'top chip'} is 100. Overall is 75% gaming and 25% work.
            </p>
          </div>
          <nav className="segmented" aria-label="CPU or GPU">
            <a className="button" href={benchmarksLink('cpu')} aria-current={tab === 'cpu' ? 'page' : undefined}>CPU</a>
            <a className="button" href={benchmarksLink('gpu')} aria-current={tab === 'gpu' ? 'page' : undefined}>GPU</a>
          </nav>
        </div>
        {error && <Notice title="The benchmarks could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
        {!value && !error && <Notice title="Loading" />}
        {value && !value.bench && <Notice title="No benchmark scores yet"><p>They arrive with the next publish of the prices.</p></Notice>}
        {top.length > 0 && (
          <div className="bench-charts">
            <section className="panel" aria-labelledby="bench-overall">
              <h2 id="bench-overall">Overall</h2>
              <OverallChart rows={top} />
            </section>
            <section className="panel" aria-labelledby="bench-value">
              <h2 id="bench-value">Performance per euro</h2>
              <ValueChart rows={top.filter((r) => r.price !== null)} />
            </section>
          </div>
        )}
      </section>
      {value?.bench && (
        <section aria-labelledby="bench-rankings">
          <div className="row">
            <h2 id="bench-rankings">Rankings</h2>
            <form role="search" className="find" onSubmit={(e) => e.preventDefault()}>
              <label className="sr" htmlFor="q">Search {thing}</label>
              <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              <input id="q" type="search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
            </form>
            <span className="muted num" role="status">{found.length} of {chips.length} {thing}</span>
          </div>
          {chips.length > 0 && !found.length && <Notice title={`No ${thing} match this search`}><button type="button" onClick={() => setQ('')}>Clear the search</button></Notice>}
          {found.length > 0 && (
            <div className="table-scroll drops bench">
              <table>
                <thead>
                  <tr>
                    {columns.map(([k, label]) => (
                      <th key={k} className={['rank', 'overall', 'gaming', 'work', 'price', 'perHundred'].includes(k) ? 'sortable right' : 'sortable'} aria-sort={k === sort.key ? (sort.up ? 'ascending' : 'descending') : undefined}>
                        <button type="button" onClick={() => setSort({ key: k, up: k === sort.key ? !sort.up : k === 'name' || k === 'brand' || k === 'price' || k === 'rank' })}>
                          {label}{k === sort.key && <span aria-hidden="true">{sort.up ? ' ▲' : ' ▼'}</span>}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {found.map((c) => (
                    <tr key={c.key}>
                      <td className="right num">{c.rank ?? <span className="small muted">–</span>}</td>
                      <td>{c.brand}</td>
                      <td>
                        <a className="name" href={categoryLink(tab, toQuery({ ...emptyQuery(), q: c.name }))}>{c.name}</a>
                        <div className="small muted">{c.listings} {c.listings === 1 ? 'part' : 'parts'} · <Sources from={[c.gamingFrom, c.workFrom]} /></div>
                      </td>
                      <td className="right"><Score value={c.overall} strong /></td>
                      <td className="right"><Score value={c.gaming} /></td>
                      <td className="right"><Score value={c.work} /></td>
                      <td className="right">{c.price === null ? <span className="small muted">Not in stock</span> : <Price cents={c.price} />}</td>
                      <td className="right num">{c.perHundred?.toFixed(1) ?? <span className="small muted">–</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="small muted">
            CPU gaming is PassMark's single-thread rating raised by a little of the CPU Mark, counting cores only up to the point where games stop gaining, CPU work is the CPU Mark, graphics gaming the G3D Mark; Ryzen X3D chips and Radeon RX 9000 cards are raised by a factor worked out from reviews.
            Graphics work is Blender Open Data (CC0). Price Now is the cheapest in-stock part with that chip; Gaming Per 100 is the gaming score per €100 of it.
          </p>
        </section>
      )}
    </FullPage>
  )
}

/** The top chips' Overall as columns, the reference at 100. */
function OverallChart({ rows }: { rows: RankedRow[] }) {
  const W = 1000, H = 220, M = { top: 14, right: 8, bottom: 56, left: 40 }
  const top = Math.max(100, ...rows.map((r) => r.overall!))
  const step = (W - M.left - M.right) / rows.length
  const y = (v: number) => M.top + (1 - v / top) * (H - M.top - M.bottom)
  return (
    <div className="chart-box">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Overall: ${rows.map((r) => `${r.name} ${r.overall}`).join(', ')}`}>
        {[0, 25, 50, 75, 100].map((t) => <g key={t}><line className="grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} /><text x={M.left - 6} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
        {rows.map((r, i) => {
          const x = M.left + i * step
          return (
            <g key={r.key}>
              <rect className="bench-bar" x={x + step * 0.15} width={step * 0.7} y={y(r.overall!)} height={y(0) - y(r.overall!)} rx="2" />
              <text x={x + step / 2} y={y(r.overall!) - 4} textAnchor="middle" className="tag">{r.overall!.toFixed(1)}</text>
              <text transform={`translate(${x + step / 2} ${H - M.bottom + 12}) rotate(35)`} className="small-label">{short(r.name)}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** Overall against price, cheapest first: how much speed each step up in price buys. */
function ValueChart({ rows }: { rows: RankedRow[] }) {
  if (rows.length < 2) return <p className="small muted">Not enough of these are in stock to compare.</p>
  const W = 1000, H = 220, M = { top: 12, right: 16, bottom: 28, left: 40 }
  const list = [...rows].sort((a, b) => a.price! - b.price!)
  // The price axis spans the chips shown, with a little room either side.
  const lo = Math.min(...list.map((r) => r.price!)) * 0.9
  const hi = Math.max(...list.map((r) => r.price!)) * 1.05
  const x = (p: number) => M.left + ((p - lo) / (hi - lo)) * (W - M.left - M.right)
  const top = Math.max(100, ...list.map((r) => r.overall!))
  const y = (v: number) => M.top + (1 - v / top) * (H - M.top - M.bottom)
  const euro = (c: number) => formatEuro(c).replace(/\.00$/, '')
  return (
    <div className="chart-box">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Overall against price: ${list.map((r) => `${r.name} ${r.overall} at ${euro(r.price!)}`).join(', ')}`}>
        {[0, 25, 50, 75, 100].map((t) => <g key={t}><line className="grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} /><text x={M.left - 6} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => <text key={f} x={x(lo + (hi - lo) * f)} y={H - 8} textAnchor="middle">{euro(Math.round((lo + (hi - lo) * f) / 100) * 100)}</text>)}
        <path className="trend-line" d={`M${list.map((r) => `${x(r.price!).toFixed(1)} ${y(r.overall!).toFixed(1)}`).join('L')}`} />
        {list.map((r) => <circle key={r.key} className="bench-dot" cx={x(r.price!)} cy={y(r.overall!)} r="4"><title>{`${r.name}: ${r.overall} for ${euro(r.price!)}`}</title></circle>)}
      </svg>
    </div>
  )
}

/** "AMD Ryzen 7 9800X3D" as "9800X3D", "GeForce RTX 5070 Ti" as "RTX 5070 Ti", for chart labels. */
const short = (name: string) => name.replace(/^(AMD|Intel|NVIDIA)\s+/i, '').replace(/^(Ryzen \d|Core (Ultra )?i?\d)\s+/i, '').replace(/^GeForce\s+/i, '').replace(/^Radeon\s+/i, '')

function Score({ value, strong = false }: { value: number | null; strong?: boolean }) {
  if (value === null) return <span className="small muted">no score</span>
  return <span className={strong ? 'num bench-overall' : 'num'}>{value.toFixed(1)}</span>
}

function Sources({ from }: { from: (Source | null)[] }) {
  const list = [...new Map(from.filter((s): s is Source => !!s).map((s) => [s.url, s])).values()]
  if (!list.length) return <span className="muted">–</span>
  return <>{list.map((s, i) => <span key={s.url}>{i > 0 && ', '}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a></span>)}</>
}
