// Home (T-244): full-page sections that scroll one at a time (board note: like fullPage.js), each a group of the menu.
// The card lines are drafts for the owner to OK (T-255).
import { CATEGORIES } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { formatTime, ShopPicture } from '../components/bits.tsx'
import { Title } from '../components/Title.tsx'
import { useAccount } from '../data/account.ts'
import { navSections } from '../nav.ts'
import { MENU_PARTS } from '../route.ts'

const count = new Intl.NumberFormat('en-IE')

export function Home({ data }: PageProps) {
  const { manifest } = data
  const account = useAccount()
  const total = CATEGORIES.reduce((n, c) => n + (manifest.counts[c] ?? 0), 0)
  const sections = navSections(account)
  const next = (i: number) => () => document.getElementById(`home-${i + 1}`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  return (
    <div className="home-sections">
      <section className="home-section home-welcome" id="home-0" aria-labelledby="title">
        <Title>Welcome To PartCatcher</Title>
        <p className="muted">{count.format(total)} parts from {manifest.shops.length} shops, last published {formatTime(manifest.builtAt)}.</p>
        <Down onClick={next(0)} label={`Go to ${sections[0]!.title}`} />
      </section>
      {sections.map((s, i) => (
        <section key={s.title} className="home-section" id={`home-${i + 1}`} aria-labelledby={`home-${s.title}`}>
          <h2 id={`home-${s.title}`}>{s.title}</h2>
          <ul className={s.title === 'Parts' ? 'home-links home-parts' : 'home-links'}>
            {s.title === 'Parts' ? MENU_PARTS.map((c, j) => (
              <li key={c}>
                <a href={s.links[j]!.href}>
                  <span className="card-image"><ShopPicture src={manifest.pictures?.[c]} lazy /></span>
                  <span className="home-link-name">{s.links[j]!.label}</span>
                  <span className="small muted">{count.format(manifest.counts[c] ?? 0)} parts</span>
                  {manifest.listings && <span className="small muted">{count.format(manifest.listings[c])} Listings</span>}
                </a>
              </li>
            )) : s.links.map((l) => (
              <li key={l.href}>
                <a href={l.href}>
                  <span className="home-link-name">{l.label}</span>
                  <span className="small muted">{l.note}</span>
                </a>
              </li>
            ))}
          </ul>
          {i + 1 < sections.length && <Down onClick={next(i + 1)} label={`Go to ${sections[i + 1]!.title}`} />}
        </section>
      ))}
    </div>
  )
}

function Down({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" className="round-arrow home-down" aria-label={label} onClick={onClick}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
    </button>
  )
}
