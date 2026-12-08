import { useMemo, useState } from 'react'
import { isStale, WINDOWS, type Window } from '../../derive/prices.ts'
import { CATEGORIES } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { formatDay, formatEuro, formatMoney, formatTime, Notice, Price, ShopPicture, Spark } from '../components/bits.tsx'
import { Title } from '../components/Title.tsx'
import { useAsync } from '../data/useAsync.ts'
import { useNow } from '../hooks.ts'
import { MENU_NAMES, MENU_PARTS, partLink } from '../route.ts'
import { priceOf, toRows } from '../rows.ts'
import { useAccount } from '../data/account.ts'
import { trackedIds } from '../lists.ts'
import { saved } from '../saved.ts'
import type { Category } from '../../shared/types.ts'

/** Smaller falls are left off the page. */
const MIN_PCT = 5
type Period = Window | 'all'
const LABELS: Record<Period, string> = { '24h': '24 hours', '7d': '7 days', '30d': '30 days', '90d': '90 days', all: 'All Time' }
/** The wireframe's period names (T-249). */
const PERIODS: [Period, string][] = [['24h', '24Hr'], ['7d', '7 Days'], ['30d', '30 Days'], ['90d', '90 Days'], ['all', 'All Time']]
const COUNTRY_NAMES: [string, string][] = [['DE', 'Germany'], ['GB', 'UK'], ['IE', 'Ireland']]
/** A shop as its web address, as the wireframe writes it: "Amazon.de", "Alternate.de". */
const address = (host: string) => { const h = host.replace(/^www\./, ''); return h.charAt(0).toUpperCase() + h.slice(1) }
type Key = 'name' | 'shop' | 'price' | 'was' | 'pct' | 'trend'
/** Key and heading; all left-aligned. The trend line is not sorted by. */
const COLUMNS: [Key, string][] = [['name', 'Part'], ['shop', 'Shop'], ['price', 'Now'], ['was', 'Was'], ['pct', 'Drop'], ['trend', 'Trend']]

