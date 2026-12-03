import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useMedia, useNow } from '../hooks.ts'
import { isStale } from '../../derive/prices.ts'
import type { Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { formatEuro, Notice, Price, Spark, StaleNote } from '../components/bits.tsx'
import { FilterPanel } from '../components/FilterPanel.tsx'
import { backToTitle, Title } from '../components/Title.tsx'
import { useAsync } from '../data/useAsync.ts'
import { applyFilters, bestDrop, cleanQuery, emptyQuery, facetCounts, parseQuery, rangeBounds, sortRows, toQuery, type Query } from '../facets.ts'
import { COLUMNS, FILTERS, SPECS, UNIT_NAMES } from '../filters/defs.ts'
import { CATEGORY_NAMES, partLink } from '../route.ts'
import { priceOf, toRows, type Row } from '../rows.ts'

const PAGE_SIZE = 50
const COUNTRIES: Record<string, string> = { GB: 'United Kingdom', IE: 'Ireland', DE: 'Germany' }
const show = (v: unknown, unit?: string) => (v === null || v === undefined ? '' : `${v === true ? 'Yes' : v === false ? 'No' : v}${unit ? ` ${unit}` : ''}`)

export function CategoryPage({ data, basis, reload, category, query: text }: PageProps & { category: Category; query: string }) {
  const defs = FILTERS[category]
  const { value, error } = useAsync(() => data.category(category), [data, category], reload, data.manifest.buildId)
  const narrow = useMedia('(max-width: 860px)')
  const dialog = useRef<HTMLDialogElement>(null)
  const now = useNow()

  const rows = useMemo(() => (value ? toRows(value, data.manifest, basis, now) : []), [value, data, basis, now])
  const query = useMemo(() => {
    const q = parseQuery(text, defs)
    return rows.length ? cleanQuery(q, rows, defs) : q
  }, [text, rows, defs])
  const [typed, setTyped] = useState(query.q)
  useEffect(() => setTyped(query.q), [query.q])

  const counts = useMemo(() => facetCounts(rows, query, defs), [rows, query, defs])
  const bounds = useMemo(() => rangeBounds(rows, ['price', ...defs.filter((d) => d.kind === 'range').map((d) => d.key)]), [rows, defs])
  const found = useMemo(() => sortRows(applyFilters(rows, query, defs), query.sort), [rows, query, defs])
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE))
  const page = Math.min(query.page, pages)
  const names = useMemo(() => Object.fromEntries([
    ...data.manifest.shops.map((s) => [`shop:${s.id}`, s.name]), ...Object.entries(COUNTRIES).map(([k, v]) => [`country:${k}`, v]),
  ]), [data])

  const go = (q: Query, replace = false) => {
    const s = toQuery(q)
    const hash = `#/c/${category}${s ? `?${s}` : ''}`
    if (!replace) location.hash = hash
    else {
      history.replaceState(null, '', hash)
      dispatchEvent(new HashChangeEvent('hashchange'))
    }
  }
  const turnTo = (n: number) => {
    go({ ...query, page: n })
    backToTitle()
  }
  const panel = (done?: ReactNode) => (
    <FilterPanel defs={defs} query={query} counts={counts} names={names} bounds={bounds} onChange={(q) => go(q, true)}
      onClear={() => go({ ...emptyQuery(), sort: query.sort })} done={done} />
  )
  const unit = UNIT_NAMES[category]
  const sortable = (key: string, label: string, right = false) => {
    const active = query.sort.replace('-', '') === key
    const down = query.sort.startsWith('-')
    return (
      <th className={right ? 'right' : ''} aria-sort={active ? (down ? 'descending' : 'ascending') : undefined}>
        <button type="button" onClick={() => go({ ...query, page: 1, sort: active && !down ? `-${key}` : key })}>{label}{active ? (down ? ' ↓' : ' ↑') : ''}</button>
      </th>
    )
  }

  return (
    <div className="category">
      {narrow ? (
        <dialog ref={dialog} className="drawer" aria-label="Filters">{panel(<button type="button" className="primary" onClick={() => dialog.current?.close()}>Show {found.length} parts</button>)}</dialog>
      ) : panel()}
      <div className="stack">
        <div className="row">
          <Title>{CATEGORY_NAMES[category]}</Title>
          {value && <span className="muted num" role="status">{found.length} of {rows.length} parts</span>}
          {narrow && <button type="button" onClick={() => dialog.current?.showModal()}>Filters</button>}
          {narrow && (
            <label>Sort by <select value={query.sort} onChange={(e) => go({ ...query, page: 1, sort: e.target.value })}>
              <option value="price">Lowest price</option><option value="-price">Highest price</option><option value="-drop">Biggest 30 day drop</option>
              <option value="name">Name</option><option value="-shops">Most shops</option>{unit && <option value="perUnit">{unit}</option>}
              {!["price", "-price", "-drop", "name", "-shops", ...(unit ? ["perUnit"] : [])].includes(query.sort) && <option value={query.sort}>Other</option>}
            </select></label>
          )}
        </div>
        <form role="search" onSubmit={(e) => { e.preventDefault(); go({ ...query, page: 1, q: typed.trim() }) }} className="row">
          <label className="sr" htmlFor="q">Search {CATEGORY_NAMES[category]}</label>
          <input id="q" type="search" placeholder="Search by name" value={typed} onChange={(e) => { setTyped(e.target.value); go({ ...query, page: 1, q: e.target.value }, true) }} />
        </form>
        {basis === 'landed' && <p className="small muted">Estimates are shown only for shops whose delivery to Ireland is confirmed. <a href="#/about">How estimates work</a></p>}
        {error && <Notice title="These parts could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
        {!value && !error && <Notice title="Loading" />}
        {value && !found.length && (
          <Notice title="No parts match these filters"><button type="button" onClick={() => go(emptyQuery())}>Clear all filters</button></Notice>
        )}
        {found.length > 0 && (
          <div className="table-scroll">
            <table className="parts">
              <thead>
                <tr>
                  {sortable('name', 'Part')}
                  {COLUMNS[category].map((k) => <th key={k}>{SPECS[category].find((d) => d.key === k)?.label}</th>)}
                  {sortable('price', 'Best price', true)}
                  {unit && sortable('perUnit', unit, true)}
                  {sortable('drop', '30 day drop', true)}
                  {sortable('shops', 'Shops', true)}
                  <th>Trend</th>
                </tr>
              </thead>
              <tbody>
                {found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => <PartRow key={r.id} row={r} category={category} data={data} basis={basis} now={now} unit={!!unit} names={names} />)}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <nav className="row" aria-label="Pages">
            <button type="button" disabled={page <= 1} onClick={() => turnTo(page - 1)}>Previous</button>
            <span className="num">Page {page} of {pages}</span>
            <button type="button" disabled={page >= pages} onClick={() => turnTo(page + 1)}>Next</button>
          </nav>
        )}
      </div>
    </div>
  )
}

