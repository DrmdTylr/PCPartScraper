// Home (T-244): full-page sections that scroll one at a time (board note: like fullPage.js), each a group of the menu,
// centered with large cards as on the board (T-258).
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
  return (
    <div className="fullpage home-sections">
      <section className="home-section home-welcome" id="home-0" aria-labelledby="title">
        <Title>Welcome To PartCatcher</Title>
        <p className="muted">{count.format(total)} parts from {manifest.shops.length} shops, last published {formatTime(manifest.builtAt)}.</p>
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
        </section>
      ))}
    </div>
  )
}

