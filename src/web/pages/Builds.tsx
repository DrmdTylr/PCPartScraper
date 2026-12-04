// My builds (T-140): every build, and a form to start one.
import { useState, type FormEvent } from 'react'
import type { PageProps } from '../App.tsx'
import { Notice } from '../components/bits.tsx'
import { BuildsTable } from '../components/BuildsTable.tsx'
import { Title } from '../components/Title.tsx'
import { euroToCents, useAccount } from '../data/account.ts'
import { buildLink } from '../route.ts'

export function Builds({ data, reload }: PageProps) {
  const account = useAccount()
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [error, setError] = useState<string | null>(null)
  if (!account) return <div className="stack"><Title>My builds</Title><Notice title="Builds need you to be logged in" /></div>
  if (account.builds === null) return <div className="stack"><Title>My builds</Title><Notice title="Builds are not available yet"><p>The accounts server has not been updated for builds.</p></Notice></div>
  const create = (e: FormEvent) => {
    e.preventDefault()
    const cents = euroToCents(target)
    if (cents === 'bad') return setError('Enter the target in euro, such as 1499.99, or leave it empty.')
    account.act('/builds', 'POST', { name: name.trim(), target: cents })
      .then((r) => { location.hash = buildLink((r as { id: number }).id) }, (x: Error) => setError(x.message))
  }
  return (
    <div className="stack">
      <Title>My builds</Title>
      <p className="muted">A build is a parts list for one PC: its total, how it changed and, with a Discord channel set, an alert when it gets cheaper.</p>
      {account.builds.length > 0 ? <BuildsTable builds={account.builds} data={data} reload={reload} /> : <Notice title="You have no builds yet" />}
      <form className="row new-build" onSubmit={create}>
        <label htmlFor="new-build">New build</label>
        <input id="new-build" type="text" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Such as Gaming PC" />
        <label htmlFor="new-build-target">Target total <span className="muted">(optional)</span></label>
        <input id="new-build-target" type="text" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="€" />
        <button className="primary" type="submit">Start build</button>
      </form>
      {error && <p className="track-error" role="alert">{error}</p>}
    </div>
  )
}
