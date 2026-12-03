import { useCallback, useEffect, useRef, useState } from 'react'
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
import { useRoute } from './route.ts'
import type { Basis } from './rows.ts'
import { saved } from './saved.ts'
import { useTheme } from './theme.ts'

type State =
  | { at: 'loading' }
  | { at: 'locked'; problem?: string }
  | { at: 'open'; data: Data; key: CryptoKey }
  | { at: 'failed'; title: string; detail: string; key: CryptoKey; save: boolean }

export type PageProps = { data: Data; basis: Basis; reload: () => void }

export function App() {
  const [state, setState] = useState<State>({ at: 'loading' })
  const [basis, setBasisState] = useState<Basis>(() => (saved.get('basis') === 'landed' ? 'landed' : 'shop'))
  const [theme, setTheme] = useTheme()
  const route = useRoute()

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
  const setBasis = (b: Basis) => {
    saved.set('basis', b)
    setBasisState(b)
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

  const props: PageProps = { data: state.data, basis, reload: () => void open(state.key) }
  const build = state.data.manifest.buildId
  return (
    <Shell route={route} basis={basis} onBasis={setBasis} theme={theme} onTheme={setTheme} onLock={() => void lock()} builtAt={state.data.manifest.builtAt}>
      <Boundary key={build + route.page}>
      {route.page === 'drops' && <Drops key={build} {...props} />}
      {route.page === 'category' && <CategoryPage key={build + route.category} {...props} category={route.category} query={route.query} />}
      {route.page === 'part' && <Part key={build + route.id} {...props} category={route.category} id={route.id} />}
      {route.page === 'status' && <Status {...props} />}
      {route.page === 'about' && <About {...props} />}
      {route.page === 'misc' && <Misc key={build} {...props} />}
      {route.page === 'missing' && <div className="stack"><Title>Page not found</Title><Notice title="There is no page at this address"><a href="#/">Go to drops</a></Notice></div>}
      </Boundary>
    </Shell>
  )
}
