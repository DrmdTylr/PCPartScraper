// More options on a part card (T-388): a round button that spins into a cross and shows Build, Track and Compare beside it.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

export function CardMenu({ name, children }: { name: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const items = useId()
  useEffect(() => {
    if (!open) return
    // A click outside closes it; the Build and Track windows sit inside the box, so working in them does not.
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !box.current?.querySelector('dialog[open]')) setOpen(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div ref={box} className={open ? 'card-menu open' : 'card-menu'}>
      {/* Kept mounted while closed so an open Build or Track window stays open; inert keeps hidden buttons out of tab order. */}
      <div id={items} className="card-menu-items" inert={!open}>{children}</div>
      <button type="button" className="card-menu-toggle" aria-expanded={open} aria-controls={items}
        aria-label={open ? `Close options: ${name}` : `More options: ${name}`} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <g className="dots" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></g>
          <g className="cross" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></g>
        </svg>
      </button>
    </div>
  )
}
