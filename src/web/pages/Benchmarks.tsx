// How fast each CPU and graphics card is, next to its price today (T-175). One row per chip; a heading sorts by its column.
import { useMemo, useState } from 'react'
import type { Source } from '../../bench/bench.ts'
import type { PageProps } from '../App.tsx'
import { Notice, Price } from '../components/bits.tsx'
import { Title } from '../components/Title.tsx'
import { chipRows, type ChipRow } from '../benchmarks.ts'
import { useAsync } from '../data/useAsync.ts'
import { emptyQuery, toQuery } from '../facets.ts'
import { useNow } from '../hooks.ts'
import { benchmarksLink, categoryLink } from '../route.ts'
import { toRows } from '../rows.ts'

type Key = 'name' | 'gaming' | 'work' | 'price' | 'per100'
const COLUMNS: [Key | 'source', string][] = [['name', ''], ['gaming', 'Gaming'], ['work', 'Work'], ['price', 'Price now'], ['per100', 'Gaming per €100'], ['source', 'Source']]

export function Benchmarks({ data, reload, tab }: PageProps & { tab: 'cpu' | 'gpu' }) {
  const now = useNow()
  const { value, error } = useAsync(async () => ({ bench: await data.bench(), products: await data.category(tab) }), [data, tab], reload, data.manifest.buildId)
  const chips = useMemo(() => (value?.bench ? chipRows(value.bench, tab, toRows(value.products, data.manifest, now)) : []), [value, tab, data, now])
  const [brand, setBrand] = useState('')
  const [group, setGroup] = useState('')
  const [inStock, setInStock] = useState(false)
  const [q, setQ] = useState('')
  // Fastest in games first, as the page is for choosing; any heading sorts by its column instead.
  const [sort, setSort] = useState<{ key: Key; up: boolean }>({ key: 'gaming', up: false })
  const groupOf = (c: ChipRow) => (tab === 'cpu' ? c.socket : c.vram === null ? null : `${c.vram} GB`)
  const groups = useMemo(() => [...new Set(chips.map(groupOf).filter((g): g is string => !!g))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), [chips])
  const brands = useMemo(() => [...new Set(chips.map((c) => c.brand))].sort(), [chips])
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const list = chips.filter((c) => (!brand || c.brand === brand) && (!group || groupOf(c) === group) && (!inStock || c.price !== null)
      && words.every((w) => c.name.toLowerCase().includes(w)))
    const v = (c: ChipRow) => (sort.key === 'name' ? c.name : c[sort.key])
    return list.sort((a, b) => {
      const x = v(a), y = v(b)
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
      const d = typeof x === 'string' ? x.localeCompare(String(y), 'en', { numeric: true }) : x - (y as number)
      return sort.up ? d : -d
    })
  }, [chips, brand, group, inStock, q, sort])
  const best = useMemo(() => ({ gaming: Math.max(1, ...chips.map((c) => c.gaming ?? 0)), work: Math.max(1, ...chips.map((c) => c.work ?? 0)) }), [chips])
  const thing = tab === 'cpu' ? 'CPUs' : 'graphics cards'
  const clear = () => { setBrand(''); setGroup(''); setInStock(false); setQ('') }

  return (
    <div className="stack">
      <div className="row">
        <div className="build-tabs bench-tabs">
          {tab === 'cpu' ? <Title>CPU benchmarks</Title> : <a href={benchmarksLink('cpu')}>CPU benchmarks</a>}
          {tab === 'gpu' ? <Title>Graphics card benchmarks</Title> : <a href={benchmarksLink('gpu')}>Graphics card benchmarks</a>}
        </div>
        {value?.bench && <span className="muted num" role="status">{found.length} of {chips.length} {thing}</span>}
      </div>
      {value?.bench && (
        <div className="row">
          <label className="sort">Maker <select value={brand} onChange={(e) => setBrand(e.target.value)}>
            <option value="">Any</option>{brands.map((b) => <option key={b}>{b}</option>)}
          </select></label>
          <label className="sort">{tab === 'cpu' ? 'Socket' : 'Memory'} <select value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">Any</option>{groups.map((g) => <option key={g}>{g}</option>)}
          </select></label>
          <label className="mine-switch"><input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} />In stock only</label>
          <form role="search" className="find" onSubmit={(e) => e.preventDefault()}>
            <label className="sr" htmlFor="q">Search {thing}</label>
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            <input id="q" type="search" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
        </div>
      )}
      {error && <Notice title="The benchmarks could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
      {!value && !error && <Notice title="Loading" />}
      {value && !value.bench && <Notice title="No benchmark scores yet"><p>They arrive with the next publish of the prices.</p></Notice>}
      {value?.bench && chips.length > 0 && !found.length && <Notice title={`No ${thing} match these filters`}><button type="button" onClick={clear}>Clear all filters</button></Notice>}
      {found.length > 0 && (
        <div className="table-scroll drops bench">
          <table>
            <thead>
              <tr>
                {COLUMNS.map(([k, label]) => (
                  <th key={k} className={k === 'source' ? undefined : 'sortable'} aria-sort={k === sort.key ? (sort.up ? 'ascending' : 'descending') : undefined}>
                    {k === 'source' ? label : (
                      <button type="button" onClick={() => setSort({ key: k, up: k === sort.key ? !sort.up : k === 'name' || k === 'price' })}>
                        {k === 'name' ? (tab === 'cpu' ? 'CPU' : 'Graphics card') : label}{k === sort.key && <span aria-hidden="true">{sort.up ? ' ▲' : ' ▼'}</span>}
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {found.map((c) => (
                <tr key={c.key}>
                  <td>
                    <a className="name" href={categoryLink(tab, toQuery({ ...emptyQuery(), q: c.name }))}>{c.name}</a>
                    <div className="small muted">{[groupOf(c), `${c.listings} ${c.listings === 1 ? 'part' : 'parts'}`].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td><Score value={c.gaming} best={best.gaming} /></td>
                  <td><Score value={c.work} best={best.work} /></td>
                  <td>{c.price === null ? <span className="small muted">Not in stock</span> : <Price cents={c.price} />}</td>
                  <td className="num">{c.per100 ?? <span className="small muted">–</span>}</td>
                  <td className="small"><Sources from={[c.gamingFrom, c.workFrom]} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {value?.bench && (
        <p className="small muted">
          Scores: <a href="https://www.cpubenchmark.net/" target="_blank" rel="noopener noreferrer">PassMark CPU</a> and <a href="https://www.videocardbenchmark.net/" target="_blank" rel="noopener noreferrer">graphics card</a> benchmarks, used with PassMark's permission.
          CPU gaming is the single-thread rating raised by a little of the CPU Mark, counting cores only up to the point where games stop gaining (the formula in each row, fitted to reviews), CPU work is the CPU Mark, graphics gaming the G3D Mark; Ryzen X3D chips and Radeon RX 9000 cards are raised by the factor in their row, worked out from reviews.
          Graphics work: <a href="https://opendata.blender.org/" target="_blank" rel="noopener noreferrer">Blender Open Data</a> (CC0). All scaled so the fastest here is 100. Prices are the cheapest in-stock part with that chip.
        </p>
      )}
    </div>
  )
}

function Score({ value, best }: { value: number | null; best: number }) {
  if (value === null) return <span className="small muted">no score</span>
  return (
    <div className="score">
      <span className="num">{value}</span>
      <span className="score-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (100 * value) / best)}%` }} /></span>
    </div>
  )
}

function Sources({ from }: { from: (Source | null)[] }) {
  const list = [...new Map(from.filter((s): s is Source => !!s).map((s) => [s.url, s])).values()]
  if (!list.length) return <span className="muted">–</span>
  return <>{list.map((s, i) => <span key={s.url}>{i > 0 && ', '}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a></span>)}</>
}
