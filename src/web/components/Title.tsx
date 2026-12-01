import { useEffect, useRef } from 'react'

let firstPage = true

/** The page's one main heading. Arriving at a page puts the reader here. */
export function Title({ children }: { children: string }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    document.title = `${children} - Part prices`
    if (!firstPage) {
      scrollTo(0, 0)
      ref.current?.focus({ preventScroll: true })
    }
    firstPage = false
  }, [children])
  return <h1 id="title" tabIndex={-1} ref={ref}>{children}</h1>
}

export function backToTitle(): void {
  scrollTo(0, 0)
  document.getElementById('title')?.focus({ preventScroll: true })
}
