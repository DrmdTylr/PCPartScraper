import { CATEGORIES } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { formatTime } from '../components/bits.tsx'
import { Title } from '../components/Title.tsx'
import { useAccount } from '../data/account.ts'
import { navSections } from '../nav.ts'

const count = new Intl.NumberFormat('en-IE')

/** Where the site starts: what it holds, and every page in the menu's groups with a line on each. */
export function Home({ data }: PageProps) {
  const { manifest } = data
  const account = useAccount()
  const total = CATEGORIES.reduce((n, c) => n + (manifest.counts[c] ?? 0), 0)
  const parts = new Map(CATEGORIES.map((c) => [`#/c/${c}`, manifest.counts[c] ?? 0]))
  return (
    <div className="stack home">
      <div className="stack">
        <Title>PartCatcher</Title>
        <p className="muted">
          {count.format(total)} parts from {manifest.shops.length} shops, last published {formatTime(manifest.builtAt)}.
        </p>
      </div>
      {navSections(account).map((s) => (
        <section key={s.title} className="stack" aria-labelledby={`home-${s.title}`}>
          <h2 id={`home-${s.title}`}>{s.title}</h2>
          <ul className="home-links">
            {s.links.map((l) => (
              <li key={l.href}>
                <a href={l.href}>
                  <span className="home-link-name">{l.label}</span>
                  <span className="small muted">{parts.has(l.href) ? `${count.format(parts.get(l.href)!)} parts` : l.note}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
