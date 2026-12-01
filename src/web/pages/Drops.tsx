import { useMemo, useState } from 'react'
import { isStale, WINDOWS, type Window } from '../../derive/prices.ts'
import { CATEGORIES } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { formatDay, formatEuro, formatMoney, formatTime, Notice, Price, Segmented, Spark } from '../components/bits.tsx'
import { Title } from '../components/Title.tsx'
import { useAsync } from '../data/useAsync.ts'
import { useNow } from '../hooks.ts'
import { partLink } from '../route.ts'
import { priceOf } from '../rows.ts'

const LABELS: Record<Window, string> = { '24h': '24 hours', '7d': '7 days', '30d': '30 days', '90d': '90 days' }

export function Drops({ data, basis, reload }: PageProps) {
  const { manifest } = data
  const [window, setWindow] = useState<Window>('7d')
  const now = useNow()
  const { value, error } = useAsync(async () => (await Promise.all(CATEGORIES.map((c) => data.category(c)))).flat(), [data], reload, manifest.buildId)
  const names = new Map(manifest.shops.map((s) => [s.id, s.name]))

  const list = useMemo(() => (value ?? []).flatMap((p) => p.offers.flatMap((o) => {
    const drop = o.drops[window]
    return drop && !isStale(o, now) ? [{ p, o, drop }] : []
  })).sort((a, b) => b.drop.pct - a.drop.pct).slice(0, 100), [value, window, now])
  const since = useMemo(() => (value ?? []).flatMap((p) => p.offers.map((o) => o.since)).sort()[0], [value])
  const age = since ? (Date.parse(manifest.builtAt) - Date.parse(since)) / 86_400_000 : 0

  return (
    <div className="stack">
      <div className="row">
        <Title>Biggest price drops</Title>
        <Segmented label="Period" value={window} onChange={setWindow} options={(Object.keys(WINDOWS) as Window[]).map((w) => [w, LABELS[w]] as const)} />
      </div>
      {error && <Notice title="The drops could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
      {!value && !error && <Notice title="Loading" />}
      {value && list.length === 0 && (age < WINDOWS[window] && since ? (
        <Notice title={`Not enough history for ${LABELS[window]} yet`}>
          <p>Prices have been recorded since {formatDay(since)}. Drops over {LABELS[window]} appear once that much history exists.</p>
        </Notice>
      ) : (
        <Notice title={`Nothing has dropped in the last ${LABELS[window]}`}><p>Only falls of at least 5 in the shop's currency, on parts in stock and checked within 24 hours, are listed. Try a longer period.</p></Notice>
      ))}
      {list.length > 0 && (
        <ol className="drops">
          {list.map(({ p, o, drop }) => {
            const euro = priceOf(o, manifest, 'shop')
            const estimate = basis === 'landed' ? priceOf(o, manifest, 'landed') : null
            return (
              <li key={`${p.id}${o.shop}${o.sku}`}>
                <div>
                  <div className="now">{euro === null ? <span className="price">{formatMoney(drop.to, o.currency)}</span> : <Price cents={euro} />}</div>
                  <div className="small muted num">was {formatMoney(drop.from, o.currency)}{o.currency !== 'EUR' && `, now ${formatMoney(drop.to, o.currency)}`}</div>
                  {basis === 'landed' && <div className="small num">{estimate === null ? 'No estimate to Ireland' : `To Ireland (estimate) ${formatEuro(estimate)}`}</div>}
                </div>
                <div>
                  <span className="fall num">Down {drop.pct}%</span>
                  <Spark trend={o.trend} end={o.lastSeen} down width={190} height={44} />
                </div>
                <div>
                  <a href={partLink(p.category, p.id)}>{p.name}</a>
                  <div className="small muted">{names.get(o.shop) ?? o.shop}, checked {formatTime(o.lastSeen)}</div>
                  {o.low && <span className="badge">{o.low.matches ? 'Matches the lowest' : 'Lowest'} since tracking began ({formatDay(o.low.since)})</span>}
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
