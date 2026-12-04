import { useState, type ReactNode } from 'react'
import { trendPath } from '../chart.ts'

const euro = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' })
const native = { GBP: new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'GBP' }), EUR: euro }
export const formatEuro = (cents: number) => euro.format(cents / 100)
export const formatMoney = (minor: number, currency: 'GBP' | 'EUR') => native[currency].format(minor / 100)

const dayTime = new Intl.DateTimeFormat('en-IE', { dateStyle: 'medium', timeStyle: 'short' })
const dayOnly = new Intl.DateTimeFormat('en-IE', { dateStyle: 'medium' })
export const formatTime = (at: string | number) => dayTime.format(new Date(at))
export const formatDay = (at: string | number) => dayOnly.format(new Date(at))

export function Price({ cents, stale = false }: { cents: number | null; stale?: boolean }) {
  if (cents === null) return <span className="muted">No current price</span>
  return <span className={stale ? 'price stale' : 'price'}>{formatEuro(cents)}</span>
}

export const StaleNote = ({ at }: { at: string }) => <span className="muted small">Last seen {formatTime(at)}</span>

/** The price staircase. */
export function Spark({ trend, end, down = false, width = 96, height = 28 }: {
  trend: [string, number][]; end: string; down?: boolean; width?: number; height?: number
}) {
  return (
    <svg className={down ? 'spark down' : 'spark'} width={width} height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={trendPath(trend, end, width, height)} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function Notice({ title, children, error = false }: { title: string; children?: ReactNode; error?: boolean }) {
  return (
    <div className={error ? 'notice error' : 'notice'} role={error ? 'alert' : 'status'}>
      <strong>{title}</strong>
      {children}
    </div>
  )
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  )
}

/** Links to shops open safely; anything else is shown as plain text. */
export function ShopLink({ url, host, className, children }: { url: string; host: string; className?: string; children: ReactNode }) {
  const ok = URL.canParse(url) && new URL(url).protocol === 'https:' && new URL(url).host === host
  if (!ok) return <span>{children}</span>
  return <a className={className} href={url} target="_blank" rel="noopener noreferrer nofollow">{children}</a>
}

/**
 * The shop's own picture, linked rather than copied; no referrer, so shops do not learn this site's address. A missing
 * or broken one shows a placeholder. Once it loads, its top-left corner, blown up behind it, fills the box, so the box
 * takes the picture's own background (a grey studio shot sits on grey, not on a white frame). Pictures come from other
 * sites, so their pixels cannot be read; a CSS background needs no such access.
 */
export function ShopPicture({ src, lazy = false }: { src: string | undefined; lazy?: boolean }) {
  const [broken, setBroken] = useState(false)
  const [loaded, setLoaded] = useState(false)
  return src && !broken
    ? <>
      {loaded && <span className="pic-ground" aria-hidden="true" style={{ backgroundImage: `url("${src.replace(/["\\\s]/g, encodeURIComponent)}")` }} />}
      <img src={src} alt="" loading={lazy ? 'lazy' : undefined} decoding="async" referrerPolicy="no-referrer" onLoad={() => setLoaded(true)} onError={() => setBroken(true)} />
    </>
    : (
      <svg className="no-image" width="56" height="56" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="9" cy="10" r="1.8" fill="currentColor" />
        <path d="M4 18l5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    )
}
