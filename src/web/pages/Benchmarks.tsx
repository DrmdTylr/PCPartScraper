// How fast each CPU and graphics card is, next to its price today (T-175). One row per chip; a heading sorts by its column.
// Two full pages scrolled one at a time like Home (T-260): the charts, one above the other, then the rankings.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type SyntheticEvent } from 'react'
import type { Source } from '../../bench/bench.ts'
import type { PageProps } from '../App.tsx'
import { formatEuro, Notice, Price } from '../components/bits.tsx'
import { Title } from '../components/Title.tsx'
import { FullPage } from '../components/FullPage.tsx'
import { chipRows, ranked, type RankedRow } from '../benchmarks.ts'
import { useAsync } from '../data/useAsync.ts'
import { emptyQuery, toQuery } from '../facets.ts'
import { useNow } from '../hooks.ts'
import { benchmarksLink, categoryLink } from '../route.ts'
import { toRows } from '../rows.ts'

type Key = 'rank' | 'brand' | 'name' | 'overall' | 'gaming' | 'work' | 'price' | 'perHundred'
/** The charts show the top chips by Overall among those listed. */
const CHARTED = 12

export function Benchmarks({ data, reload, tab }: PageProps & { tab: 'cpu' | 'gpu' }) {
  const now = useNow()
  const { value, error } = useAsync(async () => ({ bench: await data.bench(), products: await data.category(tab) }), [data, tab], reload, data.manifest.buildId)
  const { rows: chips, reference } = useMemo(() => (value?.bench ? ranked(chipRows(value.bench, tab, toRows(value.products, data.manifest, now))) : { rows: [], reference: null }), [value, tab, data, now])
  const [q, setQ] = useState('')
  // Ranked by Overall, as the wireframe; any heading sorts by its column instead.
  const [sort, setSort] = useState<{ key: Key; up: boolean }>({ key: 'rank', up: true })
  const columns: [Key, string][] = [['rank', 'Rank'], ['brand', 'Brand'], ['name', tab === 'cpu' ? 'Processor' : 'Graphics card'], ['overall', 'Overall'], ['gaming', 'Gaming'], ['work', 'Work'], ['price', 'Price Now'], ['perHundred', 'Gaming Per 100']]
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const list = chips.filter((c) => words.every((w) => `${c.brand} ${c.name}`.toLowerCase().includes(w)))
    const v = (c: RankedRow) => c[sort.key]
    return list.sort((a, b) => {
      const x = v(a), y = v(b)
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
      const d = typeof x === 'string' ? x.localeCompare(String(y), 'en', { numeric: true }) : x - (y as number)
      return sort.up ? d : -d
    })
  }, [chips, q, sort])
  const top = useMemo(() => chips.filter((c) => c.rank !== null).sort((a, b) => a.rank! - b.rank!).slice(0, CHARTED), [chips])
  const thing = tab === 'cpu' ? 'CPUs' : 'graphics cards'
  // The chip whose preview is open, by key (T-334).
  const [open, setOpen] = useState<string | null>(null)
  const chosen = open === null ? undefined : chips.find((c) => c.key === open)
  const pick = (r: RankedRow) => setOpen(r.key)

  return (
    <FullPage className="bench-page board">
      <section aria-labelledby="title">
        <div className="trends-head">
          <div className="stack">
            <Title>Benchmarks</Title>
            <p className="muted small">
              Scores from <a href="https://www.cpubenchmark.net/" target="_blank" rel="noopener noreferrer">PassMark</a> (used with permission) and <a href="https://opendata.blender.org/" target="_blank" rel="noopener noreferrer">Blender Open Data</a>, indexed so the {reference ?? 'top chip'} is 100. Overall is 75% gaming and 25% work.
            </p>
          </div>
          <nav className="segmented" aria-label="CPU or GPU">
            <a className="button" href={benchmarksLink('cpu')} aria-current={tab === 'cpu' ? 'page' : undefined}>CPU</a>
            <a className="button" href={benchmarksLink('gpu')} aria-current={tab === 'gpu' ? 'page' : undefined}>GPU</a>
          </nav>
        </div>
        {error && <Notice title="The benchmarks could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
        {!value && !error && <Notice title="Loading" />}
        {value && !value.bench && <Notice title="No benchmark scores yet"><p>They arrive with the next publish of the prices.</p></Notice>}
        {top.length > 0 && (
          <div className="bench-charts">
            <section className="panel" aria-labelledby="bench-overall">
              <h2 id="bench-overall">Overall</h2>
              <OverallChart rows={top} onPick={pick} />
            </section>
            <section className="panel" aria-labelledby="bench-value">
              <h2 id="bench-value">Performance per euro</h2>
              <ValueChart rows={chips.filter((r) => r.price !== null && r.overall !== null)} onPick={pick} cap={capFor(tab)} />
            </section>
          </div>
        )}
      </section>
      {value?.bench && (
        <section aria-labelledby="bench-rankings">
          <div className="row">
            <h2 id="bench-rankings">Rankings</h2>
            <form role="search" className="find" onSubmit={(e) => e.preventDefault()}>
              <label className="sr" htmlFor="q">Search {thing}</label>
              <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              <input id="q" type="search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
            </form>
            <span className="muted num" role="status">{found.length} of {chips.length} {thing}</span>
          </div>
          {chips.length > 0 && !found.length && <Notice title={`No ${thing} match this search`}><button type="button" onClick={() => setQ('')}>Clear the search</button></Notice>}
          {found.length > 0 && (
            <div className="table-scroll drops bench">
              <table>
                <thead>
                  <tr>
                    {columns.map(([k, label]) => (
                      <th key={k} className={['rank', 'overall', 'gaming', 'work', 'price', 'perHundred'].includes(k) ? 'sortable right' : 'sortable'} aria-sort={k === sort.key ? (sort.up ? 'ascending' : 'descending') : undefined}>
                        <button type="button" onClick={() => setSort({ key: k, up: k === sort.key ? !sort.up : k === 'name' || k === 'brand' || k === 'price' || k === 'rank' })}>
                          {label}{k === sort.key && <span aria-hidden="true">{sort.up ? ' ▲' : ' ▼'}</span>}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {found.map((c) => (
                    <tr key={c.key}>
                      <td className="right num">{c.rank ?? <span className="small muted">–</span>}</td>
                      <td>{c.brand}</td>
                      <td>
                        <a className="name" href={categoryLink(tab, toQuery({ ...emptyQuery(), q: c.name }))}>{c.name}</a>
                        <div className="small muted">{c.listings} {c.listings === 1 ? 'part' : 'parts'} · <Sources from={[c.gamingFrom, c.workFrom]} /></div>
                      </td>
                      <td className="right"><Score value={c.overall} strong /></td>
                      <td className="right"><Score value={c.gaming} /></td>
                      <td className="right"><Score value={c.work} /></td>
                      <td className="right">{c.price === null ? <span className="small muted">Not in stock</span> : <Price cents={c.price} />}</td>
                      <td className="right num">{c.perHundred?.toFixed(1) ?? <span className="small muted">–</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="small muted">
            CPU gaming is PassMark's single-thread rating raised by a little of the CPU Mark, counting cores only up to the point where games stop gaining, CPU work is the CPU Mark, graphics gaming the G3D Mark; Ryzen X3D chips and Radeon RX 9000 cards are raised by a factor worked out from reviews.
            Graphics work is Blender Open Data (CC0). Price Now is the cheapest in-stock part with that chip; Gaming Per 100 is the gaming score per €100 of it.
          </p>
        </section>
      )}
      {chosen && <BenchPreview chip={chosen} chips={chips} top={top} reference={reference} cap={capFor(tab)} onPick={pick} onClose={() => setOpen(null)} />}
    </FullPage>
  )
}

/** A chart's hover tip: the chip's figures, placed over the point in the chart's own pixels. */
type Hover = { row: RankedRow; x: number; y: number } | null
type Pick = (row: RankedRow) => void

/** The makers' own logos (as on the filters), shown in the tip. */
const LOGOS = import.meta.glob<string>('../logos/*.png', { eager: true, import: 'default' })
const LOGO_FILES: Record<string, string> = { AMD: 'amd', Intel: 'intel', NVIDIA: 'nvidia' }

function ChipTip({ at, W, H }: { at: Hover; W: number; H: number }) {
  if (!at) return <div className="tip off" aria-hidden="true" />
  const { row: r } = at
  const f = at.x / W
  // Kept inside the chart: above the point, left- or right-aligned near the edges; near the top, beside the point
  // instead (right of it, or left in the right part), so it never covers the chip it is about.
  const beside = at.y < 110
  const dx = beside ? (f > 0.6 ? 'calc(-100% - 16px)' : '16px') : f < 0.15 ? '0%' : f > 0.85 ? '-100%' : '-50%'
  const dy = beside ? '-12px' : 'calc(-100% - 14px)'
  const file = LOGO_FILES[r.brand]
  return (
    <div className="tip bench-tip" aria-hidden="true" style={{ left: `${f * 100}%`, top: `${(at.y / H) * 100}%`, transform: `translate(${dx}, ${dy})` }}>
      <div className="bench-tip-head">
        {file && <span className="bench-tip-logo"><img className="logo-light" src={LOGOS[`../logos/${file}.png`]} alt="" /><img className="logo-dark" src={LOGOS[`../logos/${file}-dark.png`]} alt="" /></span>}
        <strong>{r.name}</strong>
      </div>
      <div>{r.price === null ? 'Not in stock' : formatEuro(r.price)} · <span className="num">{r.overall?.toFixed(1) ?? '–'}</span> Overall</div>
      <div><b className="num">{r.perHundred?.toFixed(1) ?? '–'}</b> <b>gaming points per €100</b></div>
    </div>
  )
}

/** Hover, focus and click on one bar or dot: shows the tip, and Enter or a click opens the chip's preview. */
const pointProps = (r: RankedRow, x: number, y: number, setAt: (h: Hover) => void, onPick: Pick, label: string, on: boolean) => ({
  role: 'button', tabIndex: 0, 'aria-label': label, className: on ? 'bench-point on' : 'bench-point',
  onPointerEnter: () => setAt({ row: r, x, y }), onPointerLeave: () => setAt(null),
  onFocus: () => setAt({ row: r, x, y }), onBlur: () => setAt(null),
  onClick: () => { setAt(null); onPick(r) },
  onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAt(null); onPick(r) } },
})

/** A box's size in pixels, kept up to date: the charts are drawn at the size they are shown (T-338). */
function useBox() {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const set = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    set()
    const watch = new ResizeObserver(set)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return [ref, size] as const
}

/**
 * The top chips' Overall as columns in their makers' colours, the reference at 100. The page and the preview draw it the
 * same (T-343); in the preview the chosen chip is just highlighted, outlined in a tinted column (T-346).
 */
function OverallChart({ rows, onPick, selected }: { rows: RankedRow[]; onPick: Pick; selected?: string }) {
  const [at, setAt] = useState<Hover>(null)
  const [box, size] = useBox()
  if (!size.w) return <div ref={box} className="chart-box fill-box" />
  const W = size.w, H = size.h, M = { top: 14, right: 8, bottom: 44, left: 40 }
  const top = Math.max(100, ...rows.map((r) => r.overall!))
  const step = (W - M.left - M.right) / rows.length
  const y = (v: number) => M.top + (1 - v / top) * (H - M.top - M.bottom)
  return (
    <div ref={box} className="chart-box fill-box">
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`Overall: ${rows.map((r) => `${r.name} ${r.overall}`).join(', ')}`}>
        {[0, 25, 50, 75, 100].map((t) => <g key={t}><line className="grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} /><text x={M.left - 6} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
        {rows.map((r, i) => {
          const x = M.left + i * step
          const on = r.key === selected
          return (
            <g key={r.key} {...pointProps(r, x + step / 2, y(r.overall!), setAt, onPick, `${r.name}: Overall ${r.overall}`, on)}>
              {on && <rect className="bench-chosen" x={x} width={step} y={M.top} height={y(0) - M.top} />}
              <rect className="bench-hit" x={x} width={step} y={M.top} height={y(0) - M.top} />
              <rect className={`bench-bar ${r.brand.toLowerCase()}${on ? ' on' : ''}`} x={x + step * 0.15} width={step * 0.7} y={y(r.overall!)} height={y(0) - y(r.overall!)} rx="2" />
              <text x={x + step / 2} y={y(r.overall!) - 4} textAnchor="middle" className="tag">{r.overall!.toFixed(1)}</text>
              <text transform={`translate(${x + step / 2} ${H - M.bottom + 12}) rotate(25)`} className="small-label">{short(r.name)}</text>
            </g>
          )
        })}
      </svg>
      <ChipTip at={at} W={W} H={H} />
    </div>
  )
}

/** The price axis ends here (T-338); dearer chips sit in a strip at the right edge (T-339). */
const PRICE_CAP = 100_000
/** Only the CPU charts are capped: graphics cards over €1,000 are common, so their axis runs to the dearest (T-344). */
const capFor = (tab: 'cpu' | 'gpu') => (tab === 'cpu' ? PRICE_CAP : null)

/** Euro-cent ticks from €0 in round steps (€100, €200, €250, €500, €1,000...) reaching at least `most`, about five of them. */
function priceTicks(most: number): number[] {
  const raw = most / 5
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!
  return Array.from({ length: Math.ceil(most / step) + 1 }, (_, i) => i * step)
}

/**
 * Overall against price for every priced chip, drawn the same on the page and in the preview (T-343): the line is the
 * best-value frontier, the axis runs €0 to €1,000 with dearer chips at the right edge (CPUs only: graphics cards run to
 * the dearest, T-344), and every dot hovers. In the
 * preview the chosen chip is ringed, named, its tip showing, chips cheaper and faster than it sit in a green box, and
 * the rest is greyed; no other dot is named.
 */
function ValueChart({ rows, onPick, selected, cap }: { rows: RankedRow[]; onPick: Pick; selected?: string; cap: number | null }) {
  const [at, setAt] = useState<Hover>(null)
  const [box, size] = useBox()
  if (rows.length < 2) return <p className="small muted">Not enough of these are in stock to compare.</p>
  const list = [...rows].sort((a, b) => a.price! - b.price!)
  const chosen = list.find((r) => r.key === selected)
  const legend = (
    <div className="bench-legend small muted">
      {chosen && <span><i className="swatch box" /> Lower price, higher score</span>}
      <span><i className="swatch line" /> Best value frontier</span>
    </div>
  )
  if (!size.w) return <>{legend}<div ref={box} className="chart-box fill-box" /></>
  const W = size.w, H = size.h, M = { top: 12, right: 32, bottom: 24, left: 40 }
  const over = cap !== null && list.some((r) => r.price! > cap)
  const EDGE = over ? 90 : 0
  // Capped: €0 to the cap, dearer chips at the edge. Uncapped: €0 to a round step past the dearest.
  const ticks = cap !== null ? [0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => cap * f) : priceTicks(Math.max(...list.map((r) => r.price!)))
  const end = ticks.at(-1)!
  const axis = (p: number) => M.left + (p / end) * (W - M.left - M.right - EDGE)
  const x = (p: number) => (cap !== null && p > cap ? W - M.right - EDGE / 2 : axis(p))
  const top = Math.max(100, ...list.map((r) => r.overall!))
  const y = (v: number) => M.top + (1 - v / top) * (H - M.top - M.bottom)
  const euro = (c: number) => formatEuro(c).replace(/\.00$/, '')
  // The frontier: each chip that scores more than every cheaper one.
  let best = -1
  const frontier = list.filter((r) => r.overall! > best && (best = r.overall!, true))
  const pinned: Hover = chosen ? { row: chosen, x: x(chosen.price!), y: y(chosen.overall!) } : null
  // The chosen chip's name sits on the side away from its tip (the tip goes beside points near the top, see ChipTip).
  const leftName = pinned !== null && pinned.y < 110 ? pinned.x / W <= 0.6 : pinned !== null && pinned.x / W > 0.8
  const name = pinned ? { x: pinned.x + (leftName ? -10 : 10), y: pinned.y, anchor: leftName ? 'end' as const : 'start' as const } : undefined
  return (
    <>
      {legend}
      <div ref={box} className="chart-box fill-box">
        <svg viewBox={`0 0 ${W} ${H}`} role="group" className={pinned ? 'dimmed' : undefined} aria-label={`Overall against price: ${list.map((r) => `${r.name} ${r.overall} at ${euro(r.price!)}`).join(', ')}`}>
          {chosen && <rect className="bench-better" x={M.left} y={M.top} width={Math.max(0, x(chosen.price!) - M.left)} height={y(chosen.overall!) - M.top} />}
          {over && <rect className="bench-over" x={W - M.right - EDGE} y={M.top} width={EDGE} height={y(0) - M.top} />}
          {[0, 25, 50, 75, 100].map((t) => <g key={t}><line className="grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} /><text x={M.left - 6} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
          {/* With the strip, the last tick ends at the strip's edge so it clears "Over €1,000". */}
          {ticks.map((t) => (over && t === end
            ? <text key={t} x={axis(t) - 4} y={H - 6} textAnchor="end">{euro(t)}</text>
            : <text key={t} x={axis(t)} y={H - 6} textAnchor="middle">{euro(t)}</text>))}
          {over && <text x={W - M.right - EDGE / 2} y={H - 6} textAnchor="middle">Over €1,000</text>}
          <path className="trend-line frontier" d={`M${frontier.map((r) => `${x(r.price!).toFixed(1)} ${y(r.overall!).toFixed(1)}`).join('L')}`} />
          {list.map((r) => {
            const on = r.key === selected
            return (
              <g key={r.key} {...pointProps(r, x(r.price!), y(r.overall!), setAt, onPick, `${r.name}: Overall ${r.overall} for ${euro(r.price!)}`, on)}>
                <circle className="bench-hit" cx={x(r.price!)} cy={y(r.overall!)} r="10" />
                {on && <circle className="bench-ring" cx={x(r.price!)} cy={y(r.overall!)} r="8" />}
                <circle className={`bench-dot ${r.brand.toLowerCase()}${on ? ' on' : ''}`} cx={x(r.price!)} cy={y(r.overall!)} r="4" />
                {on && name && <text x={name.x} y={name.y + 4} textAnchor={name.anchor} className="small-label tag">{short(r.name)}</text>}
              </g>
            )
          })}
        </svg>
        <ChipTip at={at ?? pinned} W={W} H={H} />
      </div>
    </>
  )
}

/** A pop-up's open and close: shown modal while mounted; Escape or a click beside it closes it. */
function useModal(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    return () => dialog.close()
  }, [])
  return {
    ref,
    // React passes a nested pop-up's Escape up to this one: only its own closes it.
    onCancel: (e: SyntheticEvent) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose() },
    onClick: (e: MouseEvent) => { if (e.target === e.currentTarget) onClose() },
  }
}

/** A chip's benchmark preview (T-334, T-338): its scores, where it ranks among the top chips, and its score against price, on one screen. */
function BenchPreview({ chip, chips, top, reference, cap, onPick, onClose }: {
  chip: RankedRow; chips: RankedRow[]; top: RankedRow[]; reference: string | null; cap: number | null; onPick: Pick; onClose: () => void
}) {
  const modal = useModal(onClose)
  const [comparing, setComparing] = useState(false)
  // The top chips, and the chosen one after them when it is not among them.
  const bars = top.some((r) => r.key === chip.key) || chip.overall === null ? top : [...top, chip]
  const priced = chips.filter((r) => r.price !== null && r.overall !== null)
  return (
    <dialog {...modal} className="part-dialog bench-preview" aria-labelledby="bench-preview-title">
      <div className="bench-preview-head">
        <h2 id="bench-preview-title">{chip.name} benchmark preview</h2>
        <button type="button" className="icon" aria-label="Close" onClick={onClose}>✕</button>
      </div>
      <div className="bench-preview-body">
        <section className="panel bench-hero">
          <div className="bench-hero-head">
            <h3>{chip.name}</h3>
            <button type="button" onClick={() => setComparing(true)}>⇆ Compare</button>
          </div>
          <div className="bench-stats">
            <div className="bench-stat">
              <h4>Overall</h4>
              <div className="bench-big num">{chip.overall?.toFixed(1) ?? '–'}</div>
              <div className="muted">{chip.rank !== null ? `Rank ${chip.rank} · ` : ''}{reference ?? 'Top chip'} = 100</div>
            </div>
            <div className="bench-stat">
              <h4>Performance per euro</h4>
              <div className="bench-big num">{chip.perHundred?.toFixed(1) ?? '–'}</div>
              <div className="muted">{chip.price === null ? 'Not in stock' : `Gaming points per €100 · ${formatEuro(chip.price)}`}</div>
            </div>
          </div>
        </section>
        {bars.length > 0 && (
          <section className="panel" aria-labelledby="bench-preview-rank">
            <h2 id="bench-preview-rank">Overall rankings</h2>
            <OverallChart rows={bars} onPick={onPick} selected={chip.key} />
          </section>
        )}
        <section className="panel" aria-labelledby="bench-preview-value">
          <div className="row"><h2 id="bench-preview-value">Overall vs. price</h2><span className="muted small">{priced.length} priced · hover a dot for its name</span></div>
          <ValueChart rows={priced} onPick={onPick} selected={chip.key} cap={cap} />
        </section>
      </div>
      {comparing && <BenchCompare first={chip} chips={chips} onClose={() => setComparing(false)} />}
    </dialog>
  )
}

/** One chip against another (T-338): each score side by side, with how far the second is ahead or behind. */
function BenchCompare({ first, chips, onClose }: { first: RankedRow; chips: RankedRow[]; onClose: () => void }) {
  const modal = useModal(onClose)
  const list = useMemo(() => chips.filter((c) => c.overall !== null).sort((a, b) => a.rank! - b.rank!), [chips])
  // Against the next chip down the rankings by default, or the one above for the last.
  const [a, setA] = useState(first.key)
  const [b, setB] = useState(() => {
    const i = list.findIndex((c) => c.key === first.key)
    return (list[i + 1] ?? list[i - 1] ?? first).key
  })
  const one = list.find((c) => c.key === a) ?? first
  const two = list.find((c) => c.key === b) ?? first
  const lines: [string, (r: RankedRow) => number | null, (v: number) => string, boolean][] = [
    ['Overall', (r) => r.overall, (v) => v.toFixed(1), true],
    ['Gaming', (r) => r.gaming, (v) => v.toFixed(1), true],
    ['Work', (r) => r.work, (v) => v.toFixed(1), true],
    ['Gaming points per €100', (r) => r.perHundred, (v) => v.toFixed(1), true],
    ['Price now', (r) => r.price, (v) => formatEuro(v), false],
  ]
  const pick = (value: string, set: (k: string) => void, label: string) => (
    <label className="bench-pick">
      <span className="sr">{label}</span>
      <select value={value} onChange={(e) => set(e.target.value)}>
        {list.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
      </select>
    </label>
  )
  return (
    <dialog {...modal} className="part-dialog bench-compare" aria-labelledby="bench-compare-title">
      <div className="bench-preview-head">
        <h2 id="bench-compare-title">Compare</h2>
        <button type="button" className="icon" aria-label="Close" onClick={onClose}>✕</button>
      </div>
      <div className="bench-compare-body">
        <div className="bench-compare-picks">
          {pick(a, setA, 'First chip')}
          <span className="muted">vs</span>
          {pick(b, setB, 'Second chip')}
        </div>
        <table className="bench-compare-table">
          <thead><tr><th scope="col"><span className="sr">Score</span></th><th scope="col" className="right">{one.name}</th><th scope="col" className="right">{two.name}</th><th scope="col" className="right">Difference</th></tr></thead>
          <tbody>
            {lines.map(([label, get, show, higherIsBetter]) => {
              const x = get(one), y = get(two)
              const most = Math.max(x ?? 0, y ?? 0) || 1
              const diff = x !== null && y !== null && x !== 0 ? ((y - x) / x) * 100 : null
              const better = diff === null || Math.abs(diff) < 0.05 ? '' : (diff > 0) === higherIsBetter ? 'up' : 'down'
              const cell = (v: number | null, side: 'one' | 'two') => (
                <td className="right">
                  <span className="num">{v === null ? '–' : show(v)}</span>
                  {v !== null && <span className={`bench-meter ${side}`}><span style={{ width: `${(v / most) * 100}%` }} /></span>}
                </td>
              )
              return (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {cell(x, 'one')}
                  {cell(y, 'two')}
                  <td className={`right num bench-diff ${better}`}>{diff === null ? '–' : `${diff > 0 ? '+' : ''}${diff.toFixed(1)}%`}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="small muted">Difference is the second chip against the first: green where the second is better (higher scores, lower price).</p>
      </div>
    </dialog>
  )
}

/** "AMD Ryzen 7 9800X3D" as "9800X3D", "GeForce RTX 5070 Ti" as "RTX 5070 Ti", for chart labels. */
const short = (name: string) => name.replace(/^(AMD|Intel|NVIDIA)\s+/i, '').replace(/^(Ryzen \d|Core (Ultra )?i?\d)\s+/i, '').replace(/^GeForce\s+/i, '').replace(/^Radeon\s+/i, '')

function Score({ value, strong = false }: { value: number | null; strong?: boolean }) {
  if (value === null) return <span className="small muted">no score</span>
  return <span className={strong ? 'num bench-overall' : 'num'}>{value.toFixed(1)}</span>
}

function Sources({ from }: { from: (Source | null)[] }) {
  const list = [...new Map(from.filter((s): s is Source => !!s).map((s) => [s.url, s])).values()]
  if (!list.length) return <span className="muted">–</span>
  return <>{list.map((s, i) => <span key={s.url}>{i > 0 && ', '}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a></span>)}</>
}
