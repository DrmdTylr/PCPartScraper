import { useEffect, useState } from 'react'
import { NotFound } from './store.ts'

export type Async<T> = { value: T | null; error: string | null }

/** Loads data for a page. If a publish replaced the files meanwhile, reloads the site's data once. */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[], reload: () => void): Async<T> {
  const [state, set] = useState<Async<T>>({ value: null, error: null })
  useEffect(() => {
    let live = true
    set({ value: null, error: null })
    load().then(
      (value) => live && set({ value, error: null }),
      (e: Error) => {
        if (!live) return
        if (e instanceof NotFound) reload()
        else set({ value: null, error: e.message || 'The data could not be opened.' })
      },
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line
  }, deps)
  return state
}
