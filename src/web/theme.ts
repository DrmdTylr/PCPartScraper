import { useEffect, useState } from 'react'
import { saved } from './saved.ts'

export type Theme = 'system' | 'light' | 'dark'

/** The chosen theme ('system' until the owner flips the switch), a setter, and the theme actually shown. */
export function useTheme(): [Theme, (t: Theme) => void, 'light' | 'dark'] {
  const [theme, set] = useState<Theme>(() => {
    const t = saved.get('theme')
    return t === 'light' || t === 'dark' ? t : 'system'
  })
  const [shown, setShown] = useState<'light' | 'dark'>('light')
  useEffect(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const now = theme === 'system' ? (dark.matches ? 'dark' : 'light') : theme
      document.documentElement.dataset.theme = now
      setShown(now)
    }
    apply()
    saved.set('theme', theme)
    dark.addEventListener('change', apply)
    return () => dark.removeEventListener('change', apply)
  }, [theme])
  return [theme, set, shown]
}
