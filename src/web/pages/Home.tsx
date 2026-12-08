// Home (T-244): full-page sections that scroll one at a time (board note: like fullPage.js), each a group of the menu.
// Sizes and places follow the board (T-258, T-262): each card a title, a picture of what is behind it, then its line.
// The card lines are drafts for the owner to OK (T-255).
import type { ReactNode } from 'react'
import { CATEGORIES } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { formatTime, ShopPicture } from '../components/bits.tsx'
import { Title } from '../components/Title.tsx'
import { FullPage } from '../components/FullPage.tsx'
import { useAccount } from '../data/account.ts'
import { navSections, type NavLink } from '../nav.ts'
import { MENU_PARTS } from '../route.ts'

const count = new Intl.NumberFormat('en-IE')

/** Each section's look on the board: tall cards with a picture, the part cards, or the build cards with a round icon. */
const KIND: Record<string, string> = { 'Price Tracking': 'home-tiles', Parts: 'home-parts', Builds: 'home-tiles home-builds', 'Useful Tools': 'home-tiles home-tools' }

export function Home({ data }: PageProps) {
  const { manifest } = data
  const account = useAccount()
  const total = CATEGORIES.reduce((n, c) => n + (manifest.counts[c] ?? 0), 0)
  const sections = navSections(account)
  return (
    <FullPage className="home-sections board">
      <section className="home-section home-welcome" id="home-0" aria-labelledby="title">
        <Title shown={<><span className="home-welcome-to">Welcome To</span> <span className="brand">PartCatcher</span></>}>Welcome To PartCatcher</Title>
        <p className="muted">{count.format(total)} parts from {manifest.shops.length} shops, last published {formatTime(manifest.builtAt)}.</p>
      </section>
      {sections.map((s, i) => (
        <section key={s.title} className={`home-section ${KIND[s.title] ?? 'home-tiles'}`} id={`home-${i + 1}`} aria-labelledby={`home-${s.title}`}>
          <h2 id={`home-${s.title}`}>{s.title}</h2>
          <ul className="home-links">
            {s.title === 'Parts' ? MENU_PARTS.map((c, j) => (
              <li key={c}>
                <a href={s.links[j]!.href}>
                  <span className="home-part-text">
                    <span className="home-link-name">{s.links[j]!.label.replace('Motherboard', 'Mother­board')}</span>
                    <span className="small muted">{count.format(manifest.counts[c] ?? 0)} parts</span>
                    {manifest.listings && <span className="small muted">{count.format(manifest.listings[c])} Listings</span>}
                  </span>
                  <span className="card-image"><ShopPicture src={manifest.pictures?.[c]} lazy /></span>
                </a>
              </li>
            )) : s.links.map((l) => (
              <li key={l.href}>
                <a href={l.href}>
                  <span className="home-link-name">{l.label}</span>
                  <span className="home-art" aria-hidden="true">{art(l)}</span>
                  <span className="home-note">{l.note}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </FullPage>
  )
}

/** The picture on a card, as drawn on the board: a line chart, a list, a column chart, or a PC with a round icon. */
function art(l: NavLink): ReactNode {
  switch (l.label) {
    case 'Drops':
    case 'Trends': return <LineArt />
    case 'My Lists': return <ListArt />
    case 'Benchmarks': return <BarsArt />
    case 'Create a Build': return <BuildArt icon={<path d="M12 6v12M6 12h12" />} />
    case 'All Builds': return <BuildArt icon={<><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>} />
    default: return <BuildArt icon={<><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6" /></>} />
  }
}

const AXES = <path className="home-art-axis" d="M18 8V218H356" />

function LineArt() {
  return (
    <svg viewBox="0 0 366 234" preserveAspectRatio="none">
      {AXES}
      <polyline className="home-art-faint" points="22,214 108,120 196,150 284,96 340,60" />
      <polyline className="home-art-line" points="22,170 108,154 200,96 284,96 340,116" />
    </svg>
  )
}

function BarsArt() {
  const bars = [[40, 120], [80, 150], [140, 96], [180, 140], [240, 70], [280, 86]] as const
  return (
    <svg viewBox="0 0 366 234" preserveAspectRatio="none">
      {AXES}
      {bars.map(([x, h], i) => <rect key={x} className={i % 2 ? 'home-art-bar' : 'home-art-bar faint'} x={x} y={218 - h} width="36" height={h} />)}
    </svg>
  )
}

function ListArt() {
  return (
    <svg viewBox="0 0 366 234" preserveAspectRatio="none">
      {[120, 90, 140, 70, 110].map((w, r) => (
        <g key={r}>
          <rect className={r === 0 ? 'home-art-row on' : 'home-art-row'} x="1" y={1 + r * 46.4} width="364" height="46.4" />
          <rect className="home-art-text" x="16" y={19 + r * 46.4} width={w} height="10" rx="5" />
        </g>
      ))}
    </svg>
  )
}

function BuildArt({ icon }: { icon: ReactNode }) {
  return (
    <span className="home-build-art">
      <PcArt />
      <span className="home-build-icon">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
      </span>
    </span>
  )
}

/** A PC tower with a glass side (T-270): two fans and a graphics card behind it, the power button lit. */
function PcArt() {
  return (
    <svg className="home-pc" viewBox="0 0 355 187" preserveAspectRatio="xMidYMid meet">
      <rect className="home-pc-case" x="118" y="16" width="112" height="150" rx="8" />
      <rect className="home-pc-glass" x="128" y="26" width="70" height="130" rx="3" />
      <circle className="home-pc-fan" cx="163" cy="56" r="16" />
      <circle className="home-pc-fan" cx="163" cy="98" r="16" />
      <path className="home-pc-blade" d="M163 44v24M151 56h24M163 86v24M151 98h24" />
      <rect className="home-pc-gpu" x="134" y="128" width="58" height="12" rx="2" />
      <path className="home-pc-blade" d="M208 30v126" />
      <circle className="home-pc-power" cx="219" cy="34" r="4.5" />
      <rect className="home-pc-foot" x="128" y="166" width="16" height="5" rx="2" />
      <rect className="home-pc-foot" x="204" y="166" width="16" height="5" rx="2" />
    </svg>
  )
}
