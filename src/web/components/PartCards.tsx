// The eight part cards (Home's Parts, T-244), shared with the Compare page's first step (T-351): picture, name, parts and
// listings; where each card leads is the caller's.
import type { Manifest } from '../../publish/bundle.ts'
import type { Category } from '../../shared/types.ts'
import { MENU_NAMES, MENU_PARTS } from '../route.ts'
import { ShopPicture } from './bits.tsx'

const count = new Intl.NumberFormat('en-IE')

export function PartCards({ manifest, href, current }: { manifest: Manifest; href: (c: Category) => string; current?: Category | null }) {
  return (
    <ul className="home-links">
      {MENU_PARTS.map((c) => (
        <li key={c}>
          <a href={href(c)} aria-current={c === current ? 'page' : undefined}>
            <span className="home-part-text">
              <span className="home-link-name">{MENU_NAMES[c].replace('Motherboard', 'Mother­board')}</span>
              <span className="small muted">{count.format(manifest.counts[c] ?? 0)} parts</span>
              {manifest.listings && <span className="small muted">{count.format(manifest.listings[c])} Listings</span>}
            </span>
            <span className="card-image"><ShopPicture src={manifest.pictures?.[c]} lazy /></span>
          </a>
        </li>
      ))}
    </ul>
  )
}
