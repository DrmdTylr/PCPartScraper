import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { useAccount, type Account } from '../data/account.ts'
import { navSections } from '../nav.ts'
import { hubLink, type Route } from '../route.ts'
import type { Theme } from '../theme.ts'
import { useNow } from '../hooks.ts'
import { formatTime, Notice, Segmented } from './bits.tsx'
import { Notifications } from './Notifications.tsx'
import { setChoosing, useChoosing } from './BuildButton.tsx'

type Props = {
  route: Route; theme: 'light' | 'dark'; onTheme: (t: Theme) => void
  builtAt: string; children: ReactNode
}

const icon = (d: ReactNode, size = 20) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)
const MENU = icon(<path d="M4 6h16M4 12h16M4 18h16" />)
const GEAR = icon(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></>)
const CLOSE = icon(<path d="M18 6 6 18M6 6l12 12" />)

/** Closes a window opened with showModal when the click lands on its backdrop. */
const closeOnBackdrop = (ref: RefObject<HTMLDialogElement | null>) => (e: MouseEvent) => {
  if (e.target === ref.current) ref.current?.close()
}

/**
 * A swipe from left to right opens the menu (T-401), and one from right to left closes it again (T-402): one finger,
 * mostly sideways, at least 60px, within 600ms. Opening is left alone when another window is open, or when the swipe
 * starts on a field, a slider, a chart, or a box that can still scroll back to the left, such as a wide table.
 */
function useSwipeOpen(menu: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    let start: { x: number; y: number; at: number } | null = null
    const down = (e: TouchEvent) => {
      start = null
      const t = e.touches[0]
      if (e.touches.length !== 1 || !t) return
      if (menu.current?.open) return void (start = { x: t.clientX, y: t.clientY, at: performance.now() })
      if (document.querySelector('dialog[open]')) return
      for (let el = e.target as Element | null; el && el !== document.body; el = el.parentElement) {
        if (el.matches('input, textarea, select, .chart-box, .slider')) return
        if (el.scrollLeft > 0 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return
      }
      start = { x: t.clientX, y: t.clientY, at: performance.now() }
    }
    const up = (e: TouchEvent) => {
      const t = e.changedTouches[0]
      if (!start || !t) return
      const dx = t.clientX - start.x, dy = Math.abs(t.clientY - start.y)
      const swiped = Math.abs(dx) >= 60 && dy < Math.abs(dx) / 2 && performance.now() - start.at < 600
      start = null
      if (!swiped || !menu.current) return
      if (menu.current.open) { if (dx < 0) menu.current.close() }
      else if (dx > 0 && !document.querySelector('dialog[open]')) menu.current.showModal()
    }
    addEventListener('touchstart', down, { passive: true })
    addEventListener('touchend', up, { passive: true })
    return () => { removeEventListener('touchstart', down); removeEventListener('touchend', up) }
  }, [menu])
}

