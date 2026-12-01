import { useEffect, useState, useSyncExternalStore } from 'react'

/** The current time, refreshed every few minutes so prices go stale in an open tab. */
export function useNow(): number {
  const [now, set] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), 5 * 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore((f) => {
    const m = matchMedia(query)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, () => matchMedia(query).matches)
}
