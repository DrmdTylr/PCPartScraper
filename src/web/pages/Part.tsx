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
import { FILTERS } from '../filters/defs.ts'
import { CATEGORY_NAMES } from '../route.ts'
import { priceOf, toRows } from '../rows.ts'

const MAX_SERIES = 8

export function Part({ data, basis, reload, category, id }: PageProps & { category: Category; id: string }) {
  const { manifest } = data
  const now = useNow()
  const { value, error } = useAsync(async () => {
    const product = (await data.category(category)).find((p) => p.id === id) ?? null
    return { product, history: product ? await data.history(category, id) : [] }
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
  const row = toRows([p], manifest, basis, now)[0]!
  const offers = [...p.offers].sort((a, b) => Number(isStale(a, now)) - Number(isStale(b, now)) || Number(b.inStock) - Number(a.inStock)
    || (priceOf(a, manifest, basis) ?? Infinity) - (priceOf(b, manifest, basis) ?? Infinity))
  const low = row.current.find((o) => o.low)?.low
  const since = p.offers.map((o) => o.since).sort()[0]
  const specs = FILTERS[category].filter((d) => d.key !== 'perUnit' && p.specs[d.key] !== null && p.specs[d.key] !== undefined)

  return (
    <div className="stack">
      <div className="part-top">
        <div className="stack">
          <a href={`#/c/${category}`}>{CATEGORY_NAMES[category]}</a>
          <Title>{p.name}</Title>
          {low && <span><span className="badge">{low.matches ? 'Matches the lowest' : 'Lowest'} since tracking began ({formatDay(low.since)})</span></span>}
        </div>
        {row.best ? (
          <div className="row">
            <div><div className="now"><Price cents={row.price} /></div><div className="small muted">{basis === 'landed' ? 'estimate to Ireland, from ' : 'at '}{shop(row.best.shop)?.name}</div></div>
            <ShopLink className="button primary" url={row.best.url} host={shop(row.best.shop)?.host ?? ''}>Open at shop</ShopLink>
          </div>
        ) : <span className="muted">{basis === 'landed' ? 'No estimate available' : 'No current price in stock'}</span>}
      </div>

      <section className="panel" aria-labelledby="history">
        <div><h2 id="history">Price history</h2><p className="small muted">In euro, at the exchange rate of the day each price was recorded.{since ? ` Recorded since ${formatDay(since)}.` : ''}</p></div>
        {series.length ? <PriceChart series={series} now={now} /> : <p className="muted">No price has been recorded for this part yet.</p>}
      </section>

      <section className="stack" aria-labelledby="shops">
        <h2 id="shops">Shops</h2>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Shop</th><th className="right">Shop price</th><th className="right">To Ireland (estimate)</th><th>Stock</th><th>Last checked</th></tr></thead>
            <tbody>
              {offers.map((o) => {
                const stale = isStale(o, now)
                const estimate = o.price === null ? null : landed(o.price, o.currency, o.lastSeen, manifest.delivery[o.shop], manifest.rates)
                return (
                  <tr key={`${o.shop}${o.sku}`}>
                    <td><ShopLink url={o.url} host={shop(o.shop)?.host ?? ''}>{shop(o.shop)?.name ?? o.shop}</ShopLink></td>
                    <td className="right"><Price cents={priceOf(o, manifest, 'shop')} stale={stale} />{o.currency !== 'EUR' && o.price !== null && <div className="small muted num">{formatMoney(o.price, o.currency)}</div>}</td>
                    <td className="right">{estimate ? <><Price cents={estimate.total} stale={stale} /><div className="small muted num">{estimate.lines.slice(1).map(([l, v]) => `${l} ${formatEuro(v)}`).join(', ')}</div></> : <span className="muted">Not known</span>}</td>
                    <td>{o.inStock === null ? 'Not stated' : o.inStock ? 'In stock' : 'Out of stock'}</td>
                    <td>{stale ? <StaleNote at={o.lastSeen} /> : formatTime(o.lastSeen)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="small muted"><a href="#/about">How the estimate to Ireland works</a></p>
      </section>

      {specs.length > 0 && (
        <section className="panel" aria-labelledby="specs">
          <h2 id="specs">Specifications</h2>
          <dl className="specs">
            {specs.map((d) => {
              const v = p.specs[d.key]
              return <div key={d.key}><dt>{d.label}</dt><dd className="num">{v === true ? 'Yes' : v === false ? 'No' : `${v}${d.unit ? ` ${d.unit}` : ''}`}</dd></div>
            })}
          </dl>
        </section>
      )}
    </div>
  )
}
