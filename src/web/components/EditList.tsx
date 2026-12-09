// The Edit List pop-up (T-253), opened by Edit on a My Lists card: what the watch or tracked part is and matches, its
// trend, its target and best price, and Remove.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { Category } from '../../shared/types.ts'
import { euroToCents, type Account } from '../data/account.ts'
import { parseQuery } from '../facets.ts'
import { FILTERS } from '../filters/defs.ts'
import { describeQuery } from '../lists.ts'
import type { ListEntry } from '../pages/Hub.tsx'
import { categoryLink, partLink } from '../route.ts'
import { formatEuro, Price, ShopLink, ShopPicture, Spark } from './bits.tsx'

/** Matches shown before See All (wireframe). */
const SHOWN = 5

const CLOSE = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>

export function EditList({ entry, account, shops, onClose }: { entry: ListEntry; account: Account; shops: Map<string, { name: string; host: string }>; onClose: () => void }) {
  const { item, row, matches } = entry
  const category = item.category as Category
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal()
  }, [])
  const close = () => dialog.current?.close()
  const [editing, setEditing] = useState(false)
  const saved = item.target === null ? '' : (item.target / 100).toFixed(2)
  const [target, setTarget] = useState(saved)
  const [renaming, setRenaming] = useState(false)
  const [label, setLabel] = useState(item.label)
  const [error, setError] = useState<string | null>(null)
  const run = (p: Promise<unknown>, then: () => void) => p.then(() => { then(); setError(null) }, (e: Error) => setError(e.message))
  // The target saves on Enter or when the field loses focus (owner, T-295); Cancel and Escape put it back.
  const saveTarget = (e?: FormEvent) => {
    e?.preventDefault()
    const cents = euroToCents(target)
    if (cents === 'bad') return setError('Enter the target in euro, such as 89.99, or leave it empty.')
    if (cents === item.target) { setEditing(false); setError(null); return }
    run(account.act(`/items/${item.id}`, 'PATCH', { target: cents }), () => setEditing(false))
  }
  const cancelTarget = () => { setEditing(false); setTarget(saved); setError(null) }
  const rename = (e: FormEvent) => {
    e.preventDefault()
    run(account.act(`/items/${item.id}`, 'PATCH', { label: label.trim() }), () => setRenaming(false))
  }
  const name = item.kind === 'part' ? row?.product.name ?? item.label : item.label
  // The search on one line, without the part type the heading already gives.
  const search = item.kind === 'watch' && FILTERS[category]
    ? describeQuery(category, parseQuery(item.query ?? '', FILTERS[category]), {}).replace(/^[^:]*(: |$)/, '') || 'Every part of this type'
    : null
  const best = row?.best ?? null
  const shop = best ? shops.get(best.shop) : undefined
  const shown = item.kind === 'watch' ? matches : row ? [row] : []
  return (
    <dialog ref={dialog} className="options edit-list" aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === dialog.current) close() }}>
      <div className="options-head">
        {renaming ? (
          <form className="row" onSubmit={rename}>
            <label className="sr" htmlFor={`${id}-name`}>Name</label>
            <input id={`${id}-name`} type="text" required maxLength={200} value={label} onChange={(e) => setLabel(e.target.value)} autoFocus />
            <button className="primary" type="submit">Save</button>
            <button type="button" onClick={() => { setRenaming(false); setLabel(item.label) }}>Cancel</button>
          </form>
        ) : (
          <div className="row">
            <h2 id={id}>{name}</h2>
            <span className="badge watch">{item.kind === 'watch' ? 'Watch' : 'Tracked part'}</span>
            {item.kind === 'watch' && <button type="button" className="plain small" onClick={() => setRenaming(true)}>Rename</button>}
          </div>
        )}
        <button type="button" className="icon" aria-label="Close" onClick={close}>{CLOSE}</button>
      </div>
      <div className="edit-list-body">
        <div className="stack">
          {search && <p className="edit-list-search">{search}</p>}
          {shown.length ? (
            <div className="table-scroll">
              <table>
                <caption className="sr">{item.kind === 'watch' ? 'Parts that match, cheapest first' : 'The part'}</caption>
                <thead><tr><th>Name</th><th className="right">Price</th><th>Trend</th></tr></thead>
                <tbody>
                  {shown.slice(0, SHOWN).map((m) => (
                    <tr key={m.id}>
                      <td><a className="name" href={partLink(category, m.id)}>{m.product.name}</a></td>
                      <td className="right"><Price cents={m.price} /></td>
                      <td>{m.best && <Spark trend={m.best.trend} end={m.best.lastSeen} width={96} height={28} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="muted">{item.kind === 'watch' ? 'No parts match this search today.' : 'This part is no longer listed: it may have been joined to another part.'}</p>}
          {item.kind === 'watch' && matches.length > SHOWN && <a className="button" href={categoryLink(category, item.query ?? '')}>See All {matches.length}</a>}
        </div>
        <div className="stack edit-list-side">
          <div className="card-image part-box part-image"><ShopPicture src={best?.image ?? row?.product.offers.find((o) => o.image)?.image} /></div>
          <div className="stack">
            <h3>Trend</h3>
            <div className="spark-box">{best ? <Spark trend={best.trend} end={best.lastSeen} width={320} height={96} /> : <span className="small muted">No price line yet</span>}</div>
          </div>
          {editing ? (
            <form className="edit-list-target" onSubmit={saveTarget}>
              <label htmlFor={`${id}-target`}>{item.kind === 'watch' ? 'Any match under' : 'Target price'}</label>
              <input id={`${id}-target`} type="text" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="€" autoFocus
                onBlur={() => saveTarget()} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); cancelTarget() } }} />
              {/* mousedown would blur the field first and save it */}
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={cancelTarget}>Cancel</button>
            </form>
          ) : (
            <div className="edit-list-line">
              <span>Target: {item.target === null ? <span className="muted">None</span> : <strong className="num">{item.kind === 'watch' ? 'Under ' : ''}{formatEuro(item.target)}</strong>}</span>
              <button type="button" aria-label="Edit target" onClick={() => setEditing(true)}>Edit</button>
            </div>
          )}
          <div className="edit-list-line">
            <span>Best Price: {row?.price != null ? <strong className="price num">{formatEuro(row.price)}</strong> : <span className="muted">None</span>}
              {shop && <span className="small muted"> at {shop.name}</span>}</span>
            {best && shop && <ShopLink className="button" url={best.url} host={shop.host}>Visit</ShopLink>}
          </div>
          {error && <p className="track-error small" role="alert">{error}</p>}
          <button type="button" className="edit-list-remove" onClick={() => run(account.act(`/items/${item.id}`, 'DELETE'), close)}>Remove</button>
        </div>
      </div>
    </dialog>
  )
}
