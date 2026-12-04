import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { importKey } from '../shared/crypto.ts'
import { Notice } from './components/bits.tsx'
import { Boundary } from './components/Boundary.tsx'
import { Title } from './components/Title.tsx'
import { Shell } from './components/Shell.tsx'
import { Unlock } from './components/Unlock.tsx'
import { forgetKey, loadKey, saveKey } from './data/keys.ts'
import { Data, loadManifest, NotFound, WrongCode } from './data/store.ts'
import { About } from './pages/About.tsx'
import { CategoryPage } from './pages/Category.tsx'
import { Drops } from './pages/Drops.tsx'
import { Misc } from './pages/Misc.tsx'
import { Part } from './pages/Part.tsx'
import { Status } from './pages/Status.tsx'
import { CATEGORY_NAMES, useRoute, type Route } from './route.ts'
import { saved } from './saved.ts'
import { useTheme } from './theme.ts'

type State =
  | { at: 'loading' }
  | { at: 'locked'; problem?: string }
  | { at: 'open'; data: Data; key: CryptoKey }
  | { at: 'failed'; title: string; detail: string; key: CryptoKey; save: boolean }

export type PageProps = { data: Data; reload: () => void }

export function App() {
  const [state, setState] = useState<State>({ at: 'loading' })
  const [, setTheme, shownTheme] = useTheme()
  const route = useRoute()
  // A part opens as a pop-up over the page it was opened from, which stays as it was (filters, page, scroll). Opened
  // from a link, it sits over its category.
  const behind = useRef<{ route: Route; hash: string } | null>(null)
  if (route.page !== 'part') behind.current = { route, hash: location.hash || '#/' }

  // Locking makes every load already under way out of date.
  const turn = useRef(0)
  const open = useCallback(async (key: CryptoKey, save = false) => {
    const mine = turn.current
    try {
      const manifest = await loadManifest(key)
      if (mine !== turn.current) return
      if (save) await saveKey(key)
      if (mine !== turn.current) return void forgetKey()
      setState({ at: 'open', key, data: new Data(key, manifest) })
    } catch (e) {
      if (mine !== turn.current) return
      if (e instanceof WrongCode) {
        setState({ at: 'locked', problem: 'That code does not open the current prices. It may have been replaced by a newer one.' })
      } else if (e instanceof NotFound) {
        setState({ at: 'failed', key, save, title: 'No prices have been published yet', detail: 'Run the publish command on your PC, then try again.' })
      } else {
        setState({ at: 'failed', key, save, title: 'The prices could not be loaded', detail: `Check your connection and try again. ${(e as Error).message}` })
      }
    }
  }, [])

  useEffect(() => {
    void loadKey().then((key) => {
      if (key) void open(key)
      else setState({ at: 'locked' })
    })
  }, [open])

  const unlock = async (code: string) => {
    try {
      await open(await importKey(code), true)
    } catch (e) {
      setState({ at: 'locked', problem: (e as Error).message })
    }
  }
  const lock = async () => {
    turn.current++
    await forgetKey()
    setState({ at: 'locked' })
  }

  if (state.at === 'loading') return <p className="unlock" role="status">Loading</p>
  if (state.at === 'locked') return <Unlock problem={state.problem} onUnlock={unlock} />
  if (state.at === 'failed') {
    return (
      <main>
        <Notice title={state.title} error>
          <p>{state.detail}</p>
          <div className="row">
            <button className="primary" type="button" onClick={() => void open(state.key, state.save)}>Try again</button>
            <button type="button" onClick={() => void lock()}>Use another code</button>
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
    <Shell route={route} theme={shownTheme} onTheme={setTheme} builtAt={state.data.manifest.builtAt}>
      <Boundary key={build + base.page}>
      {base.page === 'drops' && <Drops key={build} {...props} />}
      {base.page === 'category' && <CategoryPage key={build + base.category} {...props} category={base.category} query={base.query} />}
      {base.page === 'status' && <Status {...props} />}
      {base.page === 'about' && <About {...props} />}
      {base.page === 'misc' && <Misc key={build} {...props} />}
      {base.page === 'missing' && <div className="stack"><Title>Page not found</Title><Notice title="There is no page at this address"><a href="#/">Go to drops</a></Notice></div>}
      </Boundary>
      {route.page === 'part' && (
        <PartDialog back={() => { location.hash = back }} to={base.page === 'category' ? CATEGORY_NAMES[base.category] : base.page === 'drops' ? 'drops' : 'the list'}>
          <Boundary key={build + route.id}><Part key={build + route.id} {...props} category={route.category} id={route.id} /></Boundary>
        </PartDialog>
      )}
    </Shell>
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
