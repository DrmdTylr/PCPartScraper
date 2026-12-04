import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useMedia, useNow } from '../hooks.ts'
import { isStale } from '../../derive/prices.ts'
import type { Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { formatEuro, Notice, Price, StaleNote } from '../components/bits.tsx'
import { sparkPaths } from '../chart.ts'
import { toEur } from '../../shared/landed.ts'
import { FilterPanel } from '../components/FilterPanel.tsx'
import { backToTitle, Title } from '../components/Title.tsx'
import { useAsync } from '../data/useAsync.ts'
import { applyFilters, bestDrop, cleanQuery, emptyQuery, facetCounts, parseQuery, rangeBounds, sortRows, toQuery, type Query } from '../facets.ts'
import { CARD_SPECS, FILTERS, SPECS, UNIT_NAMES } from '../filters/defs.ts'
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
  const cards = useMemo(() => byFamily(found), [found])
  const total = useMemo(() => byFamily(rows).length, [rows])
  const pages = Math.max(1, Math.ceil(cards.length / PAGE_SIZE))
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
  return (
    <div className="category">
      {narrow ? (
        <dialog ref={dialog} className="drawer" aria-label="Filters">{panel(<button type="button" className="primary" onClick={() => dialog.current?.close()}>Show {cards.length} parts</button>)}</dialog>
      ) : panel()}
      <div className="stack">
        <div className="row">
          <Title>{CATEGORY_NAMES[category]}</Title>
          {value && <span className="muted num" role="status">{cards.length} of {total} parts</span>}
          {narrow && <button type="button" onClick={() => dialog.current?.showModal()}>Filters</button>}
          <label className="sort">Sort by <select value={query.sort} onChange={(e) => go({ ...query, page: 1, sort: e.target.value })}>
              <option value="price">Lowest price</option><option value="-price">Highest price</option><option value="-drop">Biggest 30 day drop</option>
              <option value="name">Name</option><option value="-shops">Most shops</option>{unit && <option value="perUnit">{unit}</option>}
              {!["price", "-price", "-drop", "name", "-shops", ...(unit ? ["perUnit"] : [])].includes(query.sort) && <option value={query.sort}>Other</option>}
            </select></label>
          <form role="search" className="find" onSubmit={(e) => { e.preventDefault(); go({ ...query, page: 1, q: typed.trim() }) }}>
            <label className="sr" htmlFor="q">Search {CATEGORY_NAMES[category]}</label>
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            <input id="q" type="search" placeholder="Search by name" value={typed} onChange={(e) => { setTyped(e.target.value); go({ ...query, page: 1, q: e.target.value }, true) }} />
          </form>
        </div>
        {basis === 'landed' && <p className="small muted">Estimates are shown only for shops whose delivery to Ireland is confirmed. <a href="#/about">How estimates work</a></p>}
        {error && <Notice title="These parts could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
        {!value && !error && <Notice title="Loading" />}
        {value && !found.length && (
          <Notice title="No parts match these filters"><button type="button" onClick={() => go(emptyQuery())}>Clear all filters</button></Notice>
        )}
        {found.length > 0 && (
          <ul className="cards">
            {cards.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(({ row: r, versions }) => <PartCard key={r.id} row={r} versions={versions} category={category} data={data} basis={basis} now={now} unit={unit} names={names} />)}
          </ul>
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

/** One card per family of versions (derive/families.ts), shown by its first row in the current order; other parts stand alone. */
function byFamily(rows: Row[]): { row: Row; versions: number }[] {
  const out: { row: Row; versions: number }[] = []
  const seen = new Map<string, { row: Row; versions: number }>()
  for (const row of rows) {
    const family = row.product.family
    const known = family ? seen.get(family) : undefined
    if (known) known.versions++
    else {
      const card = { row, versions: 1 }
      out.push(card)
      if (family) seen.set(family, card)
    }
  }
  return out
}

const NO_IMAGE = (
  <svg className="no-image" width="56" height="56" viewBox="0 0 24 24" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="9" cy="10" r="1.8" fill="currentColor" />
    <path d="M4 18l5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
)

function PartCard({ row, versions, category, data, basis, now, unit, names }: Pick<PageProps, 'data' | 'basis'> & { row: Row; versions: number; category: Category; now: number; unit?: string; names: Record<string, string> }) {
  const { product: p, best } = row
  const last = p.offers.reduce((a, b) => (a.lastSeen > b.lastSeen ? a : b))
  const drop = bestDrop(row, '30d')?.pct ?? null
  const image = best?.image ?? p.offers.find((o) => o.image)?.image
  const [broken, setBroken] = useState(false)
  const specs: [string, string][] = CARD_SPECS[category].flatMap((k): [string, string][] => {
    if (k === 'brand') return p.brand ? [['Manufacturer', p.brand]] : []
    const d = SPECS[category].find((x) => x.key === k)
    const v = p.specs[k]
    return d && v !== null && v !== undefined ? [[d.label, show(v, d.unit)]] : []
  })
  if (unit && row.perUnit !== null) specs.push([unit, formatEuro(row.perUnit)])
  const link = partLink(category, p.id)
  return (
    <li className="card">
      {/* The shop's own picture, linked rather than copied; no referrer, so shops do not learn this site's address. */}
      <a className="card-image" href={link} tabIndex={-1} aria-hidden="true">
        {image && !broken
          ? <img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
          : NO_IMAGE}
      </a>
      <div className="card-body">
        <a className="name" href={link}>
          {p.model && p.name.endsWith(` ${p.model}`)
            ? <><strong>{p.name.slice(0, -p.model.length - 1)}</strong> {versions > 1 && p.familyCore ? p.familyCore : p.model}</>
            : <strong>{p.name}</strong>}
        </a>
        {versions > 1 && <span className="small muted">{versions} versions</span>}
        <div className="card-price">
          {best ? <><Price cents={row.price} /><span className="small muted">at {names[`shop:${best.shop}`]}</span></>
            : isStale(last, now) ? <><Price cents={priceOf(last, data.manifest, basis)} stale /> <StaleNote at={last.lastSeen} /></>
              : <span className="muted">{last.inStock === false ? 'Out of stock' : basis === 'landed' ? 'No estimate' : 'No price'}</span>}
        </div>
        {(drop !== null || row.low) && (
          <div className="row small">{drop !== null && <span className="fall num">Down {drop}%</span>}{row.low && <span className="badge">Lowest tracked</span>}</div>
        )}
        {specs.length > 0 && (
          <dl className={specs.length > 2 ? 'card-specs two' : 'card-specs'}>
            {specs.map(([label, v]) => <div key={label}><dt>{label}</dt><dd className="num">{v}</dd></div>)}
          </dl>
        )}
        <ShopSpark offers={p.offers} rates={data.manifest.rates} shops={data.manifest.shops.map((s) => s.id)} />
        <div className="card-foot small muted num">{row.shops.length ? `${row.shops.length} ${row.shops.length === 1 ? 'shop' : 'shops'}` : 'No current shops'}</div>
      </div>
    </li>
  )
}

/** Every shop's recent prices as one small chart, each in its colour from the part page. */
function ShopSpark({ offers, rates, shops }: { offers: Row['product']['offers']; rates: Record<string, number>; shops: string[] }) {
  const width = 200, height = 36
  const lines = offers.map((o) => ({
    slot: (Math.max(0, shops.indexOf(o.shop)) % 8) + 1,
    end: Date.parse(o.lastSeen),
    points: o.trend.flatMap(([at, price]): [number, number][] => {
      const eur = toEur(price, o.currency, at, rates)
      return eur === null ? [] : [[Date.parse(at), eur]]
    }),
  })).filter((l) => l.points.length)
  if (!lines.length) return null
  const paths = sparkPaths(lines, width, height)
  return (
    <svg className="spark shops" width={width} height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      {paths.map((d, i) => <path key={i} d={d} style={{ stroke: `var(--s${lines[i]!.slot})` }} vectorEffect="non-scaling-stroke" />)}
    </svg>
  )
}
