import { useEffect, useState, type FormEvent } from 'react'
import type { AlertPrefs, Notifications as Settings } from '../../worker/api.ts'
import type { Account } from '../data/account.ts'

type Message = { text: string; error: boolean }
const Say = ({ message }: { message: Message | null }) =>
  message && <p className={message.error ? 'track-error small' : 'small'} role={message.error ? 'alert' : 'status'}>{message.text}</p>

/** Settings, Notifications (T-198): the person's own alerts, and which shared Discord channels they see. */
export function Notifications({ account }: { account: Account }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    account.read<Settings>('/me/notifications').then((s) => { if (live) setSettings(s) }, (e: Error) => { if (live) setProblem(e.message) })
    return () => { live = false }
  }, [account])
  if (problem) return <p className="track-error small" role="alert">{problem}</p>
  if (!settings) return <p className="small muted" role="status">Loading</p>
  return (
    <>
      <MyAlerts account={account} settings={settings} onSaved={setSettings} />
      <Channels account={account} settings={settings} onSaved={setSettings} />
    </>
  )
}

type Part = { settings: Settings; account: Account; onSaved: (s: Settings) => void }

function MyAlerts({ account, settings, onSaved }: Part) {
  const [form, setForm] = useState({ parts: { on: settings.parts.on, pct: String(settings.parts.pct) }, builds: { on: settings.builds.on, pct: String(settings.builds.pct) } })
  const [message, setMessage] = useState<Message | null>(null)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const body: AlertPrefs = { parts: { on: form.parts.on, pct: Number(form.parts.pct) }, builds: { on: form.builds.on, pct: Number(form.builds.pct) } }
    account.act('/me/notifications', 'PATCH', body).then(
      (s) => { onSaved(s as Settings); setMessage({ text: 'Saved. The next price check uses these.', error: false }) },
      (x: Error) => setMessage({ text: x.message, error: true }),
    )
  }
  const set = (kind: 'parts' | 'builds', change: Partial<{ on: boolean; pct: string }>) => setForm((f) => ({ ...f, [kind]: { ...f[kind], ...change } }))
  return (
    <form className="setting webhook-setting" aria-labelledby="my-alerts" onSubmit={submit}>
      <span className="setting-title" id="my-alerts">My alerts</span>
      <p className="small muted">Posted to your own alerts channel. Prices under your targets are always posted while these are on.</p>
      <label className="check"><input type="checkbox" checked={form.parts.on} onChange={(e) => set('parts', { on: e.target.checked })} />Tracked parts and watches</label>
      <label className="small pct-setting">
        A deal when a tracked part is
        <input type="number" inputMode="numeric" min={1} max={90} step={1} required disabled={!form.parts.on} value={form.parts.pct} onChange={(e) => set('parts', { pct: e.target.value })} />
        % or more under the next cheapest shop
      </label>
      <label className="check"><input type="checkbox" checked={form.builds.on} onChange={(e) => set('builds', { on: e.target.checked })} />Builds</label>
      <label className="small pct-setting">
        When a build's total falls more than
        <input type="number" inputMode="numeric" min={1} max={90} step={1} required disabled={!form.builds.on} value={form.builds.pct} onChange={(e) => set('builds', { pct: e.target.value })} />
        %
      </label>
      <div className="row"><button className="primary" type="submit">Save</button></div>
      <Say message={message} />
    </form>
  )
}

function Channels({ account, settings, onSaved }: Part) {
  const [message, setMessage] = useState<Message | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const toggle = (name: string, shown: boolean) => {
    setBusy(name)
    setMessage(null)
    account.act('/me/notifications', 'PATCH', { channel: { name, shown } }).then(
      (s) => onSaved(s as Settings),
      (x: Error) => setMessage({ text: x.message, error: true }),
    ).finally(() => setBusy(null))
  }
  return (
    <div className="setting webhook-setting">
      <span className="setting-title">Discord channels</span>
      {settings.channels ? (
        <>
          <p className="small muted">Untick a channel to hide it from you on the Discord server. Everyone else still sees it.</p>
          <div className="channel-list" role="group" aria-label="Discord channels">
            {settings.channels.map((c) => (
              <label key={c.name} className="check">
                <input type="checkbox" checked={c.shown} disabled={busy !== null} onChange={(e) => toggle(c.name, e.target.checked)} />
                #{c.name}<span className="num">{c.label}</span>
              </label>
            ))}
          </div>
        </>
      ) : <p className="small muted">{settings.why}</p>}
      <Say message={message} />
    </div>
  )
}