function PartRow({ row, category, data, basis, now, unit, names }: Pick<PageProps, 'data' | 'basis'> & { row: Row; category: Category; now: number; unit: boolean; names: Record<string, string> }) {
  const { product: p, best } = row
  const last = p.offers.reduce((a, b) => (a.lastSeen > b.lastSeen ? a : b))
  const drop = bestDrop(row, '30d')?.pct ?? null
  return (
    <tr>
      <td><a className="name" href={partLink(category, p.id)}>{p.name}</a>{row.low && <> <span className="badge">Lowest tracked</span></>}</td>
      {COLUMNS[category].map((k) => <td className="spec num" key={k}>{show(p.specs[k], SPECS[category].find((d) => d.key === k)?.unit)}</td>)}
      <td className="right">
        {best ? <><Price cents={row.price} /><div className="small muted">{names[`shop:${best.shop}`]}</div></>
          : isStale(last, now) ? <><Price cents={priceOf(last, data.manifest, basis)} stale /><div><StaleNote at={last.lastSeen} /></div></>
            : <span className="muted">{last.inStock === false ? 'Out of stock' : basis === 'landed' ? 'No estimate' : 'No price'}</span>}
      </td>
      {unit && <td className="right num spec">{row.perUnit === null ? '' : formatEuro(row.perUnit)}</td>}
      <td className="right spec">{drop !== null && <span className="fall num">Down {drop}%</span>}</td>
      <td className="right num shops">{row.shops.length || ''}</td>
      <td className="spec"><Spark trend={(best ?? last).trend} end={(best ?? last).lastSeen} down={drop !== null} /></td>
    </tr>
  )
}
