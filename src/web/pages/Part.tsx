import { useMemo } from 'react'
import { isStale } from '../../derive/prices.ts'
import type { Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { segments } from '../chart.ts'
import { formatDay, formatMoney, formatTime, Notice, Price, ShopLink, ShopPicture, StaleNote } from '../components/bits.tsx'
import { PriceChart, type Series } from '../components/PriceChart.tsx'
import { Title } from '../components/Title.tsx'
import { TrackButton } from '../components/Track.tsx'
import { BuildButton } from '../components/BuildButton.tsx'
import { withPart, lastComparison } from '../compare.ts'
import { useNow } from '../hooks.ts'
import { useAsync } from '../data/useAsync.ts'
import { COLUMNS, SPECS } from '../filters/defs.ts'
import { CATEGORY_NAMES, compareLink, partLink } from '../route.ts'
import { priceOf, toRows } from '../rows.ts'
import { generalSpecs, productInfo, specText } from '../specs.tsx'

const MAX_SERIES = 8

export function Part({ data, reload, category, id }: PageProps & { category: Category; id: string }) {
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
    return <div className="stack"><Title id="part-title" popup>Part not found</Title><Notice title="This part is no longer listed"><p>It may have been matched to another entry since the link was made. Search for it by name.</p><a href={`#/c/${category}`}>Go to {CATEGORY_NAMES[category]}</a></Notice></div>
  }

  const p = value.product
  // Cheapest first; versions with no current price last.
  const versions = toRows(value.versions, manifest, now).map((row) => ({ row }))
    .sort((a, b) => (a.row.price ?? Infinity) - (b.row.price ?? Infinity) || String(a.row.product.version).localeCompare(String(b.row.product.version)))
  const row = toRows([p], manifest, now)[0]!
  const offers = [...p.offers].sort((a, b) => Number(isStale(a, now)) - Number(isStale(b, now)) || Number(b.inStock) - Number(a.inStock)
    || (priceOf(a, manifest) ?? Infinity) - (priceOf(b, manifest) ?? Infinity))
  const low = row.current.find((o) => o.low)?.low
  const image = row.best?.image ?? p.offers.find((o) => o.image)?.image

  const shown = (key: string, unit?: string) => specText(p, key, unit)
  const facts = COLUMNS[category].map((k) => SPECS[category].find((d) => d.key === k)!).filter(Boolean)
  const info = productInfo(p, category)
  const since = p.offers.map((o) => o.since).sort()[0]

  return (
    <div className="part">
      <div className="part-side">
        <div className="part-box card-image part-image"><ShopPicture src={image} /></div>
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
            {generalSpecs(category).map((d) => {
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
          <Title id="part-title" popup>{p.name}</Title>
          <dl className="facts">
            {facts.map((d) => <div key={d.key}><dt>{d.label}</dt><dd className="num">{shown(d.key, d.unit) ?? <span className="muted">Unknown</span>}</dd></div>)}
          </dl>
        </div>

        <div className="part-best">
          {row.best ? (
            <div>
              <div className="small muted">Best price</div>
              <div className="now"><Price cents={row.price} /></div>
              <div className="small muted">via {shop(row.best.shop)?.name}</div>
            </div>
          ) : <span className="muted">No current price in stock</span>}
          {low && <span className="badge">{low.matches ? 'Matches the lowest' : 'Lowest'} since tracking began ({formatDay(low.since)})</span>}
          {row.best && <ShopLink className="button primary" url={row.best.url} host={shop(row.best.shop)?.host ?? ''}>Open at shop</ShopLink>}
          <TrackButton category={category} id={p.id} name={p.name} />
          <BuildButton category={category} id={p.id} name={p.name} />
          <CompareButton category={category} id={p.id} name={p.name} />
        </div>

        <section className="stack" aria-labelledby="shops">
          <h2 id="shops" className="sr">Shops</h2>
          <div className="table-scroll merchants">
            <table>
              <thead><tr><th>Shop</th><th>Availability</th><th>Last checked</th><th className="right">Price</th><th><span className="sr">Link</span></th></tr></thead>
              <tbody>
                {offers.map((o) => {
                  const stale = isStale(o, now)
                  const s = shop(o.shop)
                  return (
                    <tr key={`${o.shop}${o.sku}`}>
                      <td className="merchant">{s?.name ?? o.shop}</td>
                      <td><span className={`stock ${o.inStock ? 'in' : o.inStock === false ? 'out' : ''}`}>{o.inStock === null ? 'Not stated' : o.inStock ? 'In stock' : 'Out of stock'}</span></td>
                      <td className="small">{stale ? <StaleNote at={o.lastSeen} /> : formatTime(o.lastSeen)}</td>
                      <td className="right total"><Price cents={priceOf(o, manifest)} stale={stale} />{o.currency !== 'EUR' && o.price !== null && <div className="small muted num">{formatMoney(o.price, o.currency)}</div>}</td>
                      <td className="right"><ShopLink className="button primary small-button" url={o.url} host={s?.host ?? ''}>Go to shop</ShopLink></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel" aria-labelledby="history">
          <div><h2 id="history">Price history</h2><p className="small muted">In euro, at the exchange rate of the day each price was recorded.{since ? ` Recorded since ${formatDay(since)}.` : ''}</p></div>
          {series.length ? <PriceChart series={series} now={now} /> : <p className="muted">No price has been recorded for this part yet.</p>}
        </section>
      </div>
    </div>
  )
}

/** Compare (T-349): opens the Compare page with this part added to the last comparison of its kind, while it has room. */
function CompareButton({ category, id, name }: { category: Category; id: string; name: string }) {
  const { comparison, added } = withPart(lastComparison(), category, id)
  const there = comparison.ids.includes(id)
  // Compared: already in the comparison; Compare (full): four others are, so it opens without this one.
  const label = there ? (added ? 'Compare' : 'Compared') : 'Compare (full)'
  return <a className="button track-button compare-button" href={compareLink(comparison.category, comparison.ids)} aria-label={`${label}: ${name}`}>{label}</a>
}
