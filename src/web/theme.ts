import { useEffect, useState } from 'react'
import { saved } from './saved.ts'

export type Theme = 'system' | 'light' | 'dark'

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, set] = useState<Theme>(() => {
    const t = saved.get('theme')
    return t === 'light' || t === 'dark' ? t : 'system'
  })
  useEffect(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      document.documentElement.dataset.theme = theme === 'system' ? (dark.matches ? 'dark' : 'light') : theme
    }
    apply()
    saved.set('theme', theme)
    dark.addEventListener('change', apply)
    return () => dark.removeEventListener('change', apply)
  }, [theme])
  return [theme, set]
}
