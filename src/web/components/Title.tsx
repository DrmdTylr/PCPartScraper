import { useEffect, useRef } from 'react'

let firstPage = true

/**
 * The page's one main heading. Arriving at a page puts the reader here. In a pop-up (a part's page) it keeps its own
 * id and leaves the page behind where it was scrolled to.
 */
export function Title({ children, id = 'title', popup = false }: { children: string; id?: string; popup?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    document.title = `${children} - PartCatcher`
    if (!firstPage) {
      if (!popup) scrollTo(0, 0)
      ref.current?.focus({ preventScroll: true })
    }
    firstPage = false
  }, [children, popup])
  return <h1 id={id} tabIndex={-1} ref={ref}>{children}</h1>
}

export function backToTitle(): void {
  scrollTo(0, 0)
  document.getElementById('title')?.focus({ preventScroll: true })
}
