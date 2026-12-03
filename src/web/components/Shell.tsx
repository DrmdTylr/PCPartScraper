import type { ReactNode } from 'react'
import { CATEGORIES } from '../../shared/types.ts'
import { CATEGORY_NAMES, type Route } from '../route.ts'
import type { Basis } from '../rows.ts'
import type { Theme } from '../theme.ts'
import { useNow } from '../hooks.ts'
import { formatTime, Notice, Segmented } from './bits.tsx'

type Props = {
  route: Route; basis: Basis; onBasis: (b: Basis) => void; theme: Theme; onTheme: (t: Theme) => void
  onLock: () => void; builtAt: string; children: ReactNode
}

export function Shell({ route, basis, onBasis, theme, onTheme, onLock, builtAt, children }: Props) {
  const current = (on: boolean) => (on ? { 'aria-current': 'page' as const } : {})
  const category = route.page === 'category' || route.page === 'part' ? route.category : null
  const days = Math.floor((useNow() - Date.parse(builtAt)) / 86_400_000)
  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
      <header className="shell-head">
        <a className="brand" href="#/">Part prices</a>
        <nav aria-label="Main">
          <a href="#/" {...current(route.page === 'drops')}>Drops</a>
          {CATEGORIES.map((c) => <a key={c} href={`#/c/${c}`} {...current(category === c)}>{CATEGORY_NAMES[c]}</a>)}
        </nav>
        <div className="shell-tools">
          <Segmented label="Price shown" value={basis} onChange={onBasis} options={[['shop', 'Shop price'], ['landed', 'To Ireland (estimate)']]} />
          <label>
            <span className="sr">Theme</span>
            <select value={theme} onChange={(e) => onTheme(e.target.value as Theme)}>
              <option value="system">System theme</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <button type="button" onClick={onLock}>Lock</button>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        {days >= 1 && <Notice title={`Prices have not been published for ${days} ${days === 1 ? 'day' : 'days'}`}><p>Check that your PC is on and the schedule is running. Old prices are greyed out.</p></Notice>}
        {children}
      </main>
      <footer className="shell-foot small muted">
        <span>Published {formatTime(builtAt)}</span>
        <a href="#/status" {...current(route.page === 'status')}>Shop status</a>
        <a href="#/misc" {...current(route.page === 'misc')}>Misc parts</a>
        <a href="#/about" {...current(route.page === 'about')}>About these prices</a>
      </footer>
    </>
  )
}
