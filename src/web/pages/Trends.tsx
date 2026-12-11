// Trends (T-233 to T-235): 12 months of regional prices for groups of comparable parts, a section per part type.
// Each section is a full page, scrolled one at a time like Home (T-260).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { mergeTrends, priceOn, REGIONS, TREND_CATEGORIES, type Region, type TrendCategory, type TrendFile, type TrendGroup, type TrendSeries } from '../../derive/trends.ts'
import type { PageProps } from '../App.tsx'
import { formatMoney, Notice, Segmented, ShopPicture } from '../components/bits.tsx'
import { useMedia } from '../hooks.ts'
import { PageArrows, usePaging } from '../components/More.tsx'
import { Title } from '../components/Title.tsx'
import { FullPage } from '../components/FullPage.tsx'
import { useAsync } from '../data/useAsync.ts'
import { categoryLink } from '../route.ts'

/** Charts in a section at a time: 2 by 2 (wireframe). */
const PAGE = 4
const DAY = 86_400_000

/** A region, or all three merged in euro (T-321). */
type Choice = Region | 'all'
const CHOICES: [Choice, string][] = [['all', 'All'], ...(Object.keys(REGIONS) as Region[]).map((r): [Choice, string] => [r, REGIONS[r].name])]

/** Each section's names, and the card line that leads to it. Card lines and FAQs are drafts for the owner to OK (T-233). */
const SECTIONS: Record<TrendCategory, { card: string; title: string; line: string; note: string }> = {
  cpu: { card: 'CPU Price Trends', title: 'CPU Trends', line: 'Processors grouped by series and socket, such as Ryzen 7 9000 on AM5.', note: 'How each processor series has moved, socket by socket.' },
  gpu: { card: 'GPU Price Trends', title: 'GPU Trends', line: 'Graphics cards grouped by chip, whoever makes the card.', note: 'Every card on one chip, from the cheapest to the dearest.' },
  ram: { card: 'Memory Price Trends', title: 'Memory Trends', line: 'Memory kits grouped by type, speed and total size, such as DDR5-6000 32 GB.', note: 'Kits of the same type, speed and size, side by side.' },
  storage: { card: 'Storage Price Trends', title: 'Storage Trends', line: 'Drives grouped as NVMe SSDs, SATA SSDs and hard drives, by capacity.', note: 'NVMe, SATA and hard drives, size by size.' },
}

// In plain words (T-417).
const FAQS: [string, string][] = [
  ['What do the charts show?', 'Each chart shows how prices changed over the last 12 months for a group of similar parts. The line is the average price each day. The shaded area runs from the lowest to the highest price that day. The dots are the prices of single parts.'],
  ['Which price is used for a part each day?', 'Its cheapest in-stock price at any shop in the region at the end of the day. If no shop in the region had it in stock that day, it is left out for that day.'],
  ['Why are UK prices in pounds?', 'UK shops charge in pounds, so UK charts show pounds and changes in the exchange rate do not move the lines. Germany and Ireland are in euro. All uses the cheapest price for each part in any region, in euro, with pounds changed at today\'s rate.'],
  ['Why do some charts start part way through the year?', 'We started recording prices on 1 December 2026. The charts fill in as time goes on.'],
  ['What does View Products do?', 'It opens the parts page with the group\'s filters set, so you can see every part in the group and its price today.'],
]

