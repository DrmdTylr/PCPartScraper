import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { importKey } from '../shared/crypto.ts'
import { Notice } from './components/bits.tsx'
import { Boundary } from './components/Boundary.tsx'
import { Title } from './components/Title.tsx'
import { Shell } from './components/Shell.tsx'
import { Login, Unlock } from './components/Unlock.tsx'
import { AccountContext, API, call, LoggedOut, type Account, type Build, type List } from './data/account.ts'
import { forgetKey, forgetSession, loadKey, loadSession, saveKey, saveSession } from './data/keys.ts'
import { Data, loadManifest, NotFound, WrongCode } from './data/store.ts'
import { About } from './pages/About.tsx'
import { Benchmarks } from './pages/Benchmarks.tsx'
import { Compare } from './pages/Compare.tsx'
import { Builder } from './pages/Builder.tsx'
import { Build as BuildPage } from './pages/Build.tsx'
import { Builds } from './pages/Builds.tsx'
import { CategoryPage } from './pages/Category.tsx'
import { Drops } from './pages/Drops.tsx'
import { Home } from './pages/Home.tsx'
import { Hub } from './pages/Hub.tsx'
import { Misc } from './pages/Misc.tsx'
import { Part } from './pages/Part.tsx'
import { Status } from './pages/Status.tsx'
import { Trends } from './pages/Trends.tsx'
import { CATEGORY_NAMES, useRoute, type Route } from './route.ts'
import { saved } from './saved.ts'
import { useTheme } from './theme.ts'

type State =
  | { at: 'loading' }
  | { at: 'locked'; problem?: string }
  | { at: 'login'; problem?: string; note?: string }
  | { at: 'open'; data: Data; key: CryptoKey }
  | { at: 'failed'; title: string; detail: string; key?: CryptoKey; save: boolean }

export type PageProps = { data: Data; reload: () => void }

/** Build pictures fetched this visit, by build and version. */
const pictures = new Map<string, Promise<string>>()

type Me = { username: string; webhook: boolean; owner: boolean; lists: List[]; builds: Build[] | null }

