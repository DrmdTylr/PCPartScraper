import { useState } from 'react'
import { Notice } from './bits.tsx'

export function Unlock({ problem, onUnlock }: { problem: string | undefined; onUnlock: (code: string) => Promise<void> }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <main className="unlock">
      <h1>Part prices</h1>
      <p>Enter your unlock code. This browser remembers it.</p>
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

/** Login by email link (T-122). The answer is the same for any address, so it does not tell who is invited. */
export function Login({ problem, note, onSend }: { problem: string | undefined; note: string | undefined; onSend: (email: string) => Promise<boolean> }) {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState<{ email: string; mail: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  return (
    <main className="unlock">
      <h1>Part prices</h1>
      {sent ? (
        sent.mail ? <Notice title="Check your email">
          <p>If {sent.email} is invited, a login link is on its way. It works once, within 15 minutes. This browser stays logged in.</p>
          <button type="button" onClick={() => setSent(null)}>Use another email</button>
        </Notice> : <Notice title="Login links are not sent by email yet">
          <p>Ask the owner for a login link. It works once, within 15 minutes, and this browser then stays logged in.</p>
          <button type="button" onClick={() => setSent(null)}>Use another email</button>
        </Notice>
      ) : (
        <>
          <p>Log in with the email address you were invited with. We send you a link; there is no password.</p>
          {note && !problem && !error && <Notice title={note} />}
          {(problem || error) && <Notice title="Not logged in" error><p>{error ?? problem}</p></Notice>}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              setBusy(true)
              setError(null)
              onSend(email.trim()).then((mail) => setSent({ email: email.trim(), mail }), (x: Error) => setError(x.message)).finally(() => setBusy(false))
            }}
          >
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
            <button className="primary" type="submit" disabled={busy}>Send login link</button>
          </form>
        </>
      )}
    </main>
  )
}
