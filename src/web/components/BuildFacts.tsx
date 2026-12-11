/**
 * The strip under a build's bar: Compatibility on green (red when a check fails), Estimated Wattage on blue at the right.
 */
export function BuildFacts({ fail, summary, watts, details }: { fail: boolean; summary: string; watts: string; details?: string }) {
  return (
    <div className={fail ? 'build-facts fail' : 'build-facts'}>
      <p className="build-compat">
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <circle cx="10" cy="10" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.8" />
          {fail
            ? <path d="M7 7l6 6M13 7l-6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            : <path d="M6.3 10.3l2.5 2.5 4.9-5.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
        </svg>
        <span><strong>Compatibility:</strong> {summary}{details && <> · <a href={details} onClick={(e) => {
          // The address holds the page (#/b/...), so the link scrolls to the full page holding the list (T-416) in place of changing it.
          e.preventDefault()
          document.getElementById(details.slice(1))?.closest('section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }}>details</a></>}</span>
      </p>
      <p className="build-watts">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M11.5 1.5 4 11.2h5l-1 7.3 7.5-9.7h-5z" fill="currentColor" /></svg>
        <strong>Estimated Wattage: <span className="num">{watts}</span></strong>
      </p>
    </div>
  )
}
