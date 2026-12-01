import { useEffect, useState } from 'react'
import { NotFound } from './store.ts'

export type Async<T> = { value: T | null; error: string | null }

let lastMissing = ''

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
        // A file that is still missing after reloading will not appear by reloading again.
        if (e instanceof NotFound && e.message !== lastMissing) {
          lastMissing = e.message
          reload()
        } else if (e instanceof NotFound) set({ value: null, error: 'Some price files are missing. Publish again from your PC.' })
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
