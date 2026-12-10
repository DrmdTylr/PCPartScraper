// The round arrow at the right of a row of cards or charts (T-229, T-235): it shows the next few, then the first again.
import { useState } from 'react'

/** Which of `count` things are shown, `size` at a time, and the arrow's step. */
export function usePaging(count: number, size: number) {
  const [start, setStart] = useState(0)
  // A list that got shorter (a removed card) never leaves an empty page.
  const from = start < count ? start : 0
  return {
    from, to: Math.min(from + size, count), next: () => setStart(from + size < count ? from + size : 0), many: count > size,
    /** One page back; nothing on the first page. */
    prev: () => setStart(Math.max(0, from - size)),
    /** Brings thing i into view, at the front unless it is already shown. */
    show: (i: number) => { if (i < from || i >= from + size) setStart(Math.min(i, Math.max(0, count - size))) },
    /** Starts the page at thing i, even when that leaves the page short. */
    first: (i: number) => setStart(Math.max(0, Math.min(i, count - 1))),
  }
}

const ARROW = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
)

/** what: "lists", "builds" or "charts". */
export function MoreButton({ paging, size, count, what }: { paging: ReturnType<typeof usePaging>; size: number; count: number; what: string }) {
  if (!paging.many) return null
  const last = paging.to >= count
  return (
    <button type="button" className="round-arrow" onClick={paging.next}
      aria-label={last ? `Show the first ${size} ${what}` : `Show the next ${Math.min(size, count - paging.to)} ${what}`}>
      {ARROW}
    </button>
  )
}

const BACK = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </svg>
)

/** A left arrow once past the first page and a right arrow while more follow, instead of wrapping round (T-278); My Hub and Trends (T-280). */
export function PageArrows({ paging, size, count, what }: { paging: ReturnType<typeof usePaging>; size: number; count: number; what: string }) {
  if (!paging.many) return null
  return (
    <>
      {paging.from > 0 && (
        <button type="button" className="round-arrow back" onClick={paging.prev} aria-label={`Show the previous ${size} ${what}`}>{BACK}</button>
      )}
      {paging.to < count && (
        <button type="button" className="round-arrow" onClick={paging.next} aria-label={`Show the next ${Math.min(size, count - paging.to)} ${what}`}>{ARROW}</button>
      )}
    </>
  )
}

/** "Showing 9–12 of 12", for the reader and screen readers. */
export const Showing = ({ paging, count }: { paging: ReturnType<typeof usePaging>; count: number }) =>
  paging.many ? <span className="muted small num" role="status">Showing {paging.from + 1}–{paging.to} of {count}</span> : null