export function Trends({ data, reload }: PageProps) {
  const [region, setRegion] = useState<Choice>('all')
  const groups = useAsync(() => data.trendGroups(), [data], reload, data.manifest.buildId)
  const by = useMemo(() => Object.fromEntries(TREND_CATEGORIES.map((c) => [c, (groups.value ?? []).filter((g) => g.category === c)])) as Record<TrendCategory, TrendGroup[]>, [groups.value])
  const jump = (c: TrendCategory) => {
    const h = document.getElementById(`trends-${c}-title`)
    h?.scrollIntoView({ block: 'start' })
    h?.focus({ preventScroll: true })
  }
  return (
    <FullPage className="trends board">
      <section aria-labelledby="title">
        <div className="trends-head">
          <div className="stack">
            <Title>Trends</Title>
            <p className="muted">How prices for groups of comparable parts have moved over the last 12 months, region by region.</p>
          </div>
          <Segmented label="Region" value={region} onChange={setRegion} options={CHOICES} />
        </div>
        <ul className="trend-cards">
          {TREND_CATEGORIES.map((c) => (
            <li key={c}>
              <TrendCard data={data} reload={reload} category={c} groups={groups.value ? by[c].length : undefined} region={region} onClick={() => jump(c)} />
            </li>
          ))}
        </ul>
        <section className="stack" aria-labelledby="trends-faqs">
          <h2 id="trends-faqs">FAQs</h2>
          <dl className="faqs">
            {FAQS.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}
          </dl>
        </section>
        {groups.error && <Notice title="The trends could not be loaded" error><p>{groups.error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
        {!groups.value && !groups.error && <Notice title="Loading" />}
        {groups.value && !groups.value.length && <Notice title="No trends have been published yet"><p>They come with the next price publish.</p></Notice>}
      </section>
      {groups.value && groups.value.length > 0 && TREND_CATEGORIES.map((c) => <TrendSection key={c} data={data} reload={reload} category={c} groups={by[c]} region={region} />)}
    </FullPage>
  )
}

/** A part type's trend figures in the region chosen; All merges the three regions in euro. */
function useTrendFile({ data, reload }: Pick<PageProps, 'data' | 'reload'>, region: Choice, category: TrendCategory) {
  return useAsync(async () => {
    if (region !== 'all') return data.trends(region, category)
    const regions = Object.keys(REGIONS) as Region[]
    const files = await Promise.all(regions.map((r) => data.trends(r, category).catch(() => undefined)))
    if (files.every((f) => !f)) return data.trends('uk', category)
    return mergeTrends(Object.fromEntries(regions.map((r, i) => [r, files[i]])), data.manifest.rates)
  }, [data, region, category], reload, data.manifest.buildId)
}

/**
 * A card on the first page: the whole card leads to its section. The part type's picture on the left, then the name,
 * the line, and the groups and products charted in the region shown.
 */
function TrendCard({ data, reload, category, groups, region, onClick }: Pick<PageProps, 'data' | 'reload'> & { category: TrendCategory; groups: number | undefined; region: Choice; onClick: () => void }) {
  const file = useTrendFile({ data, reload }, region, category)
  const products = file.value ? new Set(Object.values(file.value.series).flatMap((s) => s.parts.map((p) => p.id))).size : undefined
  const n = (v: number | undefined, one: string, many: string) => (v === undefined ? '…' : `${count.format(v)} ${v === 1 ? one : many}`)
  return (
    <button type="button" className="panel trend-card" onClick={onClick}>
      <span className="card-image"><ShopPicture src={data.manifest.pictures?.[category]} lazy /></span>
      <span className="trend-card-text">
        <span className="trend-card-head">
          <span className="home-link-name">{SECTIONS[category].card}</span>
          <span className="round-arrow" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
          </span>
        </span>
        <span className="trend-card-note muted">{SECTIONS[category].note}</span>
        <span className="trend-card-counts">{n(groups, 'group', 'groups')} · {n(products, 'product', 'products')}</span>
      </span>
    </button>
  )
}

const count = new Intl.NumberFormat('en-IE')

function TrendSection({ data, reload, category, groups, region }: Pick<PageProps, 'data' | 'reload'> & { category: TrendCategory; groups: TrendGroup[]; region: Choice }) {
  const file = useTrendFile({ data, reload }, region, category)
  // Most parts first in the region shown (T-325); name order breaks ties and stands while the figures load.
  const sorted = useMemo(() => {
    const parts = (g: TrendGroup) => file.value?.series[g.id]?.parts.length ?? 0
    return file.value ? [...groups].sort((a, b) => parts(b) - parts(a)) : groups
  }, [groups, file.value])
  // On a phone one chart at a time, chosen from the Chart Index; no arrows (T-431).
  const narrow = useMedia('(max-width: 860px)')
  const paging = usePaging(sorted.length, narrow ? 1 : PAGE)
  // The chart shown larger in a pop-up (T-419).
  const [expanded, setExpanded] = useState<string | null>(null)
  const shown = sorted.slice(paging.from, paging.to)
  const big = expanded ? sorted.find((g) => g.id === expanded) : undefined
  // The Chart Index's search (T-418): every word in the group's name.
  const [find, setFind] = useState('')
  const words = find.toLowerCase().split(/\s+/).filter(Boolean)
  const listed = sorted.map((g, i) => ({ g, i })).filter(({ g }) => words.every((w) => g.name.toLowerCase().includes(w)))
  const id = `trends-${category}`
  return (
    <section className="trend-section" aria-labelledby={`${id}-title`}>
      <div className="stack">
        <h2 id={`${id}-title`} tabIndex={-1}>{SECTIONS[category].title}</h2>
        <p className="muted">{SECTIONS[category].line}</p>
      </div>
      {file.error && <Notice title="These trends could not be loaded" error><p>{file.error}</p></Notice>}
      {!groups.length ? <p className="muted">No groups yet.</p> : (
        <div className="trend-body">
          <nav className="trend-index" aria-label={`Chart Index: ${SECTIONS[category].title}`}>
            <h3>Chart Index</h3>
            <div className="find trend-find">
              <label className="sr" htmlFor={`${id}-find`}>Search the charts: {SECTIONS[category].title}</label>
              <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              <input id={`${id}-find`} type="search" placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} />
            </div>
            {!listed.length && <p className="small muted">No charts match.</p>}
            <ul>
              {listed.map(({ g, i }) => (
                // Only the top-left chart's group is marked; choosing one puts it top left (T-326).
                <li key={g.id}>
                  <button type="button" aria-pressed={i === paging.from} onClick={() => paging.first(i)}>{g.name}</button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="hub-row trend-row">
            <div className="trend-grid">{shown.map((g) => <TrendChart key={g.id} group={g} file={file.value} region={region} wide={false} onExpand={() => setExpanded(g.id)} />)}</div>
            {!narrow && <PageArrows paging={paging} size={PAGE} count={sorted.length} what="charts" />}
          </div>
        </div>
      )}
      {big && <BigChart group={big} file={file.value} region={region} onClose={() => setExpanded(null)} />}
    </section>
  )
}

/** A chart larger, in a pop-up over the page (T-419); Close, Escape or a click beside it closes it. */
function BigChart({ group, file, region, onClose }: { group: TrendGroup; file: TrendFile | null; region: Choice; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    return () => dialog.close()
  }, [])
  // On the body, so the full page's fitting to the window does not shrink it.
  return createPortal(
    <dialog ref={ref} className="part-dialog trend-dialog" aria-label={`${group.name}, larger`}
      onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <TrendChart group={group} file={file} region={region} wide onExpand={onClose} />
    </dialog>,
    document.body,
  )
}

const MONTH = new Intl.DateTimeFormat('en-IE', { month: 'short', timeZone: 'UTC' })
const THROUGH = new Intl.DateTimeFormat('en-IE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })

/** A round top for the y axis, from 0. */
function yTicks(high: number): number[] {
  const rough = Math.max(high, 100) / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)!
  return Array.from({ length: Math.ceil(high / step) + 1 }, (_, i) => i * step)
}

/**
 * One group's chart, as in the owner's reference picture (07 Dec): the daily average as a line, the daily low to high
 * as a shaded band, each part's price as a small mark, over a 12-month axis by month and a money axis from 0.
 */
function TrendChart({ group, file, region, wide, onExpand }: { group: TrendGroup; file: TrendFile | null; region: Choice; wide: boolean; onExpand: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(480)
  // Measured before the first paint, so a chart that comes into view never shows at the default size first.
  // In a pop-up not open yet the width is not known (auto); the watch below sets it once it is.
  useLayoutEffect(() => {
    const w = box.current ? parseFloat(getComputedStyle(box.current).width) : NaN
    if (Number.isFinite(w)) setWidth(Math.max(260, w))
  }, [])
  useEffect(() => {
    if (!box.current) return
    const watch = new ResizeObserver(([e]) => e && setWidth(Math.max(260, e.contentRect.width)))
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [])
  const { currency, name: regionName } = region === 'all' ? { currency: 'EUR' as const, name: 'any region' } : REGIONS[region]
  const series: TrendSeries | undefined = file?.series[group.id]
  // The board's 575 by 276 chart; an expanded chart a little flatter.
  // In the pop-up (T-419) a little flatter, and never taller than the window leaves room for.
  const height = Math.round(wide ? Math.max(220, Math.min(width * 0.45, innerHeight - 200)) : width * (276 / 575))
  const M = { top: 10, right: 12, bottom: 24, left: 60 }
  const money = (minor: number) => formatMoney(minor, currency).replace(/\.00$/, '')
  return (
    <article className="panel trend-chart" aria-labelledby={`chart-${group.id}`}>
      <div className="trend-chart-head">
        <h3 id={`chart-${group.id}`}>{group.name}</h3>
        <a href={categoryLink(group.category, group.query)}>View Products →</a>
        <button type="button" className={wide ? undefined : 'icon'} aria-label={wide ? undefined : `Show larger: ${group.name}`} aria-haspopup={wide ? undefined : 'dialog'} onClick={onExpand}>
          {wide ? 'Close' : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>}
        </button>
      </div>
      {/* The same size with or without prices, so a card never grows or shrinks (T-323). */}
      <div className="chart-box" ref={box} style={{ height }}>
        {!file ? <p className="small muted trend-empty">Loading</p> : !series ? <p className="small muted trend-empty">No prices in {regionName} for this group yet.</p> : (
          <Plot series={series} file={file} width={width} height={height} M={M} money={money} name={group.name} />
        )}
      </div>
      <p className="small muted trend-chart-foot">{file ? `History through ${THROUGH.format(new Date(file.through))} UTC${series ? ` · ${series.parts.length} ${series.parts.length === 1 ? 'part' : 'parts'}` : ''}` : ' '}</p>
    </article>
  )
}

function Plot({ series, file, width, height, M, money, name }: {
  series: TrendSeries; file: TrendFile; width: number; height: number; M: { top: number; right: number; bottom: number; left: number }
  money: (minor: number) => string; name: string
}) {
  const start = Date.parse(file.start)
  const end = Date.parse(file.through.slice(0, 10))
  // The axis is always 12 months, ending today, so a chart fills in as the year goes on.
  const from = end - 364 * DAY
  const x = (day: number) => M.left + ((start + day * DAY - from) / (end - from)) * (width - M.left - M.right)
  const highs = series.high.filter((v): v is number => v !== null)
  const ticks = yTicks(highs.length ? Math.max(...highs) * 1.05 : 100)
  const top = ticks.at(-1)!
  const y = (v: number) => M.top + (1 - v / top) * (height - M.top - M.bottom)
  // The band and line break where a day has no figure.
  const runs: number[][] = []
  series.avg.forEach((v, d) => {
    if (v === null) return
    if (d > 0 && series.avg[d - 1] !== null) runs.at(-1)!.push(d)
    else runs.push([d])
  })
  const band = runs.map((r) => `M${r.map((d) => `${x(d).toFixed(1)} ${y(series.high[d]!).toFixed(1)}`).join('L')}L${[...r].reverse().map((d) => `${x(d).toFixed(1)} ${y(series.low[d]!).toFixed(1)}`).join('L')}Z`).join('')
  const line = runs.map((r) => (r.length === 1 ? `M${x(r[0]!) - 2} ${y(series.avg[r[0]!]!)}h4` : `M${r.map((d) => `${x(d).toFixed(1)} ${y(series.avg[d]!).toFixed(1)}`).join('L')}`)).join('')
  // Each part's price as marks: on the days it changed and once a week (counted back from today), so a price that
  // holds still is dots, not a solid stripe; one mark per spot on the screen.
  const marks = new Set<string>()
  for (const p of series.parts) {
    const changed = new Set(p.steps.map(([d]) => d))
    for (let d = 0; d < file.days; d++) {
      if (!changed.has(d) && (file.days - 1 - d) % 7 !== 0) continue
      const v = priceOn(p.steps, d)
      if (v !== null) marks.add(`${Math.round(x(d))},${Math.round(y(v))}`)
    }
  }
  const months: number[] = []
  for (let m = new Date(from); m.getTime() <= end; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
    const first = Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), 1)
    if (first >= from) months.push(first)
  }
  const every = width < 520 ? 2 : 1
  const last = series.avg.findLastIndex((v) => v !== null)
  const label = last < 0 ? `${name}: no prices yet` : `${name}: on the last day an average of ${money(series.avg[last]!)}, from ${money(series.low[last]!)} to ${money(series.high[last]!)}`
  const tx = (t: number) => M.left + ((t - from) / (end - from)) * (width - M.left - M.right)
  return (
    <svg width={width} height={height} role="img" aria-label={label}>
      {ticks.map((t) => (
        <g key={t}>
          <line className="grid" x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} />
          <text x={M.left - 6} y={y(t) + 4} textAnchor="end">{money(t)}</text>
        </g>
      ))}
      {months.map((t, i) => i % every === 0 && <text key={t} x={tx(t)} y={height - 6} textAnchor="middle">{MONTH.format(new Date(t))}</text>)}
      <path className="trend-band" d={band} />
      <path className="trend-marks" d={[...marks].map((k) => { const [mx, my] = k.split(','); return `M${mx} ${my}h0.01` }).join('')} />
      <path className="trend-line" d={line} />
    </svg>
  )
}
