import { useCallback, useEffect, useState } from 'react'
import { importKey } from '../shared/crypto.ts'
import { Notice } from './components/bits.tsx'
import { Shell } from './components/Shell.tsx'
import { Unlock } from './components/Unlock.tsx'
import { forgetKey, loadKey, saveKey } from './data/keys.ts'
import { Data, loadManifest, NotFound, WrongCode } from './data/store.ts'
import { About } from './pages/About.tsx'
import { CategoryPage } from './pages/Category.tsx'
import { Drops } from './pages/Drops.tsx'
import { Part } from './pages/Part.tsx'
import { Status } from './pages/Status.tsx'
import { useRoute } from './route.ts'
import type { Basis } from './rows.ts'
import { useTheme } from './theme.ts'

type State =
  | { at: 'loading' }
  | { at: 'locked'; problem?: string }
  | { at: 'open'; data: Data; key: CryptoKey }
  | { at: 'failed'; title: string; detail: string; key: CryptoKey }

export type PageProps = { data: Data; basis: Basis; reload: () => void }

export function App() {
  const [state, setState] = useState<State>({ at: 'loading' })
  const [basis, setBasisState] = useState<Basis>(() => (localStorage.getItem('basis') === 'landed' ? 'landed' : 'shop'))
  const [theme, setTheme] = useTheme()
  const route = useRoute()

  const open = useCallback(async (key: CryptoKey) => {
    try {
      const manifest = await loadManifest(key)
      setState({ at: 'open', key, data: new Data(key, manifest) })
      return true
    } catch (e) {
      if (e instanceof WrongCode) {
        setState({ at: 'locked', problem: 'That code does not open the current prices. It may have been replaced by a newer one.' })
      } else if (e instanceof NotFound) {
        setState({ at: 'failed', key, title: 'No prices have been published yet', detail: 'Run the publish command on your PC, then try again.' })
      } else {
        setState({ at: 'failed', key, title: 'The prices could not be loaded', detail: `Check your connection and try again. ${(e as Error).message}` })
      }
      return false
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
      const key = await importKey(code)
      if (await open(key)) await saveKey(key)
    } catch (e) {
      setState({ at: 'locked', problem: (e as Error).message })
    }
  }
  const lock = async () => {
    await forgetKey()
    setState({ at: 'locked' })
  }
  const setBasis = (b: Basis) => {
    localStorage.setItem('basis', b)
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
            <button className="primary" type="button" onClick={() => void open(state.key)}>Try again</button>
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
      {route.page === 'drops' && <Drops key={build} {...props} />}
      {route.page === 'category' && <CategoryPage key={build + route.category} {...props} category={route.category} query={route.query} />}
      {route.page === 'part' && <Part key={build + route.id} {...props} category={route.category} id={route.id} />}
      {route.page === 'status' && <Status {...props} />}
      {route.page === 'about' && <About {...props} />}
      {route.page === 'missing' && <Notice title="There is no page at this address"><a href="#/">Go to drops</a></Notice>}
    </Shell>
  )
}