export function App() {
  const [state, setState] = useState<State>({ at: 'loading' })
  const [, setTheme, shownTheme] = useTheme()
  const route = useRoute()
  // A part opens as a pop-up over the page it was opened from, which stays as it was (filters, page, scroll). Opened
  // from a link, it sits over its category.
  const behind = useRef<{ route: Route; hash: string } | null>(null)
  if (route.page !== 'part') behind.current = { route, hash: location.hash || '#/' }

  // With accounts (T-122): the login session, and what the account holds.
  const session = useRef<string | null>(null)
  const [me, setMe] = useState<Me | null>(null)

  // Locking makes every load already under way out of date.
  const turn = useRef(0)
  const toLogin = useCallback(async (problem?: string, note?: string) => {
    turn.current++
    session.current = null
    setMe(null)
    await Promise.all([forgetKey(), forgetSession()])
    setState({ at: 'login', ...(problem ? { problem } : {}), ...(note ? { note } : {}) })
  }, [])

  /** Asks the API who is logged in, with the current data key. A removed account is logged out here. */
  const refresh = useCallback(async (): Promise<string | null> => {
    if (!session.current) return null
    try {
      const [who, { lists }, builds] = await Promise.all([
        call<{ username: string; webhook: boolean; owner?: boolean; dataKey: string }>(session.current, '/me'),
        call<{ lists: List[] }>(session.current, '/lists'),
        // An accounts server older than builds (T-139) answers 404: the site then works without them.
        call<{ builds: Build[] }>(session.current, '/builds').then((r) => r.builds, (e: Error) => {
          if (e instanceof LoggedOut) throw e
          return null
        }),
      ])
      setMe({ username: who.username, webhook: who.webhook, owner: who.owner === true, lists, builds })
      return who.dataKey
    } catch (e) {
      if (e instanceof LoggedOut) void toLogin(undefined, 'You have been logged out. Log in again.')
      return null
    }
  }, [toLogin])

  const open = useCallback(async (key: CryptoKey, save = false, retried = false) => {
    const mine = turn.current
    try {
      const manifest = await loadManifest(key)
      if (mine !== turn.current) return
      if (save) await saveKey(key)
      if (mine !== turn.current) return void forgetKey()
      setState({ at: 'open', key, data: new Data(key, manifest) })
    } catch (e) {
      if (mine !== turn.current) return
      if (e instanceof WrongCode && session.current && !retried) {
        // The prices were published with a new key: the API gives it to accounts still invited.
        const code = await refresh()
        if (code && mine === turn.current) return void open(await importKey(code), true, true)
      }
      if (e instanceof WrongCode) {
        if (API) setState({ at: 'login', problem: 'The prices could not be opened with this account. Log in again.' })
        else setState({ at: 'locked', problem: 'That code does not open the current prices. It may have been replaced by a newer one.' })
      } else if (e instanceof NotFound) {
        setState({ at: 'failed', key, save, title: 'No prices have been published yet', detail: 'Run the publish command on your PC, then try again.' })
      } else {
        setState({ at: 'failed', key, save, title: 'The prices could not be loaded', detail: `Check your connection and try again. ${(e as Error).message}` })
      }
    }
  }, [refresh])

  /** Opens the site for a session: the stored key at once, then the account in the background. */
  const start = useCallback(async (token: string, code?: string) => {
    session.current = token
    if (code) return void Promise.all([open(await importKey(code), true), refresh()])
    const key = await loadKey()
    if (key) return void Promise.all([open(key), refresh()])
    const fresh = await refresh()
    if (fresh) void open(await importKey(fresh), true)
    else if (session.current) setState({ at: 'failed', save: false, title: 'Your account could not be checked', detail: 'Check your connection and try again.' })
  }, [open, refresh])

  useEffect(() => {
    if (!API) {
      void loadKey().then((key) => {
        if (key) void open(key)
        else setState({ at: 'locked' })
      })
      return
    }
    void loadSession().then((token) => {
      if (token) void start(token)
      else setState({ at: 'login' })
    })
  }, [open, start])

  const unlock = async (code: string) => {
    try {
      await open(await importKey(code), true)
    } catch (e) {
      setState({ at: 'locked', problem: (e as Error).message })
    }
  }
  const lock = async () => {
    if (API) return void toLogin()
    turn.current++
    await forgetKey()
    setState({ at: 'locked' })
  }

  const account = useMemo((): Account | null => {
    if (!me || !session.current) return null
    const token = session.current
    const guard = <T,>(p: Promise<T>) => p.catch((e: Error) => {
      if (e instanceof LoggedOut) void toLogin(undefined, 'You have been logged out. Log in again.')
      throw e
    })
    return {
      ...me,
      act: async (path, method, body) => {
        // Reloaded after a refusal too (T-424): a build deleted elsewhere then goes from this tab instead of failing on every click.
        try {
          return await guard(call(token, path, method, body))
        } finally {
          await refresh().catch(() => undefined)
        }
      },
      read: (path) => guard(call(token, path)),
      picture: (build, version) => {
        const key = `${build}|${version}`
        let p = pictures.get(key)
        if (!p) {
          // Kept for the visit, so going back and forth between pages does not fetch it again.
          p = fetch(`${API}/builds/${build}/image?v=${encodeURIComponent(version)}`, { headers: { authorization: `Bearer ${token}` } })
            .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`The picture could not be loaded (${r.status}).`))))
            .then((b) => URL.createObjectURL(b))
          p.catch(() => pictures.delete(key))
          pictures.set(key, p)
        }
        return p
      },
      changePassword: async (current, next) => {
        await guard(call(token, '/me/password', 'POST', { current, password: next }))
      },
      setWebhook: async (webhook) => {
        const r = await guard(call<{ webhook: boolean }>(token, '/me', 'PATCH', { webhook }))
        setMe((m) => (m ? { ...m, webhook: r.webhook } : m))
      },
      logout: async () => {
        await call(token, '/logout', 'POST').catch(() => undefined)
        await toLogin(undefined, 'You are logged out.')
      },
    }
  }, [me, refresh, toLogin])

  if (state.at === 'loading') return <p className="unlock" role="status">Loading</p>
  if (state.at === 'locked') return <Unlock problem={state.problem} onUnlock={unlock} />
  if (state.at === 'login') {
    const enter = (path: '/login' | '/signup') => async (username: string, password: string) => {
      const r = await call<{ session: string; dataKey: string }>(null, path, 'POST', { username, password })
      await saveSession(r.session)
      await start(r.session, r.dataKey)
    }
    return <Login problem={state.problem} note={state.note} onLogin={enter('/login')} onSignup={enter('/signup')} />
  }
  if (state.at === 'failed') {
    return (
      <main>
        <Notice title={state.title} error>
          <p>{state.detail}</p>
          <div className="row">
            <button className="primary" type="button" onClick={() => (state.key ? void open(state.key, state.save) : location.reload())}>Try again</button>
            <button type="button" onClick={() => void lock()}>{API ? 'Log in again' : 'Use another code'}</button>
          </div>
        </Notice>
      </main>
    )
  }

  const props: PageProps = { data: state.data, reload: () => void open(state.key) }
  const build = state.data.manifest.buildId
  const base: Route = route.page === 'part' ? behind.current?.route ?? { page: 'category', category: route.category, query: '' } : route
  const back = route.page === 'part' ? behind.current?.hash ?? `#/c/${route.category}` : ''
  return (
    <AccountContext.Provider value={account}>
    <Shell route={route} theme={shownTheme} onTheme={setTheme} builtAt={state.data.manifest.builtAt}>
      <Boundary key={build + base.page}>
      {base.page === 'home' && <Home {...props} />}
      {base.page === 'drops' && <Drops key={build} {...props} />}
      {base.page === 'category' && <CategoryPage key={build + base.category} {...props} category={base.category} query={base.query} />}
      {base.page === 'status' && <Status {...props} />}
      {base.page === 'about' && <About {...props} />}
      {base.page === 'misc' && <Misc key={build} {...props} />}
      {base.page === 'hub' && <Hub key={build} {...props} section={base.section} />}
      {base.page === 'builds' && <Builds key={build} {...props} mine={false} />}
      {base.page === 'trends' && <Trends key={build} {...props} />}
      {base.page === 'benchmarks' && <Benchmarks key={build + base.tab} {...props} tab={base.tab} />}
      {base.page === 'builder' && <Builder key={build} {...props} />}
      {base.page === 'compare' && <Compare key={build + (base.category ?? '')} {...props} category={base.category} ids={base.ids} />}
      {base.page === 'build' && <BuildPage key={build + (base.id ?? (base.ai ? 'ai' : 'new'))} {...props} id={base.id} ai={!!base.ai} />}
      {base.page === 'missing' && <div className="stack"><Title>Page not found</Title><Notice title="There is no page at this address"><a href="#/">Go to the home page</a></Notice></div>}
      </Boundary>
      {route.page === 'part' && (
        <PartDialog back={() => { location.hash = back }} to={base.page === 'category' ? CATEGORY_NAMES[base.category] : base.page === 'drops' ? 'drops' : base.page === 'home' ? 'the home page' : base.page === 'build' ? 'the build' : base.page === 'hub' ? 'My Hub' : base.page === 'compare' ? 'the comparison' : 'the page'}>
          <Boundary key={build + route.id}><Part key={build + route.id} {...props} category={route.category} id={route.id} /></Boundary>
        </PartDialog>
      )}
    </Shell>
    </AccountContext.Provider>
  )
}

/** A part's page as a pop-up: Back, Escape or a click beside it returns to the page behind. */
function PartDialog({ back, to, children }: { back: () => void; to: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  // The page behind keeps its tab title while the pop-up is open, and gets it back after.
  const [title] = useState(() => document.title)
  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    // Opening puts the reader at the part's heading, not on Back.
    document.getElementById('part-title')?.focus({ preventScroll: true })
    return () => { dialog.close(); document.title = title }
  }, [title])
  return (
    <dialog ref={ref} className="part-dialog" aria-labelledby="part-title"
      onCancel={(e) => { e.preventDefault(); back() }} onClick={(e) => { if (e.target === e.currentTarget) back() }}>
      <div className="part-dialog-head"><button type="button" onClick={back}>← Back to {to}</button></div>
      <div className="part-dialog-body">{children}</div>
    </dialog>
  )
}