export function Shell({ route, theme, onTheme, builtAt, children }: Props) {
  const menu = useRef<HTMLDialogElement>(null)
  useSwipeOpen(menu)
  const settings = useRef<HTMLDialogElement>(null)
  const current = (on: boolean) => (on ? { 'aria-current': 'page' as const } : {})
  const days = Math.floor((useNow() - Date.parse(builtAt)) / 86_400_000)
  const closeMenu = () => menu.current?.close()
  const account = useAccount()
  // Choosing a part for a saved build that is gone (deleted in another tab, or by the owner) is dropped (T-424);
  // otherwise every card click would add to it and fail with "No such build". Build 0 is the new build, kept in the tab.
  const choosing = useChoosing()
  useEffect(() => {
    if (choosing && choosing.build !== 0 && account?.builds && !account.builds.some((b) => b.id === choosing.build)) setChoosing(null)
  }, [choosing, account])
  const [tab, setTab] = useState<'general' | 'notifications'>('general')
  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
      <header className="shell-head">
        <button type="button" className="icon" aria-label="Menu" aria-haspopup="dialog" onClick={() => menu.current?.showModal()}>{MENU}</button>
        <a className="brand" href="#/">PartCatcher</a>
        <div className="shell-tools">
          <ThemeSwitch theme={theme} onTheme={onTheme} />
          {account && <button type="button" className="icon" aria-label="Settings" aria-haspopup="dialog" onClick={() => settings.current?.showModal()}>{GEAR}</button>}
        </div>
      </header>
      <dialog ref={menu} className="menu-drawer" aria-label="Menu" onClick={closeOnBackdrop(menu)}>
        <div className="menu-drawer-body">
          <div className="options-head">
            <a className="brand" href="#/" onClick={closeMenu}>PartCatcher</a>
            <button type="button" className="icon" aria-label="Close menu" onClick={closeMenu}>{CLOSE}</button>
          </div>
          <nav aria-label="Main">
            <a href="#/" onClick={closeMenu} {...current(route.page === 'home')}>Home</a>
            {account && <a href={hubLink()} onClick={closeMenu} {...current(route.page === 'hub')}>My Hub</a>}
            {navSections(account).map((s) => (
              <section key={s.title} aria-labelledby={`nav-${s.title}`}>
                <h2 id={`nav-${s.title}`}>{s.title}</h2>
                {s.links.map((l) => <a key={l.href} href={l.href} onClick={closeMenu} {...current(l.on(route))}>{l.label}</a>)}
              </section>
            ))}
          </nav>
        </div>
      </dialog>
      <dialog ref={settings} className="options settings" aria-labelledby="settings-title" onClick={closeOnBackdrop(settings)}>
        <div className="options-head">
          <h2 id="settings-title">Settings</h2>
          <button type="button" className="icon" aria-label="Close settings" onClick={() => settings.current?.close()}>{CLOSE}</button>
        </div>
        {account && <Segmented label="Settings" value={tab} onChange={setTab} options={[['general', 'General'], ['notifications', 'Notifications']]} />}
        {tab === 'notifications' && account ? (
          <>
            <Notifications account={account} />
            <WebhookSetting account={account} />
          </>
        ) : account && <AccountSettings account={account} />}
      </dialog>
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

/** The logged-in account: Log out and the password (T-122). */
function AccountSettings({ account }: { account: Account }) {
  return (
    <>
      <div className="setting account-setting">
        <span className="account-who">
          <span className="account-avatar" aria-hidden="true">{account.username.slice(0, 1).toUpperCase()}</span>
          <span><span className="small muted">Logged in as </span><strong>{account.username}</strong></span>
        </span>
        <button type="button" onClick={() => void account.logout()}>Log out</button>
      </div>
      <PasswordSetting account={account} />
    </>
  )
}

/** Where the account's alerts go (T-126). */
function WebhookSetting({ account }: { account: Account }) {
  const [hook, setHook] = useState('')
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const save = (webhook: string | null) => (e?: FormEvent) => {
    e?.preventDefault()
    account.setWebhook(webhook).then(
      () => { setHook(''); setMessage({ text: webhook ? 'Saved. Alerts for your lists go to this channel.' : 'Removed. No alerts are sent.', error: false }) },
      (x: Error) => setMessage({ text: x.message, error: true }),
    )
  }
  return (
    <form className="setting webhook-setting" onSubmit={save(hook.trim())}>
      <label htmlFor="webhook">Discord alerts for my lists</label>
      <p className="small muted">{account.webhook ? 'A channel is set.' : 'No channel is set, so no alerts are sent.'} Paste a webhook address from the channel's Integrations settings to {account.webhook ? 'replace it' : 'set one'}.</p>
      <input id="webhook" type="url" required value={hook} onChange={(e) => setHook(e.target.value)} placeholder="https://discord.com/api/webhooks/…" />
      <div className="row">
        <button className="primary" type="submit">Save</button>
        {account.webhook && <button type="button" onClick={() => save(null)()}>Remove</button>}
      </div>
      {message && <p className={message.error ? 'track-error small' : 'small'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    </form>
  )
}

/** Change password: other browsers are logged out, this one stays in. */
function PasswordSetting({ account }: { account: Account }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    account.changePassword(current, next).then(
      () => { setCurrent(''); setNext(''); setMessage({ text: 'Password changed. Other browsers are logged out.', error: false }) },
      (x: Error) => setMessage({ text: x.message, error: true }),
    )
  }
  return (
    <form className="setting webhook-setting" onSubmit={submit}>
      <span className="setting-title">Change password</span>
      <label className="small" htmlFor="current-password">Current password</label>
      <input id="current-password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
      <label className="small" htmlFor="new-password">New password (at least 8 characters)</label>
      <input id="new-password" type="password" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} />
      <div className="row"><button type="submit">Change password</button></div>
      {message && <p className={message.error ? 'track-error small' : 'small'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    </form>
  )
}

/** Light or dark, at the top right of every page (T-243). */
function ThemeSwitch({ theme, onTheme }: { theme: 'light' | 'dark'; onTheme: (t: Theme) => void }) {
  return (
    <button type="button" role="switch" className="theme-switch" aria-checked={theme === 'dark'} aria-label="Dark mode"
      onClick={() => onTheme(theme === 'dark' ? 'light' : 'dark')}>
      <svg className="sun" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor" /><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      <svg className="moon" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" fill="currentColor" /></svg>
      <span className="knob" />
    </button>
  )
}
