import { useEffect, useState } from 'react'
import { NotFound } from './store.ts'

export type Async<T> = { value: T | null; error: string | null }

// One reload per published build: if its files are missing, asking again will not find them.
const reloadedFor = new Set<string>()

/** Loads data for a page. If a publish replaced the files meanwhile, reloads the site's data. */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[], reload: () => void, build: string): Async<T> {
  const [state, set] = useState<Async<T>>({ value: null, error: null })
  useEffect(() => {
    let live = true
    set({ value: null, error: null })
    load().then(
      (value) => live && set({ value, error: null }),
      (e: Error) => {
        if (!live) return
        if (e instanceof NotFound && !reloadedFor.has(build)) {
          reloadedFor.add(build)
          reload()
        } else if (e instanceof NotFound) set({ value: null, error: 'Some price files are missing. Publish again from your PC.' })
        else set({ value: null, error: e.message || 'The data could not be opened.' })
      },
    )
    return () => {
      live = false
    }
  }, deps)
  return state
}
