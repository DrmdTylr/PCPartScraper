// Compare (T-349): up to four parts of one category side by side, laid out like a shop's compare bar: picture, name,
// price and any recent saving, then the same rows the part page shows (and benchmark scores for CPUs and graphics cards).
// The parts are in the link, so Copy link shares the comparison; the last one is also kept in the browser.
import { useEffect, useMemo, useState } from 'react'
import { benchFor } from '../../bench/bench.ts'
import type { Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { chipRows, ranked, type RankedRow } from '../benchmarks.ts'
import { differs, keepComparison, lastComparison } from '../compare.ts'
import { formatEuro, Notice, Price, ShopPicture } from '../components/bits.tsx'
import { Title } from '../components/Title.tsx'
import { useAsync } from '../data/useAsync.ts'
import { useNow } from '../hooks.ts'
import { COMPARE_MAX, compareLink, MENU_NAMES, MENU_PARTS, partLink } from '../route.ts'
import { toRows, type Row } from '../rows.ts'
import { generalSpecs, productInfo, specText } from '../specs.tsx'

type Line = { label: string; values: (string | null)[] }

export function Compare({ data, reload, category, ids }: PageProps & { category: Category | null; ids: string[] }) {
  const now = useNow()
  // The menu's Compare link opens the last comparison.
  useEffect(() => {
    if (category) return
    const last = lastComparison()
    if (last) location.replace(compareLink(last.category, last.ids))
  }, [category])
  useEffect(() => { if (category) keepComparison({ category, ids }) }, [category, ids])

  const { value, error } = useAsync(async () => {
    if (!category) return null
    const benched = category === 'cpu' || category === 'gpu'
    return { products: await data.category(category), bench: benched ? await data.bench() : null }
  }, [data, category], reload, data.manifest.buildId)

  const rows = useMemo(() => (value ? toRows(value.products, data.manifest, now) : []), [value, data, now])
  const chosen = ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is Row => !!r)
  // Benchmark scores, indexed as on the Benchmarks page.
  const scores = useMemo(() => {
    if (!value?.bench || (category !== 'cpu' && category !== 'gpu')) return null
    const byKey = new Map(ranked(chipRows(value.bench, category, rows)).rows.map((r) => [r.key, r]))
    return (row: Row): RankedRow | null => byKey.get(benchFor(value.bench!, row.product)?.key ?? '') ?? null
  }, [value, category, rows])

  const [highlight, setHighlight] = useState(false)
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard?.writeText(location.href).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }, () => setCopied(false))
  }
  const go = (next: string[]) => { location.hash = compareLink(category, next) }
  const slots = Array.from({ length: COMPARE_MAX }, (_, i) => chosen[i] ?? null)

  const sections: { title: string; lines: Line[] }[] = chosen.length && category ? [
    ...(scores ? [{
      title: 'Benchmarks',
      lines: ([['Overall', 'overall'], ['Gaming', 'gaming'], ['Work', 'work'], ['Gaming points per €100', 'perHundred']] as const).map(([label, k]) => ({
        label, values: chosen.map((r) => scores(r)?.[k]?.toFixed(1) ?? null),
      })),
    }] : []),
    { title: 'General specifications', lines: generalSpecs(category).map((d) => ({ label: d.label, values: chosen.map((r) => specText(r.product, d.key, d.unit)) })) },
    {
      title: 'Product information',
      lines: productInfo(chosen[0]!.product, category).map(([label], i) => ({ label, values: chosen.map((r) => productInfo(r.product, category)[i]![1]) })),
    },
  ] : []

  return (
    <div className="stack compare-page">
      <div className="trends-head">
        <div className="stack">
          <Title>Compare</Title>
          <p className="muted small">Up to {COMPARE_MAX} parts of one kind side by side. Add parts here, or with Compare on a part's page.</p>
        </div>
        <nav className="segmented" aria-label="Kind of part">
          {MENU_PARTS.map((c) => <a key={c} className="button" href={compareLink(c)} aria-current={c === category ? 'page' : undefined}>{MENU_NAMES[c]}</a>)}
        </nav>
      </div>
      {!category && <Notice title="Choose a kind of part to compare"><p>Pick CPU, GPU or another kind above, then add up to {COMPARE_MAX} parts.</p></Notice>}
      {category && error && <Notice title="The parts could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
      {category && !value && !error && <Notice title="Loading" />}
      {category && value && (
        <section className="compare panel" aria-labelledby="compare-count">
          <div className="compare-head">
            <h2 id="compare-count">Compare ({chosen.length} of {COMPARE_MAX})</h2>
            {chosen.length > 0 && <button type="button" onClick={() => go([])}>Clear all</button>}
          </div>
          <div className="compare-bar">
            <button type="button" role="switch" className="compare-switch" aria-checked={highlight} onClick={() => setHighlight(!highlight)}>
              <span className="knob" aria-hidden="true" />
              <span>Highlight differences</span>
            </button>
            <button type="button" className="plain" onClick={copy} disabled={!chosen.length}>Copy link</button>
            <span className="sr" role="status">{copied ? 'Link copied' : ''}</span>
            {copied && <span className="small muted" aria-hidden="true">Copied</span>}
          </div>
          <div className="table-scroll">
            <table className="compare-table">
              <thead>
                <tr>
                  <th scope="col"><span className="sr">Spec</span></th>
                  {slots.map((r, i) => (
                    <th key={r?.id ?? `empty-${i}`} scope="col" className="compare-part">
                      {r ? <PartColumn row={r} category={category} onRemove={() => go(ids.filter((id) => id !== r.id))} />
                        : i === chosen.length ? <AddPart rows={rows} taken={ids} onAdd={(id) => go([...ids, id])} /> : null}
                    </th>
                  ))}
                </tr>
              </thead>
              {sections.map((s) => (
                <tbody key={s.title}>
                  <tr className="compare-section"><th scope="colgroup" colSpan={COMPARE_MAX + 1}>{s.title}</th></tr>
                  {s.lines.map((l) => (
                    <tr key={l.label} className={highlight && differs(l.values) ? 'diff' : undefined}>
                      <th scope="row">{l.label}</th>
                      {slots.map((r, i) => <td key={r?.id ?? `empty-${i}`} className={r && l.values[i] === null ? 'muted' : undefined}>{r ? l.values[i] ?? 'Unknown' : ''}</td>)}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
          {!chosen.length && <p className="muted">Nothing to compare yet: use Add more to choose the first part.</p>}
        </section>
      )}
    </div>
  )
}

/** One compared part: picture, name, today's best price and, when it fell in the last 30 days, the saving. */
function PartColumn({ row, category, onRemove }: { row: Row; category: Category; onRemove: () => void }) {
  const p = row.product
  const image = row.best?.image ?? p.offers.find((o) => o.image)?.image
  const drop = row.best?.drops['30d']
  // As on the Drops page: the euro price scaled by the shop's own fall.
  const was = drop && row.price !== null ? Math.round((row.price * drop.from) / drop.to) : null
  return (
    <div className="compare-col">
      <button type="button" className="compare-remove" aria-label={`Remove ${p.name}`} onClick={onRemove}>✕</button>
      <a className="compare-image card-image" href={partLink(category, p.id)} tabIndex={-1} aria-hidden="true"><ShopPicture src={image} lazy /></a>
      <a className="compare-name" href={partLink(category, p.id)}>{p.name}</a>
      <div className="compare-price">
        <Price cents={row.price} />
        {was !== null && was > row.price! && <span className="compare-save">Save {formatEuro(was - row.price!)}</span>}
      </div>
      {was !== null && was > row.price! && <div className="small muted">Was {formatEuro(was)} in the last 30 days</div>}
    </div>
  )
}

/** Add more: a search over the category's parts; choosing one adds it. */
function AddPart({ rows, taken, onAdd }: { rows: Row[]; taken: string[]; onAdd: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return []
    return rows.filter((r) => !taken.includes(r.id) && words.every((w) => r.search.includes(w)))
      .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity)).slice(0, 8)
  }, [rows, taken, q])
  if (!open) return <button type="button" className="compare-add" onClick={() => setOpen(true)}><span aria-hidden="true">＋</span> Add more</button>
  return (
    <div className="compare-find">
      <label className="sr" htmlFor="compare-q">Find a part to compare</label>
      <input id="compare-q" type="search" placeholder="Search by name" autoFocus value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false) }} />
      {q.trim() && !found.length && <p className="small muted">No parts match.</p>}
      {found.length > 0 && (
        <ul className="compare-found">
          {found.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => onAdd(r.id)}>
                <span>{r.product.name}</span>
                <span className="small muted">{r.price === null ? 'No price' : formatEuro(r.price)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="plain small" onClick={() => setOpen(false)}>Cancel</button>
    </div>
  )
}
