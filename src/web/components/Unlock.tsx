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

/** Log in, or sign up with a new username (T-148). Anyone may sign up. */
export function Login({ problem, note, onLogin, onSignup }: {
  problem: string | undefined; note: string | undefined
  onLogin: (username: string, password: string) => Promise<void>; onSignup: (username: string, password: string) => Promise<void>
}) {
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const signup = mode === 'signup'
  const switchTo = (m: 'login' | 'signup') => { setMode(m); setError(null); setAgain('') }
  return (
    <main className="unlock">
      <h1>Part prices</h1>
      <div className="segmented" role="group" aria-label="Log in or sign up">
        <button type="button" aria-pressed={!signup} onClick={() => switchTo('login')}>Log in</button>
        <button type="button" aria-pressed={signup} onClick={() => switchTo('signup')}>Sign up</button>
      </div>
      {note && !problem && !error && <Notice title={note} />}
      {(problem || error) && <Notice title={signup ? 'Not signed up' : 'Not logged in'} error><p>{error ?? problem}</p></Notice>}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (signup && password !== again) return setError('The two passwords are not the same.')
          setBusy(true)
          setError(null)
          ;(signup ? onSignup : onLogin)(username.trim(), password).catch((x: Error) => setError(x.message)).finally(() => setBusy(false))
        }}
      >
        <label htmlFor="username">Username</label>
        <input id="username" type="text" autoComplete="username" required minLength={signup ? 3 : 1} maxLength={30} value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
        {signup && <p className="small muted">3 to 30 letters, numbers, dots, dashes or underscores.</p>}
        <label htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} required minLength={signup ? 8 : 1} maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} />
        {signup && <>
          <p className="small muted">At least 8 characters.</p>
          <label htmlFor="again">Password again</label>
          <input id="again" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
        </>}
        <button className="primary" type="submit" disabled={busy}>{signup ? 'Sign up' : 'Log in'}</button>
      </form>
      <p className="small muted">This browser stays logged in until you log out.</p>
    </main>
  )
}
