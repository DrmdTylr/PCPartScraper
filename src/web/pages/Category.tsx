import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useMedia, useNow } from '../hooks.ts'
import { isStale } from '../../derive/prices.ts'
import type { Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { formatEuro, Notice, Price, ShopPicture, StaleNote } from '../components/bits.tsx'
import { sparkPaths } from '../chart.ts'
import { toEur } from '../../shared/euro.ts'
import { FilterPanel } from '../components/FilterPanel.tsx'
import { backToTitle, Title } from '../components/Title.tsx'
import { useAsync } from '../data/useAsync.ts'
import { TrackButton, WatchButton } from '../components/Track.tsx'
import { add, BuildButton, setChoosing, useChoosing } from '../components/BuildButton.tsx'
import { useAccount } from '../data/account.ts'
import { useDraft } from '../draft.ts'
import { CardMenu } from '../components/CardMenu.tsx'
import { CompareButton } from '../components/CompareButton.tsx'
import { slotName, slotPhrase } from '../builds.ts'
import { buildLink } from '../route.ts'
import { describeQuery } from '../lists.ts'
import { applyFilters, bestDrop, cleanQuery, DEFAULT_SORT, emptyQuery, facetCounts, parseQuery, rangeBounds, sortRows, toQuery, type Query } from '../facets.ts'
import { CARD_SPECS, FILTERS, SPECS, UNIT_NAMES } from '../filters/defs.ts'
import { CATEGORY_NAMES, partLink } from '../route.ts'
import { priceOf, toRows, type Row } from '../rows.ts'
import type { Bench } from '../../bench/bench.ts'
import type { Parts } from '../compat.ts'
import { fitOf, fitRank, type Fit } from '../fit.ts'

/**
 * Shown in a pop-up over a build while choosing its part (T-309): the filters and sort are kept in the pop-up, not the
 * address, and parts that fit the build's other parts come first.
 */
export type Picker = { parts: Parts; bench: Bench | null; many: boolean }
/**
 * Shown in a pop-up over the Compare page (T-353), and while choosing a part for a build (T-390): the whole card adds
 * that part. Taken parts are already there and read as the badge; action names the adding for screen readers.
 */
export type ComparePick = { taken: string[]; onAdd: (id: string, name: string) => void; badge?: string; action?: string; there?: string }

const PAGE_SIZE = 50
const COUNTRIES: Record<string, string> = { GB: 'United Kingdom', IE: 'Ireland', DE: 'Germany' }
const show = (v: unknown, unit?: string) => (v === null || v === undefined ? '' : `${v === true ? 'Yes' : v === false ? 'No' : v}${unit ? ` ${unit}` : ''}`)

export function CategoryPage({ data, reload, category, query: address, picker, compare }: PageProps & { category: Category; query: string; picker?: Picker; compare?: ComparePick }) {
  const defs = FILTERS[category]
  const { value, error } = useAsync(() => data.category(category), [data, category], reload, data.manifest.buildId)
  const narrow = useMedia('(max-width: 860px)')
  const dialog = useRef<HTMLDialogElement>(null)
  const now = useNow()
  const choosing = useChoosing()
  const account = useAccount()
  const [addError, setAddError] = useState<string | null>(null)
  // While choosing a part for a build, a card adds itself to it, as in Compare's pop-up (T-390).
  // Build 0 is the new build, kept in the tab until Save As (T-407).
  const draft = useDraft()
  const there = choosing?.category !== category ? undefined : choosing.build === 0 ? draft ?? undefined : account?.builds?.find((b) => b.id === choosing.build)
  const pick: ComparePick | undefined = compare ?? (account && choosing?.category === category ? {
    // Memory and storage take several, so the same kit can be added again.
    taken: ['ram', 'storage'].includes(category) ? [] : there?.items.filter((i) => i.category === category).map((i) => i.partId) ?? [],
    onAdd: (id, name) => { setAddError(null); add(account, choosing.build, category, id, name).catch((e: Error) => setAddError(e.message)) },
    badge: 'In the build', action: 'add to the build', there: 'in the build',
  } : undefined)
  const [kept, setKept] = useState('')
  // In a pop-up the filters and sort stay in the pop-up, not the address.
  const popup = !!picker || !!compare
  const text = popup ? kept : address

  const rows = useMemo(() => (value ? toRows(value, data.manifest, now) : []), [value, data, now])
  const query = useMemo(() => {
    const q = parseQuery(text, defs)
    return rows.length ? cleanQuery(q, rows, defs) : q
  }, [text, rows, defs])
  const [typed, setTyped] = useState(query.q)
  useEffect(() => setTyped(query.q), [query.q])

  const counts = useMemo(() => facetCounts(rows, query, defs), [rows, query, defs])
  const bounds = useMemo(() => rangeBounds(rows, ['price', ...defs.filter((d) => d.kind === 'range').map((d) => d.key)]), [rows, defs])
  const fits = useMemo(() => (picker ? new Map(rows.map((r) => [r.id, fitOf(picker.parts, category, r.product, picker.many, picker.bench)])) : null),
    [rows, picker, category])
  const found = useMemo(() => {
    const sorted = sortRows(applyFilters(rows, query, defs), query.sort)
    // Stable: within each group the chosen sort holds.
    return fits ? sorted.map((r, i) => [r, fitRank(fits.get(r.id)!), i] as const).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(([r]) => r) : sorted
  }, [rows, query, defs, fits])
  const cards = useMemo(() => byFamily(found), [found])
  const total = useMemo(() => byFamily(rows).length, [rows])
  const pages = Math.max(1, Math.ceil(cards.length / PAGE_SIZE))
  const page = Math.min(query.page, pages)
  const names = useMemo(() => Object.fromEntries([
    ...data.manifest.shops.map((s) => [`shop:${s.id}`, s.name]), ...Object.entries(COUNTRIES).map(([k, v]) => [`country:${k}`, v]),
  ]), [data])

  const go = (q: Query, replace = false) => {
    const s = toQuery(q)
    if (popup) return setKept(s)
    const hash = `#/c/${category}${s ? `?${s}` : ''}`
    if (!replace) location.hash = hash
    else {
      history.replaceState(null, '', hash)
      dispatchEvent(new HashChangeEvent('hashchange'))
    }
  }
  const turnTo = (n: number) => {
    go({ ...query, page: n })
    if (popup) document.getElementById('picker-title')?.scrollIntoView()
    else backToTitle()
  }
  const panel = (done?: ReactNode) => (
    <FilterPanel defs={defs} query={query} counts={counts} names={names} bounds={bounds} onChange={(q) => go(q, true)}
      onClear={() => go({ ...emptyQuery(), sort: query.sort })} done={done} />
  )
  const unit = UNIT_NAMES[category]
  return (
    <div className="category">
      {narrow ? (
        <dialog ref={dialog} className="drawer" aria-label="Filters">{panel(<button type="button" className="primary" onClick={() => dialog.current?.close()}>Go back to {cards.length} parts</button>)}</dialog>
      ) : panel()}
      <div className="stack">
        <div className="row toolbar">
          {popup ? <h2 id="picker-title" tabIndex={-1}>{CATEGORY_NAMES[category]}</h2> : <Title>{CATEGORY_NAMES[category]}</Title>}
          {value && <span className="muted num" role="status">{cards.length} of {total} parts</span>}
          {narrow && <button type="button" onClick={() => dialog.current?.showModal()}>Filters</button>}
          {!popup && <WatchButton category={category} query={toQuery({ ...query, page: 1, sort: DEFAULT_SORT })} label={describeQuery(category, query, names)} />}
          <label className="sort">Sort by <select value={query.sort} onChange={(e) => go({ ...query, page: 1, sort: e.target.value })}>
              <option value="-shops">Most popular</option><option value="price">Lowest price</option><option value="-price">Highest price</option>
              <option value="-drop">Biggest 30 day drop</option><option value="name">Name</option>{unit && <option value="perUnit">{unit}</option>}
              {!["price", "-price", "-drop", "name", "-shops", ...(unit ? ["perUnit"] : [])].includes(query.sort) && <option value={query.sort}>Other</option>}
            </select></label>
          <form role="search" className="find" onSubmit={(e) => { e.preventDefault(); go({ ...query, page: 1, q: typed.trim() }) }}>
            <label className="sr" htmlFor="q">Search {CATEGORY_NAMES[category]}</label>
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            <input id="q" type="search" placeholder="Search by name" value={typed} onChange={(e) => { setTyped(e.target.value); go({ ...query, page: 1, q: e.target.value }, true) }} />
          </form>
        </div>
        {!compare && choosing?.category === category && (
          <div className="notice choosing" role="status">
            <strong>Choosing {slotPhrase(slotName(category))} for {choosing.name}</strong>
            <span>Click the part you want to add it.{picker && ' Parts that fit the rest of the build come first.'}</span>
            {!picker && (
              <div className="row">
                <a href={buildLink(choosing.build)}>Back to the build</a>
                <button type="button" className="plain" onClick={() => setChoosing(null)}>Stop choosing</button>
              </div>
            )}
            {addError && <p className="track-error" role="alert">{addError}</p>}
          </div>
        )}
        {error && <Notice title="These parts could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
        {!value && !error && <Notice title="Loading" />}
        {value && !found.length && (
          <Notice title="No parts match these filters"><button type="button" onClick={() => go(emptyQuery())}>Clear all filters</button></Notice>
        )}
        {found.length > 0 && (
          <ul className="cards">
            {cards.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(({ row: r, versions }) => <PartCard key={r.id} row={r} versions={versions} category={category} data={data} now={now} unit={unit} names={names} fit={fits?.get(r.id)} compare={pick} />)}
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

function PartCard({ row, versions, category, data, now, unit, names, fit, compare }: Pick<PageProps, 'data'> & { row: Row; versions: number; category: Category; now: number; unit?: string; names: Record<string, string>; fit?: Fit; compare?: ComparePick }) {
  const { product: p, best } = row
  const last = p.offers.reduce((a, b) => (a.lastSeen > b.lastSeen ? a : b))
  const drop = bestDrop(row, '30d')?.pct ?? null
  const image = best?.image ?? p.offers.find((o) => o.image)?.image
  // Every card in a category shows the same specs; an unknown one reads N/A, so the cards line up.
  const specs: [string, ReactNode | null][] = CARD_SPECS[category].flatMap((k): [string, ReactNode | null][] => {
    if (k === 'brand') return [['Manufacturer', p.brand || null]]
    const d = SPECS[category].find((x) => x.key === k)
    if (!d) return []
    const v = p.specs[k]
    // The SPL tier is a round badge in the tier's colour, as on the filter's tiles.
    if (k === 'splTier' && typeof v === 'string' && v) return [[d.label, <span className={`tier-badge tier-bg-${v[0]}`}>{v}</span>]]
    return [[d.label, v !== null && v !== undefined && v !== '' ? show(v, d.unit) : null]]
  })
  if (unit) specs.push([unit, row.perUnit !== null ? formatEuro(row.perUnit) : null])
  const link = partLink(category, p.id)
  const taken = !!compare?.taken.includes(p.id)
  const title = p.model && p.name.endsWith(` ${p.model}`)
    ? <><strong>{p.name.slice(0, -p.model.length - 1)}</strong> {versions > 1 && p.familyCore ? p.familyCore : p.model}</>
    : <strong>{p.name}</strong>
  return (
    // In Compare's pop-up (T-355) the whole card adds the part: its name is the button, the picture is not a link.
    <li className={taken ? 'card compare-card taken' : compare ? 'card compare-card' : 'card'} onClick={compare && !taken ? () => compare.onAdd(p.id, p.name) : undefined}>
      {compare ? <span className="card-image"><ShopPicture src={image} lazy /></span>
        : <a className="card-image" href={link} tabIndex={-1} aria-hidden="true"><ShopPicture src={image} lazy /></a>}
      <div className="card-track">
        {compare ? (taken && <span className="badge">{compare.badge ?? 'Compared'}</span>)
          // Build, Track and Compare sit behind More options (T-388).
          : <CardMenu name={p.name}><BuildButton category={category} id={p.id} name={p.name} /><TrackButton category={category} id={p.id} name={p.name} /><CompareButton category={category} id={p.id} name={p.name} /></CardMenu>}
      </div>
      <div className="card-body">
        {compare ? (
          <button type="button" className="name card-add" disabled={taken} aria-label={`${p.name}, ${taken ? compare.there ?? 'in the comparison' : compare.action ?? 'add to compare'}`}
            onClick={(e) => { e.stopPropagation(); compare.onAdd(p.id, p.name) }}>{title}</button>
        ) : <a className="name" href={link}>{title}</a>}
        <div className="card-price">
          {best ? <><Price cents={row.price} /><span className="small muted">at {names[`shop:${best.shop}`]}</span></>
            // A product no shop has in stock reads Out of stock, even when the shop has since dropped it (T-337).
            : last.inStock === false ? <span className="muted">Out of stock</span>
              : isStale(last, now) ? <><Price cents={priceOf(last, data.manifest)} stale /> <StaleNote at={last.lastSeen} /></>
                : <span className="muted">No price</span>}
        </div>
        <div className="row small card-flags">{drop !== null && <span className="fall num">Down {drop}%</span>}{row.low && <span className="badge">Lowest tracked</span>}</div>
        {fit?.status === 'pass' && <div className="small fit-note pass">✓ Fits the build</div>}
        {fit?.status === 'fail' && <div className="small fit-note fail">⚠ {fit.fails[0]!.why}</div>}
        {specs.length > 0 && (
          <dl className={specs.length > 2 ? 'card-specs two' : 'card-specs'}>
            {specs.map(([label, v]) => <div key={label}><dt>{label}</dt>{v === null ? <dd className="muted">N/A</dd> : <dd className="num">{v}</dd>}</div>)}
          </dl>
        )}
        <ShopSpark offers={p.offers} rates={data.manifest.rates} shops={data.manifest.shops.map((s) => s.id)} />
        <div className="card-foot small muted num">
          <span>{row.shops.length ? `${row.shops.length} ${row.shops.length === 1 ? 'shop' : 'shops'}` : 'No current shops'}</span>
          <span>{versions} {versions === 1 ? 'version' : 'versions'}</span>
        </div>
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
  // An empty box keeps the card the same shape as its neighbours.
  if (!lines.length) return <div className="spark-box"><span className="small muted">No price line yet</span></div>
  const paths = sparkPaths(lines, width, height)
  return (
    <div className="spark-box"><svg className="spark shops" width={width} height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      {paths.map((d, i) => <path key={i} d={d} style={{ stroke: `var(--s${lines[i]!.slot})` }} vectorEffect="non-scaling-stroke" />)}
    </svg></div>
  )
}