export function Drops({ data, reload }: PageProps) {
  const { manifest } = data
  const [window, setWindow] = useState<Period>('7d')
  const [shop, setShop] = useState('')
  const [country, setCountry] = useState('')
  const [part, setPart] = useState<Category | ''>('')
  const now = useNow()
  const { value, error } = useAsync(async () => (await Promise.all(CATEGORIES.map((c) => data.category(c)))).flat(), [data], reload, manifest.buildId)
  const names = useMemo(() => new Map(manifest.shops.map((s) => [s.id, address(s.host)])), [manifest])
  const countryOf = useMemo(() => new Map(manifest.shops.map((s) => [s.id, s.country])), [manifest])
  // Only my tracked parts (T-127): tracked parts and today's watch matches.
  const account = useAccount()
  const [mineOnly, setMineOnly] = useState(() => saved.get('drops-mine') === '1')
  const mine = useMemo(() => {
    if (!account || !value) return null
    const rowsBy: Partial<Record<Category, ReturnType<typeof toRows>>> = {}
    for (const c of CATEGORIES) rowsBy[c] = toRows(value.filter((p) => p.category === c), manifest, now)
    return trackedIds(account.lists, rowsBy, account.builds ?? [])
  }, [account, value, manifest, now])
  const tracked = useMemo(() => new Set(account?.lists.flatMap((l) => l.items.flatMap((i) => (i.partId ? [i.partId] : []))) ?? []), [account])
  const onlyMine = mineOnly && mine !== null

  const list = useMemo(() => (value ?? []).flatMap((p) => (onlyMine && !mine.has(p.id)) || (part && p.category !== part) ? [] : p.offers.flatMap((o) => {
    if ((shop && o.shop !== shop) || (country && countryOf.get(o.shop) !== country)) return []
    const drop = window === 'all' ? o.dropAll ?? null : o.drops[window]
    return drop && drop.pct > MIN_PCT && !isStale(o, now) ? [{ p, o, drop }] : []
  })).sort((a, b) => b.drop.pct - a.drop.pct).slice(0, 100), [value, window, now, onlyMine, mine, part, shop, country, countryOf])
  const filtered = !!(shop || country || part)
  // Biggest fall first, as the page is named; any heading sorts by its column instead.
  const [sort, setSort] = useState<{ key: Key; up: boolean }>({ key: 'pct', up: false })
  const sorted = useMemo(() => {
    const rows = list.map((r) => {
      const euro = priceOf(r.o, manifest)
      // What it was, in euro at today's rate, so shops in pounds sort among the rest.
      return { ...r, euro, was: euro === null ? null : Math.round(euro * r.drop.from / r.drop.to), shop: names.get(r.o.shop) ?? r.o.shop }
    })
    const value = (r: (typeof rows)[number]): string | number | null =>
      sort.key === 'name' ? r.p.name : sort.key === 'shop' ? r.shop : sort.key === 'price' ? r.euro : sort.key === 'was' ? r.was : r.drop.pct
    return rows.sort((a, b) => {
      const x = value(a), y = value(b)
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
      const d = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number)
      return sort.up ? d : -d
    })
  }, [list, sort, manifest, names])
  const first = useMemo(() => (value ?? []).flatMap((p) => p.offers.map((o) => o.since)).sort()[0], [value])
  const age = first ? (Date.parse(manifest.builtAt) - Date.parse(first)) / 86_400_000 : 0

  const pick = (label: string, value: string, set: (v: string) => void, options: [string, string][], all: string) => (
    <div className="section">
      <label className="drops-filter">
        <span>{label}</span>
        <select value={value} onChange={(e) => set(e.target.value)}>
          <option value="">{all}</option>
          {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
        </select>
      </label>
    </div>
  )
  const since = (w: Period) => (w === 'all' ? 'since tracking began' : `in the last ${LABELS[w]}`)
  return (
    <div className="category drops-page">
      <section className="filters" aria-label="Filters">
        <div className="filters-head"><h2>Filters</h2>
          {(filtered || window !== '7d') && <button type="button" className="plain" onClick={() => { setWindow('7d'); setShop(''); setCountry(''); setPart('') }}>Clear all</button>}
        </div>
        <fieldset className="section">
          <legend className="drops-legend">Period</legend>
          <div className="option-rows">
            {PERIODS.map(([w, text]) => (
              <label className="check" key={w}><input type="radio" name="period" checked={window === w} onChange={() => setWindow(w)} />{text}</label>
            ))}
          </div>
        </fieldset>
        {account && (
          <div className="section">
            <label className="check">
              <input type="checkbox" checked={mineOnly} onChange={(e) => { setMineOnly(e.target.checked); saved.set('drops-mine', e.target.checked ? '1' : '0') }} />
              My tracked parts only
            </label>
          </div>
        )}
        {pick('Shop', shop, setShop, manifest.shops.map((s) => [s.id, address(s.host)] as [string, string]).sort((a, b) => a[1].localeCompare(b[1])), 'All shops')}
        {pick('Country', country, setCountry, COUNTRY_NAMES.filter(([c]) => manifest.shops.some((s) => s.country === c)), 'All countries')}
        {pick('Part', part, (v) => setPart(v as Category | ''), MENU_PARTS.map((c) => [c, MENU_NAMES[c]] as [string, string]), 'All parts')}
      </section>
      <div className="stack">
      <Title>Biggest Price Drops</Title>
      {error && <Notice title="The drops could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
      {!value && !error && <Notice title="Loading" />}
      {value && list.length === 0 && onlyMine ? (
        <Notice title={`None of your tracked parts dropped ${since(window)}`}>
          <p>{mine.size ? 'Try a longer period, or turn off "My tracked parts only".' : 'You track no parts yet: use Track on a part, or Save as watch on a category page.'}</p>
        </Notice>
      ) : value && list.length === 0 && (window !== 'all' && !filtered && age < WINDOWS[window] && first ? (
        <Notice title={`Not enough history for ${LABELS[window]} yet`}>
          <p>Prices have been recorded since {formatDay(first)}. Drops over {LABELS[window]} appear once that much history exists.</p>
        </Notice>
      ) : (
        <Notice title={`Nothing has dropped ${since(window)}${filtered ? ' with these filters' : ''}`}><p>Only falls of more than 5% (and at least 5 in the shop's currency), on parts in stock and checked within 24 hours, are listed. Try a longer period{filtered ? ' or fewer filters' : ''}.</p></Notice>
      ))}
      {list.length > 0 && (
        <div className="table-scroll drops">
          <table>
            <thead>
              <tr>
                {COLUMNS.map(([k, label]) => (
                  <th key={k} className={k === 'trend' ? undefined : 'sortable'} aria-sort={k === sort.key ? (sort.up ? 'ascending' : 'descending') : undefined}>
                    {k === 'trend' ? label : (
                      <button type="button" onClick={() => setSort({ key: k, up: k === sort.key ? !sort.up : k === 'name' || k === 'shop' })}>
                        {label}{k === sort.key && <span aria-hidden="true">{sort.up ? ' ▲' : ' ▼'}</span>}
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map(({ p, o, drop, euro, was }) => (
                <tr key={`${p.id}${o.shop}${o.sku}`}>
                  <td>
                    <div className="drop-part">
                      <div className="card-image drop-image"><ShopPicture src={o.image ?? p.offers.find((x) => x.image)?.image} lazy /></div>
                      <div>
                        <a className="name" href={partLink(p.category, p.id)}>{p.name}</a>
                        {tracked.has(p.id) && <span className="badge tracked">Tracked</span>}
                        {o.low && <div><span className="badge">{o.low.matches ? 'Matches the lowest' : 'Lowest'} since tracking began ({formatDay(o.low.since)})</span></div>}
                      </div>
                    </div>
                  </td>
                  <td><div>{names.get(o.shop) ?? o.shop}</div><div className="small muted">checked {formatTime(o.lastSeen)}</div></td>
                  <td className="now">
                    {euro === null ? <span className="price">{formatMoney(drop.to, o.currency)}</span> : <Price cents={euro} />}
                    {euro !== null && o.currency !== 'EUR' && <div className="small muted num">{formatMoney(drop.to, o.currency)}</div>}
                  </td>
                  <td className="was num">
                    {was === null ? formatMoney(drop.from, o.currency) : formatEuro(was)}
                    {was !== null && o.currency !== 'EUR' && <div className="small muted">{formatMoney(drop.from, o.currency)}</div>}
                  </td>
                  <td><span className="fall num">Down {drop.pct}%</span></td>
                  <td className="drop-trend"><Spark trend={o.trend} end={o.lastSeen} down width={160} height={40} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </div>
    </div>
  )
}
