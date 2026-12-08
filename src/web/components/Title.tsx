import { useEffect, useRef, type ReactNode } from 'react'

let firstPage = true

/**
 * The page's one main heading. Arriving at a page puts the reader here. In a pop-up (a part's page) it keeps its own
 * id and leaves the page behind where it was scrolled to. `shown` lays the heading out differently from its plain text
 * (Home's welcome); the text still names the tab.
 */
export function Title({ children, id = 'title', popup = false, shown }: { children: string; id?: string; popup?: boolean; shown?: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    document.title = `${children} - PartCatcher`
    if (!firstPage) {
      if (!popup) scrollTo(0, 0)
      ref.current?.focus({ preventScroll: true })
    }
    firstPage = false
  }, [children, popup])
  return <h1 id={id} tabIndex={-1} ref={ref}>{shown ?? children}</h1>
}

export function backToTitle(): void {
  scrollTo(0, 0)
  document.getElementById('title')?.focus({ preventScroll: true })
}
