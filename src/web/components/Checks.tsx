// A build's compatibility checks (T-176, T-177): passed, a problem (with why), or can't check. Warnings only.
import type { Check } from '../compat.ts'

const MARK = { pass: '✓', fail: '⚠', unknown: '?' } as const
const SAID = { pass: 'Passed', fail: 'Problem', unknown: "Can't check" } as const

/** brief: a passed check shows only its name, its reason kept for screen readers (This Build's one-line rows, T-303). */
export function Checks({ checks, shops, brief = false }: { checks: Check[]; shops: Map<string, { name: string }>; brief?: boolean }) {
  return (
    <ul className="checks">
      {checks.map((c, i) => (
        <li key={`${c.id}${i}`} className={c.status}>
          <span className="mark" aria-hidden="true">{MARK[c.status]}</span>
          <div>
            <strong>{c.label}</strong> <span className="sr">{SAID[c.status]}: </span>
            <span className={brief && c.status === 'pass' ? 'sr' : c.status === 'pass' ? 'small muted' : 'small'}>{c.status === 'unknown' ? `can't check: ${c.why[0]!.toLowerCase()}${c.why.slice(1)}` : c.why}</span>
            {c.shops.length > 0 && !(brief && c.status === 'pass') && <div className="small muted">Read from {c.shops.map((s) => shops.get(s)?.name ?? s).join(' and ')}'s listing: check before buying.</div>}
          </div>
        </li>
      ))}
    </ul>
  )
}
