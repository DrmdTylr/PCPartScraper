import type { ReactNode } from 'react'
import { CATEGORIES } from '../../shared/types.ts'
import { CATEGORY_NAMES, type Route } from '../route.ts'
import type { Theme } from '../theme.ts'
import { useNow } from '../hooks.ts'
import { formatTime, Notice } from './bits.tsx'

type Props = {
  route: Route; theme: 'light' | 'dark'; onTheme: (t: Theme) => void
  builtAt: string; children: ReactNode
}

export function Shell({ route, theme, onTheme, builtAt, children }: Props) {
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
          <button type="button" role="switch" className="theme-switch" aria-checked={theme === 'dark'} aria-label="Dark mode"
            onClick={() => onTheme(theme === 'dark' ? 'light' : 'dark')}>
            <svg className="sun" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor" /><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            <svg className="moon" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" fill="currentColor" /></svg>
            <span className="knob" />
          </button>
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
