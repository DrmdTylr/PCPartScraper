// Add to build (T-140): on part cards and the part page. Shown only to a logged-in account whose server has builds.
import { useId, useState, useSyncExternalStore, type FormEvent } from 'react'
import type { Category } from '../../shared/types.ts'
import { slotName, slotPhrase } from '../builds.ts'
import { useAccount, type Account } from '../data/account.ts'
import { buildLink } from '../route.ts'
import { Window } from './Track.tsx'

/**
 * "Choose a CPU" on a build page opens the CPU page for that build: until a part is added or the choice is cancelled,
 * that category's cards add straight to the build. Kept for the tab only.
 */
export type Choosing = { build: number; name: string; category: Category }
const KEY = 'choosing'
const listeners = new Set<() => void>()
let cached: { raw: string | null; value: Choosing | null } = { raw: null, value: null }
function read(): Choosing | null {
  let raw: string | null = null
  try {
    raw = sessionStorage.getItem(KEY)
  } catch { /* storage blocked: no choosing */ }
  if (raw !== cached.raw) cached = { raw, value: raw ? JSON.parse(raw) as Choosing : null }
  return cached.value
}
export function setChoosing(value: Choosing | null): void {
  try {
    if (value) sessionStorage.setItem(KEY, JSON.stringify(value))
    else sessionStorage.removeItem(KEY)
  } catch { /* storage blocked */ }
  for (const f of listeners) f()
}
export const useChoosing = (): Choosing | null => useSyncExternalStore((f) => {
  listeners.add(f)
  return () => listeners.delete(f)
}, read)

/** Adds the part to a build, then opens the build. */
export async function add(account: Account, build: number, category: Category, id: string, name: string): Promise<void> {
  await account.act(`/builds/${build}/items`, 'POST', { category, partId: id, label: name })
  setChoosing(null)
  location.hash = buildLink(build)
}

/** Picks a build, or names a new one, and adds the part there. */
function AddForm({ account, category, id, name }: { account: Account; category: Category; id: string; name: string }) {
  const builds = account.builds ?? []
  const [build, setBuild] = useState(String(builds[0]?.id ?? 'new'))
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const field = useId()
  const there = builds.find((b) => String(b.id) === build)
  const taken = there?.items.find((i) => i.category === category && i.partId !== id)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const target = build === 'new' ? (await account.act('/builds', 'POST', { name: newName.trim() }) as { id: number }).id : Number(build)
      await add(account, target, category, id, name)
    } catch (x) {
      setError((x as Error).message)
      setBusy(false)
    }
  }
  return (
    <form className="track-form" onSubmit={(e) => void submit(e)}>
      <label htmlFor={`${field}-build`}>Build</label>
      <select id={`${field}-build`} value={build} onChange={(e) => setBuild(e.target.value)}>
        {builds.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        <option value="new">New build…</option>
      </select>
      {build === 'new' && <>
        <label htmlFor={`${field}-name`}>New build's name</label>
        <input id={`${field}-name`} type="text" required maxLength={60} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Such as Gaming PC" />
      </>}
      {taken && !['ram', 'storage'].includes(category) && (
        <p className="small muted">This takes the place of the {slotPhrase(slotName(category)).replace(/^an? /, '')} in it now: {taken.label}.</p>
      )}
      {error && <p className="track-error" role="alert">{error}</p>}
      <button className="primary" type="submit" disabled={busy}>Add to build</button>
    </form>
  )
}

/** Add to build, or, while choosing a part for a build, a button that adds this part to it at once. */
export function BuildButton({ category, id, name }: { category: Category; id: string; name: string }) {
  const account = useAccount()
  const choosing = useChoosing()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!account || account.builds === null) return null
  if (choosing?.category === category) {
    return (
      <>
        <button type="button" className="track-button build-button choose" aria-label={`Add to ${choosing.name}: ${name}`}
          onClick={() => add(account, choosing.build, category, id, name).catch((e: Error) => setError(e.message))}>
          Add to build
        </button>
        {error && <span className="track-error small" role="alert">{error}</span>}
      </>
    )
  }
  return (
    <>
      <button type="button" className="track-button build-button" aria-haspopup="dialog" aria-label={`Add to build: ${name}`} onClick={() => setOpen(true)}>
        + Build
      </button>
      {open && (
        <Window title={`Add ${name} to a build`} onClose={() => setOpen(false)}>
          {() => <AddForm account={account} category={category} id={id} name={name} />}
        </Window>
      )}
    </>
  )
}
