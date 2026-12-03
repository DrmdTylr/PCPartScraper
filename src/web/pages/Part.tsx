import { useMemo } from 'react'
import { isStale } from '../../derive/prices.ts'
import { landed } from '../../shared/landed.ts'
import type { Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { segments } from '../chart.ts'
import { formatDay, formatEuro, formatMoney, formatTime, Notice, Price, ShopLink, StaleNote } from '../components/bits.tsx'
import { PriceChart, type Series } from '../components/PriceChart.tsx'
import { Title } from '../components/Title.tsx'
import { useNow } from '../hooks.ts'
import { useAsync } from '../data/useAsync.ts'
import { COLUMNS, SPECS } from '../filters/defs.ts'
import { CATEGORY_NAMES, partLink } from '../route.ts'
import { priceOf, toRows } from '../rows.ts'

const MAX_SERIES = 8

export function Part({ data, basis, reload, category, id }: PageProps & { category: Category; id: string }) {
  const { manifest } = data
  const now = useNow()
  const { value, error } = useAsync(async () => {
    const all = await data.category(category)
    const product = all.find((p) => p.id === id) ?? null
    const versions = product?.family ? all.filter((p) => p.family === product.family) : []
    return { product, versions, history: product ? await data.history(category, id) : [] }
  }, [data, category, id], reload, manifest.buildId)
  const shop = (s: string) => manifest.shops.find((x) => x.id === s)

  const series = useMemo((): Series[] => {
    if (!value?.product) return []
    // Colour belongs to the shop, so it is the same on every part.
    return value.product.offers.flatMap((o): Series[] => {
      const slot = manifest.shops.findIndex((s) => s.id === o.shop) + 1
      const points = value.history.find((h) => h.shop === o.shop && h.sku === o.sku)?.points ?? []
      const list = segments(points, o.currency, manifest.rates, o.lastSeen)
      const twice = value.product!.offers.filter((x) => x.shop === o.shop).length > 1
      return list.length && slot >= 1 && slot <= MAX_SERIES
        ? [{ id: `${o.shop}:${o.sku}`, name: `${shop(o.shop)?.name ?? o.shop}${twice ? ` ${o.sku.slice(-5)}` : ''}`, slot, segments: list }] : []
    })
  }, [value, manifest])

  if (error) return <Notice title="This part could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>
  if (!value) return <Notice title="Loading" />
  if (!value.product) {
    return <div className="stack"><Title>Part not found</Title><Notice title="This part is no longer listed"><p>It may have been matched to another entry since the link was made. Search for it by name.</p><a href={`#/c/${category}`}>Go to {CATEGORY_NAMES[category]}</a></Notice></div>
  }

  const p = value.product
  // Cheapest first; versions with no current price last.
  const versions = toRows(value.versions, manifest, basis, now).map((row) => ({ row }))
    .sort((a, b) => (a.row.price ?? Infinity) - (b.row.price ?? Infinity) || String(a.row.product.version).localeCompare(String(b.row.product.version)))
  const row = toRows([p], manifest, basis, now)[0]!
  const offers = [...p.offers].sort((a, b) => Number(isStale(a, now)) - Number(isStale(b, now)) || Number(b.inStock) - Number(a.inStock)
    || (priceOf(a, manifest, basis) ?? Infinity) - (priceOf(b, manifest, basis) ?? Infinity))
  const low = row.current.find((o) => o.low)?.low
  const since = p.offers.map((o) => o.since).sort()[0]

  const shown = (key: string, unit?: string): string | null => {
    const v = p.specs[key] ?? p.filters[key]?.join(', ') ?? null
    return v === null || v === undefined || v === '' ? null : v === true ? 'Yes' : v === false ? 'No' : `${v}${unit && typeof v === 'number' ? ` ${unit}` : ''}`
  }
  const facts = COLUMNS[category].map((k) => SPECS[category].find((d) => d.key === k)!).filter(Boolean)
  const info: [string, string | null][] = [
    ['Manufacturer', p.brand || null], ['Model', p.model ?? null], ['Category', CATEGORY_NAMES[category]],
    ['Shops', String(new Set(p.offers.map((o) => o.shop)).size)], ['Tracked since', since ? formatDay(since) : null],
  ]

  return (
    <div className="part">
      <div className="part-side">
        {versions.length > 1 && (
          <nav className="part-box" aria-labelledby="versions">
            <h2 id="versions" className="part-box-head">Versions ({versions.length})</h2>
            <ul className="versions">
              {versions.map((v) => (
                <li key={v.row.id}>
                  <a href={partLink(category, v.row.id)} aria-current={v.row.id === p.id ? 'page' : undefined}>
                    <span className="version-name">{v.row.product.version}</span>
                    <span className="small muted">{v.row.shops.map((s) => shop(s)?.name ?? s).join(', ') || 'No current price'}</span>
                  </a>
                  <Price cents={v.row.price} />
                </li>
              ))}
            </ul>
          </nav>
        )}
        <details className="part-box" open>
          <summary>General specifications</summary>
          <dl className="part-specs">
            {SPECS[category].filter((d) => d.key !== 'perUnit').map((d) => {
              const v = shown(d.key, d.unit)
              return <div key={d.key}><dt>{d.label}</dt><dd className={v === null ? 'muted' : 'num'}>{v ?? 'Unknown'}</dd></div>
            })}
          </dl>
        </details>
        <details className="part-box" open>
          <summary>Product information</summary>
          <dl className="part-specs">
            {info.map(([label, v]) => <div key={label}><dt>{label}</dt><dd className={v === null ? 'muted' : ''}>{v ?? 'Unknown'}</dd></div>)}
          </dl>
        </details>
      </div>

      <div className="part-main">
        <div className="stack part-head">
          <a className="chip" href={`#/c/${category}`}>{CATEGORY_NAMES[category]}</a>
          <Title>{p.name}</Title>
          <dl className="facts">
            {facts.map((d) => <div key={d.key}><dt>{d.label}</dt><dd className="num">{shown(d.key, d.unit) ?? <span className="muted">Unknown</span>}</dd></div>)}
          </dl>
        </div>

        <div className="part-best">
          {row.best ? (
            <div>
              <div className="small muted">{basis === 'landed' ? 'Best estimate to Ireland' : 'Best price'}</div>
              <div className="now"><Price cents={row.price} /></div>
              <div className="small muted">via {shop(row.best.shop)?.name}</div>
            </div>
          ) : <span className="muted">{basis === 'landed' ? 'No estimate available' : 'No current price in stock'}</span>}
          {low && <span className="badge">{low.matches ? 'Matches the lowest' : 'Lowest'} since tracking began ({formatDay(low.since)})</span>}
          {row.best && <ShopLink className="button primary" url={row.best.url} host={shop(row.best.shop)?.host ?? ''}>Open at shop</ShopLink>}
        </div>

        <section className="stack" aria-labelledby="shops">
          <h2 id="shops" className="sr">Shops</h2>
          <div className="table-scroll merchants">
            <table>
              <thead><tr><th>Shop</th><th>Availability</th><th>Last checked</th><th className="right">To Ireland (estimate)</th><th className="right">Price</th><th><span className="sr">Link</span></th></tr></thead>
              <tbody>
                {offers.map((o) => {
                  const stale = isStale(o, now)
                  const estimate = o.price === null ? null : landed(o.price, o.currency, o.lastSeen, manifest.delivery[o.shop], manifest.rates)
                  const s = shop(o.shop)
                  return (
                    <tr key={`${o.shop}${o.sku}`}>
                      <td className="merchant">{s?.name ?? o.shop}</td>
                      <td><span className={`stock ${o.inStock ? 'in' : o.inStock === false ? 'out' : ''}`}>{o.inStock === null ? 'Not stated' : o.inStock ? 'In stock' : 'Out of stock'}</span></td>
                      <td className="small">{stale ? <StaleNote at={o.lastSeen} /> : formatTime(o.lastSeen)}</td>
                      <td className="right"><span className="m-label small muted">To Ireland: </span>{estimate ? <><Price cents={estimate.total} stale={stale} /><div className="small muted num">{estimate.lines.slice(1).map(([l, v]) => `${l} ${formatEuro(v)}`).join(', ')}</div></> : <span className="muted">Not known</span>}</td>
                      <td className="right total"><Price cents={priceOf(o, manifest, 'shop')} stale={stale} />{o.currency !== 'EUR' && o.price !== null && <div className="small muted num">{formatMoney(o.price, o.currency)}</div>}</td>
                      <td className="right"><ShopLink className="button primary small-button" url={o.url} host={s?.host ?? ''}>Go to shop</ShopLink></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="small muted"><a href="#/about">How the estimate to Ireland works</a></p>
        </section>

        <section className="panel" aria-labelledby="history">
          <div><h2 id="history">Price history</h2><p className="small muted">In euro, at the exchange rate of the day each price was recorded.{since ? ` Recorded since ${formatDay(since)}.` : ''}</p></div>
          {series.length ? <PriceChart series={series} now={now} /> : <p className="muted">No price has been recorded for this part yet.</p>}
        </section>
      </div>
    </div>
  )
}
