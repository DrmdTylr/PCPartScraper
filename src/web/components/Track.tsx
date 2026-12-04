// Track a part (T-123) or save a category page's filters as a watch (T-124). Shown only to a logged-in account.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Category } from '../../shared/types.ts'
import { euroToCents, placesOf, useAccount, type Account } from '../data/account.ts'
import { formatEuro } from './bits.tsx'

const CLOSE = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>

/** Built only while open, so a page of cards does not carry a form for each. Focus goes back to the button on closing. */
export function Window({ title, onClose, children }: { title: string; onClose: () => void; children: (close: () => void) => ReactNode }) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current!
    if (!d.open) d.showModal()
  }, [])
  const close = () => dialog.current?.close()
  return (
    <dialog ref={dialog} className="options track" aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === dialog.current) close() }}>
      <div className="options-head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="icon" aria-label="Close" onClick={close}>{CLOSE}</button>
      </div>
      <div className="track-body">{children(close)}</div>
    </dialog>
  )
}

/** Picks a list, or names a new one, and a target; adds the item there. */
function AddForm({ account, label, targetLabel, item, done }: {
  account: Account; label: string; targetLabel: string; item: Record<string, unknown>; done: () => void
}) {
  const [list, setList] = useState(String(account.lists[0]?.id ?? 'new'))
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const id = useId()
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const cents = euroToCents(target)
    if (cents === 'bad') return setError('Enter the target in euro, such as 89.99, or leave it empty.')
    setBusy(true)
    setError(null)
    try {
      const listId = list === 'new' ? (await account.act('/lists', 'POST', { name: name.trim() }) as { id: number }).id : Number(list)
      await account.act(`/lists/${listId}/items`, 'POST', { ...item, target: cents })
      setList(String(listId))
      setName('')
      setTarget('')
      done()
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="track-form" onSubmit={(e) => void submit(e)}>
      <h3>{label}</h3>
      <label htmlFor={`${id}-list`}>List</label>
      <select id={`${id}-list`} value={list} onChange={(e) => setList(e.target.value)}>
        {account.lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        <option value="new">New list…</option>
      </select>
      {list === 'new' && <>
        <label htmlFor={`${id}-name`}>New list's name</label>
        <input id={`${id}-name`} type="text" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Such as Next PC" />
      </>}
      <label htmlFor={`${id}-target`}>{targetLabel} <span className="muted">(optional)</span></label>
      <input id={`${id}-target`} type="text" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="€" />
      {error && <p className="track-error" role="alert">{error}</p>}
      <button className="primary" type="submit" disabled={busy}>Save</button>
    </form>
  )
}

/** Track or Tracked, on part cards and the part page. */
export function TrackButton({ category, id, name }: { category: Category; id: string; name: string }) {
  const account = useAccount()
  const [open, setOpen] = useState(false)
  if (!account) return null
  const places = placesOf(account.lists, id)
  return (
    <>
      <button type="button" className={places.length ? 'track-button on' : 'track-button'} aria-haspopup="dialog"
        aria-label={`${places.length ? 'Tracked' : 'Track'}: ${name}`} onClick={() => setOpen(true)}>
        {places.length ? 'Tracked' : 'Track'}
      </button>
      {open && (
        <Window title={`Track ${name}`} onClose={() => setOpen(false)}>
          {() => <>
            {places.length > 0 && (
              <div className="track-places">
                <h3>Tracked in</h3>
                <ul>
                  {places.map(({ list, item }) => (
                    <li key={item.id}>
                      <span><strong>{list.name}</strong>{item.target !== null && <span className="muted"> · target {formatEuro(item.target)}</span>}</span>
                      <button type="button" onClick={() => void account.act(`/items/${item.id}`, 'DELETE')}>Untrack</button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <AddForm account={account} label={places.length ? 'Add to another list, or change the target' : 'Add to a list'} targetLabel="Target price"
              item={{ kind: 'part', category, partId: id, label: name }} done={() => undefined} />
          </>}
        </Window>
      )}
    </>
  )
}

/** Save as watch, on a category page: the current filters and search, including parts that appear later. */
export function WatchButton({ category, query, label }: { category: Category; query: string; label: string }) {
  const account = useAccount()
  const [open, setOpen] = useState(false)
  if (!account) return null
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>Save as watch</button>
      {open && (
        <Window title="Save as watch" onClose={() => setOpen(false)}>
          {(close) => <>
            <p className="small muted">Saves these filters and search: <strong>{label}</strong>. Parts that match, now or later, show in the list.</p>
            <AddForm account={account} label="Add to a list" targetLabel="Any match under"
              item={{ kind: 'watch', category, query, label }} done={close} />
          </>}
        </Window>
      )}
    </>
  )
}
