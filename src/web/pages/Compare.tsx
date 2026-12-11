// Compare (T-349, T-351): first the kind of part, as Home's part cards; then up to four parts of that kind side by side,
// laid out like a shop's compare table: picture, name, price, then Product, Product information, General specifications
// and Performance rows, with benchmark scores on top for CPUs and GPUs (T-357). The parts are in the link; the last comparison is kept in the browser for part pages' Compare.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { benchFor } from '../../bench/bench.ts'
import type { Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { chipRows, ranked, type RankedRow } from '../benchmarks.ts'
import { bestOf, keepComparison } from '../compare.ts'
import { formatEuro, Notice, Price, ShopLink, ShopPicture } from '../components/bits.tsx'
import { PartCards } from '../components/PartCards.tsx'
import { Title } from '../components/Title.tsx'
import { FullPage } from '../components/FullPage.tsx'
import { useAsync } from '../data/useAsync.ts'
import { SPECS } from '../filters/defs.ts'
import { useNow } from '../hooks.ts'
import { CATEGORY_NAMES, COMPARE_MAX, compareLink, partLink } from '../route.ts'
import { toRows, type Row } from '../rows.ts'
import { productInfo, specText } from '../specs.tsx'
import { CategoryPage, type ComparePick } from './Category.tsx'
import type { ReactNode } from 'react'

/** Specs about speed, read under Performance; the rest of a category's specs are General specifications (T-351). */
const PERFORMANCE: Record<Category, string[]> = {
  cpu: ['cores', 'threads', 'baseClock', 'boostClock', 'l2', 'l3', 'tdp'],
  gpu: ['vram', 'vramType', 'bus', 'baseClock', 'boostClock', 'tdp'],
  ram: ['speed', 'cl'],
  storage: ['interface', 'nvme', 'rpm'],
  psu: ['wattage', 'efficiency', 'splTier'],
  cooler: ['fanSize', 'fans', 'maxRpm', 'noise', 'maxNoise'],
  motherboard: [],
  case: [],
}

/** A row; bars, when given, are each value's bar as a share of full (0 to 1); best marks the better values (T-360). */
type Line = { label: string; values: ReactNode[]; bars?: (number | null)[]; best?: boolean[]; multi?: boolean }

/**
 * Specs where one value is plainly better, and which way (T-360): more is better unless marked low. Others (socket,
 * colour, size) are not ranked.
 */
const BETTER: Record<Category, Record<string, 'high' | 'low'>> = {
  cpu: { cores: 'high', threads: 'high', baseClock: 'high', boostClock: 'high', l2: 'high', l3: 'high', tdp: 'low' },
  gpu: { vram: 'high', bus: 'high', baseClock: 'high', boostClock: 'high', tdp: 'low' },
  ram: { capacity: 'high', speed: 'high', cl: 'low' },
  storage: { capacity: 'high', rpm: 'high' },
  psu: { wattage: 'high' },
  cooler: { noise: 'low', maxNoise: 'low' },
  motherboard: { memoryMax: 'high', memorySlots: 'high', m2: 'high', sata: 'high', fanHeaders: 'high', usbHeaders: 'high' },
  case: { gpuLength: 'high', coolerHeight: 'high', psuLength: 'high', bays35: 'high', bays25: 'high' },
}
const num = (v: unknown) => (typeof v === 'number' ? v : null)

/**
 * With onIds the page is shown in a pop-up (T-404, a benchmark preview's Compare): only the comparison, and adding or
 * removing a part calls onIds instead of changing the link.
 */
export function Compare({ data, reload, category, ids, onIds }: PageProps & { category: Category | null; ids: string[]; onIds?: (ids: string[]) => void }) {
  const { manifest } = data
  const now = useNow()
  useEffect(() => { if (category) keepComparison({ category, ids }) }, [category, ids])

  const { value, error } = useAsync(async () => {
    if (!category) return null
    const benched = category === 'cpu' || category === 'gpu'
    return { products: await data.category(category), bench: benched ? await data.bench() : null }
  }, [data, category], reload, manifest.buildId)

  const rows = useMemo(() => (value ? toRows(value.products, manifest, now) : []), [value, manifest, now])
  const chosen = ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is Row => !!r)
  // Benchmark scores, indexed as on the Benchmarks page.
  const scores = useMemo(() => {
    if (!value?.bench || (category !== 'cpu' && category !== 'gpu')) return null
    const byKey = new Map(ranked(chipRows(value.bench, category, rows)).rows.map((r) => [r.key, r]))
    return (row: Row): RankedRow | null => byKey.get(benchFor(value.bench!, row.product)?.key ?? '') ?? null
  }, [value, category, rows])

  // Two full pages (T-380): the kinds of part, then the comparison. Opening a kind lands on the comparison.
  const kindsPage = useRef<HTMLElement>(null)
  const tablePage = useRef<HTMLElement>(null)
  // After the heading's own arrival (it scrolls to the top), so this runs last.
  useEffect(() => { if (category && !onIds) tablePage.current?.scrollIntoView({ block: 'start' }) }, [category, onIds])
  // Sections the reader has folded away (T-375), by title.
  const [folded, setFolded] = useState<Set<string>>(() => new Set())
  const fold = (title: string) => setFolded((was) => { const next = new Set(was); if (!next.delete(title)) next.add(title); return next })

  // The first page: which kind of part to compare, laid out and sized as Home's Parts page.
  const kinds = (
    <section ref={kindsPage} className="home-section home-parts compare-kinds" aria-label="Kind of part to compare"
      // The kind already open keeps its parts and goes down to them; another kind starts its own comparison.
      onClick={(e) => { if ((e.target as Element).closest('a[aria-current]')) { e.preventDefault(); tablePage.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) } }}>
      <Title>Compare</Title>
      <PartCards manifest={manifest} href={(c) => (c === category ? compareLink(c, ids) : compareLink(c))} current={category} />
    </section>
  )
  if (!category) return <FullPage className="compare-page board">{kinds}</FullPage>

  const go = (next: string[]) => { if (onIds) onIds(next); else location.hash = compareLink(category, next) }
  const slots = Array.from({ length: COMPARE_MAX }, (_, i) => chosen[i] ?? null)
  const shop = (id: string) => manifest.shops.find((s) => s.id === id)
  const spec = (key: string): Line | null => {
    const d = SPECS[category].find((x) => x.key === key)
    const way = BETTER[category][key]
    return d ? { label: d.label, values: chosen.map((r) => specText(r.product, d.key, d.unit)), best: way && bestOf(chosen.map((r) => num(r.product.specs[key])), way) } : null
  }
  const fast = PERFORMANCE[category]
  // The scores in their own section at the top (T-357), each with a bar: the indexed scores out of 100 (the reference
  // chip), gaming per €100 against the best of the parts compared.
  const benchLines: Line[] = scores ? ([['Overall', 'overall'], ['Gaming', 'gaming'], ['Work', 'work'], ['Gaming per €100', 'perHundred']] as const).map(([label, k]) => {
    const raw = chosen.map((r) => scores(r)?.[k] ?? null)
    const full = k === 'perHundred' ? Math.max(0, ...raw.map((v) => v ?? 0)) || 1 : 100
    return { label, values: raw.map((v) => v?.toFixed(1) ?? null), bars: raw.map((v) => (v === null ? null : Math.min(1, v / full))), best: bestOf(raw, 'high') }
  }) : []
  const sections: { title: string; lines: Line[] }[] = chosen.length ? [
    { title: 'Benchmarks', lines: benchLines },
    {
      title: 'Product',
      lines: [
        { label: 'Price', values: chosen.map((r) => (r.price === null ? null : formatEuro(r.price))), best: bestOf(chosen.map((r) => r.price), 'low') },
        { label: 'Shop', values: chosen.map((r) => (r.best ? shop(r.best.shop)?.name ?? r.best.shop : null)) },
        {
          label: 'Product page',
          values: chosen.map((r) => (r.best ? <ShopLink className="compare-out" url={r.best.url} host={shop(r.best.shop)?.host ?? ''}>Open in new tab</ShopLink> : null)),
        },
      ],
    },
    { title: 'General specifications', lines: SPECS[category].filter((d) => d.key !== 'perUnit' && !fast.includes(d.key)).map((d) => spec(d.key)!) },
    {
      title: 'Performance',
      lines: [
        ...fast.map(spec).filter((l): l is Line => !!l),
      ],
    },
    // Last (T-411): codes and the like, read least.
    {
      title: 'Product information',
      // EAN and UPC list one code a line (T-375); every other row stays one line high.
      lines: productInfo(chosen[0]!.product, category).map(([label], i) => ({ label, multi: label === 'EAN' || label === 'UPC', values: chosen.map((r) => productInfo(r.product, category)[i]![1]) })),
    },
  ].filter((s) => s.lines.length) : []

  const table = (
      <section ref={tablePage} className="compare-table-page" aria-labelledby="compare-title">
      <div className="compare-title">
        {!onIds && (
          // Says what it is for (T-410): back up to the kinds of part.
          <button type="button" className="compare-change" onClick={() => kindsPage.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 15l7-7 7 7" /></svg>
            Change part
          </button>
        )}
        <h2 id="compare-title">{`Compare ${CATEGORY_NAMES[category]}`}</h2>
      </div>
      {error && <Notice title="The parts could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
      {!value && !error && <Notice title="Loading" />}
      {value && (
        <section className="compare panel" aria-label={`Compared ${CATEGORY_NAMES[category]}`}>
          <div className="table-scroll">
            <table className="compare-table" style={{ '--parts': slots.length } as CSSProperties}>
              {/* Widths set here: with a fixed layout the first row (the one-cell heading row) would otherwise set them. */}
              <colgroup><col className="compare-label-col" />{slots.map((_, i) => <col key={i} />)}</colgroup>
              <thead>
                {/* Column headers (T-369): Specs, then each part's name; pinned while the pictures row below scrolls away. */}
                <tr className="compare-heads">
                  <th scope="col">Specs</th>
                  {slots.map((r, i) => <th key={r?.id ?? `empty-${i}`} scope="col" title={r?.product.name}>{r?.product.name ?? ''}</th>)}
                </tr>
                <tr className="compare-parts">
                  <td />
                  {slots.map((r, i) => (
                    <td key={r?.id ?? `empty-${i}`} className="compare-part">
                      {r ? <PartColumn row={r} category={category} onRemove={() => go(ids.filter((id) => id !== r.id))} />
                        : i === chosen.length ? <AddPart data={data} reload={reload} category={category} taken={ids} onAdd={(id) => go([...ids, id])} /> : null}
                    </td>
                  ))}
                </tr>
              </thead>
              {sections.map((s) => (
                <tbody key={s.title}>
                  <tr className="compare-section">
                    <th scope="colgroup" colSpan={COMPARE_MAX + 1}>
                      {/* Each section folds away (T-375). */}
                      <button type="button" className="compare-fold" aria-expanded={!folded.has(s.title)} onClick={() => fold(s.title)}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                        {s.title}
                      </button>
                    </th>
                  </tr>
                  {!folded.has(s.title) && s.lines.map((l) => (
                    <tr key={l.label} className={l.multi ? 'multi' : undefined}>
                      <th scope="row" title={l.label}>{l.label}</th>
                      {slots.map((r, i) => (
                        <td key={r?.id ?? `empty-${i}`} className={r && l.values[i] === null ? 'muted' : l.best?.[i] ? 'best' : undefined}
                          title={typeof l.values[i] === 'string' ? (l.values[i] as string).replace(/\n/g, ', ') : undefined}>
                          {r ? l.values[i] ?? 'Unknown' : ''}
                          {r && l.bars?.[i] != null && <span className="compare-meter" aria-hidden="true"><span style={{ width: `${l.bars[i]! * 100}%` }} /></span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </section>
      )}
      </section>
  )
  if (onIds) return table
  return (
    <FullPage className="compare-page board">
      {kinds}
      {table}
    </FullPage>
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
      <button type="button" className="compare-remove" aria-label={`Remove ${p.name}`} onClick={onRemove}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      <a className="compare-image card-image" href={partLink(category, p.id)} tabIndex={-1} aria-hidden="true"><ShopPicture src={image} lazy /></a>
      <a className="compare-name" href={partLink(category, p.id)} title={p.name}>{p.name}</a>
      <div className="compare-price">
        <Price cents={row.price} />
        {was !== null && was > row.price! && <span className="compare-save">Save {formatEuro(was - row.price!)}</span>}
      </div>
      {was !== null && was > row.price! && <div className="small muted">Was {formatEuro(was)} in the last 30 days</div>}
    </div>
  )
}

/** Add more: a square with a + in its middle; it opens the kind's parts page in a pop-up (T-353), as a build's part picker does. */
function AddPart({ data, reload, category, taken, onAdd }: Pick<PageProps, 'data' | 'reload'> & { category: Category; taken: string[]; onAdd: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="compare-add" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="compare-plus" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></span>
        <span>Add more</span>
      </button>
      {open && <ComparePicker data={data} reload={reload} category={category} taken={taken} onAdd={(id) => { setOpen(false); onAdd(id) }} onClose={() => setOpen(false)} />}
    </>
  )
}

/** The parts page in a pop-up over the comparison; Back, Escape or a click beside it closes it. */
function ComparePicker({ data, reload, category, taken, onAdd, onClose }: Pick<PageProps, 'data' | 'reload'> & { category: Category; taken: string[]; onAdd: (id: string) => void; onClose: () => void }) {
  return <PartsDialog data={data} reload={reload} category={category} pick={{ taken, onAdd }} back="Back to the comparison" onClose={onClose} />
}

/** A kind's parts page in a pop-up where a click on a card picks that part (Compare's Add more, the AI Builder's Already Have, T-415). */
export function PartsDialog({ data, reload, category, pick, back, onClose }: Pick<PageProps, 'data' | 'reload'> & { category: Category; pick: ComparePick; back: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    document.getElementById('picker-title')?.focus({ preventScroll: true })
    return () => dialog.close()
  }, [])
  return createPortal(
    <dialog ref={ref} className="part-dialog" aria-labelledby="picker-title"
      onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="part-dialog-head"><button type="button" onClick={onClose}>← {back}</button></div>
      <div className="part-dialog-body"><CategoryPage data={data} reload={reload} category={category} query="" compare={pick} /></div>
    </dialog>,
    document.body,
  )
}

