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
import aiBuilderPic from '../home/ai-builder.webp'
import allBuildsPic from '../home/all-builds.webp'
import createBuildPic from '../home/create-build.webp'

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
    case 'Compare': return <CompareArt />
    case 'Create a Build': return <BuildArt pic={createBuildPic} icon={<path d="M12 6v12M6 12h12" />} />
    case 'All Builds': return <BuildArt pic={allBuildsPic} icon={<><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>} />
    default: return <BuildArt pic={aiBuilderPic} icon={<><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6" /></>} />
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

/** Compare (T-349): three parts side by side, a row of specs across them, one row highlighted as differing. */
function CompareArt() {
  return (
    <svg viewBox="0 0 366 234" preserveAspectRatio="none">
      {[0, 1, 2].map((c) => <rect key={c} className="home-art-row" x={1 + c * 121.3} y="1" width="121.3" height="232" />)}
      {[0, 1, 2, 3].map((r) => (
        <g key={r}>
          {r === 2 && <rect className="home-art-row on" x="1" y={58 + r * 42} width="364" height="42" />}
          {[0, 1, 2].map((c) => <rect key={c} className="home-art-text" x={16 + c * 121.3} y={74 + r * 42} width={[70, 50, 84, 60][(r + c) % 4]} height="10" rx="5" />)}
        </g>
      ))}
      {[0, 1, 2].map((c) => <rect key={c} className="home-art-bar faint" x={30 + c * 121.3} y="14" width="62" height="34" />)}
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

/** The builds cards' pictures are the owner's photos (T-275): a case with parts, cases side by side, a build laid out. */
function BuildArt({ pic, icon }: { pic: string; icon: ReactNode }) {
  return (
    <span className="home-build-art">
      <img className="home-build-pic" src={pic} alt="" />
      <span className="home-build-icon">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
      </span>
    </span>
  )
}
