import { useState } from 'react'
import { Notice } from './bits.tsx'

export function Unlock({ problem, onUnlock }: { problem: string | undefined; onUnlock: (code: string) => Promise<void> }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <main className="unlock">
      <h1>Part prices</h1>
      <p>Enter your unlock code. This browser remembers it until you lock the site.</p>
      {problem && <Notice title="Not unlocked" error><p>{problem}</p></Notice>}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          setBusy(true)
          void onUnlock(code).finally(() => setBusy(false))
        }}
      >
        <label htmlFor="code">Unlock code</label>
        <input id="code" type="password" autoComplete="current-password" required value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
        <button className="primary" type="submit" disabled={busy}>Unlock</button>
      </form>
    </main>
  )
}
