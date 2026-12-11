// Full pages (T-264): each section is exactly one window high and a scroll moves a whole page. The window's scrollbar
// is replaced by one dot per page at the right edge; the current page's dot is filled, and a dot goes to its page.
// Phones (T-429) get none of it: the sections stack and the page scrolls as any other, so no script runs there.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useMedia } from '../hooks.ts'

export function FullPage({ className, children }: { className: string; children: ReactNode }) {
  const phone = useMedia('(max-width: 860px)')
  return phone ? <div className={`stacked ${className}`}>{children}</div> : <Paged className={className}>{children}</Paged>
}

function Paged({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pages, setPages] = useState<HTMLElement[]>([])
  const [at, setAt] = useState(0)

  // The pages are the sections as they are now: some appear only once their data has loaded.
  useEffect(() => {
    const box = ref.current!
    const read = () => setPages([...box.children].filter((e): e is HTMLElement => e.tagName === 'SECTION'))
    read()
    const watch = new MutationObserver(read)
    watch.observe(box, { childList: true })
    return () => watch.disconnect()
  }, [])

  // The footer shares the last page, so nothing scrolls past it.
  useLayoutEffect(() => {
    const foot = document.querySelector<HTMLElement>('.shell-foot')
    if (!foot) return
    const set = () => document.documentElement.style.setProperty('--foot-h', `${foot.offsetHeight}px`)
    set()
    const size = new ResizeObserver(set)
    size.observe(foot)
    return () => { size.disconnect(); document.documentElement.style.removeProperty('--foot-h') }
  }, [])

  // A page whose content is taller than the window is drawn smaller until it fits, down to three quarters; below that
  // (a phone) it scrolls inside its page. The rankings fit by scrolling their table instead.
  useEffect(() => {
    let frame = 0
    const fit = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        for (const p of pages) {
          if (p.querySelector('.table-scroll')) continue
          const was = p.style.getPropertyValue('--fit')
          p.style.removeProperty('--fit')
          const pad = parseFloat(getComputedStyle(p).paddingTop) + parseFloat(getComputedStyle(p).paddingBottom)
          let f = p.scrollHeight > p.clientHeight + 1 ? Math.max(0.75, Math.floor(((p.clientHeight - pad) / (p.scrollHeight - pad)) * 100) / 100) : 1
          if (f < 1) p.style.setProperty('--fit', String(f))
          else if (was) p.style.removeProperty('--fit')
          // The gaps between the page's parts do not shrink, so step down a little more while it still runs over.
          while (f > 0.75 && p.scrollHeight > p.clientHeight + 1) p.style.setProperty('--fit', String(f = Math.round((f - 0.02) * 100) / 100))
        }
      })
    }
    fit()
    const size = new ResizeObserver(fit)
    pages.forEach((p) => { size.observe(p); [...p.children].forEach((c) => size.observe(c)) })
    const added = new MutationObserver(fit)
    pages.forEach((p) => added.observe(p, { childList: true, subtree: true }))
    return () => { cancelAnimationFrame(frame); size.disconnect(); added.disconnect() }
  }, [pages])

  // One turn of the wheel, or one swipe of a touchpad, goes to the next or the previous page. A box inside the page
  // that can still scroll that way, such as the rankings, scrolls first.
  useEffect(() => {
    let quietAt = 0
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || !pages.length || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return
      const down = e.deltaY > 0
      for (let el = e.target as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
        if (el.closest('dialog[open]')) return
        if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)
          && (down ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0)) return
      }
      e.preventDefault()
      // A swipe sends many events; the page moves once, and again only after the wheel has rested.
      const now = performance.now()
      const resting = now > quietAt
      quietAt = now + 250
      if (!resting) return
      quietAt = now + 700
      const tops = pages.map((p) => Math.round(p.getBoundingClientRect().top - 57))
      const here = tops.reduce((b, t, i) => (Math.abs(t) < Math.abs(tops[b]!) ? i : b), 0)
      const next = Math.max(0, Math.min(pages.length - 1, here + (down ? 1 : -1)))
      if (next !== here) pages[next]!.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    addEventListener('wheel', wheel, { passive: false })
    return () => removeEventListener('wheel', wheel)
  }, [pages])

  // The current page is the one filling most of the window.
  useEffect(() => {
    if (!pages.length) return
    const seen = new Map<Element, number>()
    const watch = new IntersectionObserver((list) => {
      for (const e of list) seen.set(e.target, e.intersectionRatio)
      let best = 0
      pages.forEach((p, i) => { if ((seen.get(p) ?? 0) > (seen.get(pages[best]!) ?? 0)) best = i })
      setAt(best)
    }, { threshold: [0, 0.25, 0.5, 0.75, 1] })
    pages.forEach((p) => watch.observe(p))
    return () => watch.disconnect()
  }, [pages])

  return (
    <>
      <div ref={ref} className={`fullpage ${className}`}>{children}</div>
      {pages.length > 1 && (
        <nav className="page-dots" aria-label="Pages">
          {pages.map((p, i) => (
            <button key={i} type="button" aria-label={`Page ${i + 1}: ${name(p)}`} aria-current={i === at ? 'true' : undefined}
              onClick={() => p.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
          ))}
        </nav>
      )}
    </>
  )
}

/** A page's name is its heading. */
const name = (p: HTMLElement) => p.querySelector('h1, h2')?.textContent?.trim() ?? ''
