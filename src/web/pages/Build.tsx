// A build (T-140, T-141): one row per slot with the part's price, shop and stock, the total, and the price history.
// Someone else's shared build (T-165) shows the same, without the controls that change it.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { formatEuro, Notice, Price, ShopLink, ShopPicture } from '../components/bits.tsx'
import { toJpeg, usePicture } from '../picture.ts'
import { BuildChart } from '../components/BuildChart.tsx'
import { setChoosing } from '../components/BuildButton.tsx'
import { Title } from '../components/Title.tsx'
import { Window } from '../components/Track.tsx'
import { buildHistory, linesOf, partHistory, SLOTS, slotPhrase, totalOf, type Day, type Line } from '../builds.ts'
import { euroToCents, useAccount, type Account, type Build as BuildData, type SharedBuild } from '../data/account.ts'
import { Checks } from '../components/Checks.tsx'
import { checkBuild, compatSummary, estimatedWattage, type Parts } from '../compat.ts'
import { useAsync } from '../data/useAsync.ts'
import { useNow } from '../hooks.ts'
import { buildLink, buildsLink, categoryLink, hubLink, newBuildLink, partLink } from '../route.ts'
import { toRows, type Row } from '../rows.ts'

/** A build that is not saved yet (T-240): it is made when its first part is chosen, or with Save As. */
const NEW_BUILD: BuildData = { id: 0, name: 'New Build', target: null, shared: null, image: null, votes: 0, featured: null, items: [] }

export function Build({ data, reload, id }: PageProps & { id: number | null }) {
  const account = useAccount()
  const build = id === null ? NEW_BUILD : account?.builds?.find((b) => b.id === id) ?? null
  if (!account) return <div className="stack"><Title>Build</Title><Notice title="Builds need you to be logged in" /></div>
  if (account.builds === null) return <div className="stack"><Title>Build</Title><Notice title="Builds are not available yet"><p>The accounts server has not been updated for builds.</p></Notice></div>
  if (!build) return <Shared data={data} reload={reload} id={id!} account={account} />
  return <BuildView key={build.id} data={data} reload={reload} build={build} account={account} shared={null} />
}

/** Someone else's build, found among All Builds; to its owner's account only, an unshared build does not exist. */
function Shared({ data, reload, id, account }: Pick<PageProps, 'data' | 'reload'> & { id: number; account: Account }) {
  const { value, error } = useAsync(() => account.read<{ builds: SharedBuild[] }>('/shared-builds').then((r) => r.builds.find((b) => b.id === id) ?? 'none' as const),
    [id], reload, data.manifest.buildId)
  if (error) return <div className="stack"><Title>Build</Title><Notice title="The build could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice></div>
  if (!value) return <div className="stack"><Title>Build</Title><Notice title="Loading" /></div>
  if (value === 'none') return <div className="stack"><Title>Build not found</Title><Notice title="There is no such build, or its owner has stopped sharing it"><a href={buildsLink(false)}>Go to All Builds</a></Notice></div>
  return <BuildView data={data} reload={reload} build={value} account={account} shared={value} />
}

/** "Choose Your Parts" (T-240): the build's bar, the fit and wattage, a row per part, the total, then its price history (T-241). */
function BuildView({ data, reload, build, account, shared }: Pick<PageProps, 'data' | 'reload'> & { build: BuildData; account: Account; shared: SharedBuild | null }) {
  const now = useNow()
  const { manifest } = data
  const unsaved = build.id === 0
  const used = useMemo(() => [...new Set(build.items.map((i) => i.category as Category))].sort(), [build])
  const { value, error } = useAsync(async () => Object.fromEntries(await Promise.all(used.map(async (c) => [c, await data.category(c)] as const))),
    [data, used.join()], reload, manifest.buildId)
  const rowsBy = useMemo(() => Object.fromEntries(Object.entries(value ?? {}).map(([c, products]) => [c, toRows(products, manifest, now)])) as Partial<Record<Category, Row[]>>,
    [value, manifest, now])
  const lines = useMemo(() => (value ? linesOf(build, rowsBy, manifest, now) : []), [value, build, rowsBy, manifest, now])
  const { total, missing } = totalOf(lines)
  const names = useMemo(() => new Map(manifest.shops.map((s) => [s.id, s])), [manifest])
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const run = (p: Promise<unknown>) => p.then(() => setProblem(null), (e: Error) => setProblem(e.message))

  // The history comes from each part's own published prices (T-141).
  const histories = useAsync(async () => {
    if (!value) return null
    return Promise.all(lines.filter((l) => l.row).map(async (l) =>
      partHistory(l.item, l.row!.product.name, l.row!.product.offers, await data.history(l.item.category as Category, l.item.partId), manifest)))
  }, [value, lines.map((l) => `${l.item.partId}|${l.item.shop}|${l.item.quantity}|${!!l.row}`).join()], reload, manifest.buildId)
  const days = useMemo(() => (histories.value ? buildHistory(histories.value, now) : []), [histories.value, now])

  // Whether the parts fit together (T-177): warnings only, the build is never blocked.
  const bench = useAsync(() => data.bench(), [data], reload, manifest.buildId)
  const parts = useMemo(() => {
    const out: Parts = {}
    for (const l of lines) if (l.row) (out[l.item.category as Category] ??= []).push(l.row.product)
    return out
  }, [lines])
  const checks = useMemo(() => checkBuild(parts, bench.value ?? null), [parts, bench.value])
  const watts = useMemo(() => estimatedWattage(parts, bench.value ?? null), [parts, bench.value])
  const below = build.target !== null && build.items.length > 0 && missing === 0 && total <= build.target

  /** Choosing a part for a new build saves the build first, as "New Build". */
  const choose = async (category: Category) => {
    let id = build.id
    let name = build.name
    if (unsaved) {
      try {
        id = ((await account.act('/builds', 'POST', { name, target: null })) as { id: number }).id
      } catch (e) {
        return setProblem((e as Error).message)
      }
    }
    setChoosing({ build: id, name, category })
    location.hash = categoryLink(category, '')
  }
  return (
    <div className="stack build-page board">
      {!shared && <p className="build-kicker">Choose Your Parts</p>}
      {shared ? <SharedHead build={shared} account={account} onError={setProblem} /> : (
        <div className="build-bar">
          <Title>{build.name}</Title>
          <div className="row">
            <button type="button" className="primary" aria-haspopup="dialog" onClick={() => setSaving(true)}>Save As</button>
            <a className="button" href={newBuildLink}>Start New</a>
          </div>
        </div>
      )}
      {!shared && unsaved && <p className="muted">Choose your parts: the build is saved as "New Build" when you choose the first one, or under your own name with Save As.</p>}
      {value && (
        <p className="build-facts">
          <span>Compatibility: <strong className={checks.some((c) => c.status === 'fail') ? 'rise' : undefined}>{compatSummary(checks)}</strong>
            {checks.length > 0 && <> · <a href="#build-checks">details</a></>}</span>
          <span>Estimated Wattage: <strong className="num">{watts === null ? 'not known yet' : `${watts} W`}</strong></span>
        </p>
      )}
      {problem && <Notice title="That did not work" error><p>{problem}</p></Notice>}
      {error && <Notice title="The prices could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
      {!value && !error && <Notice title="Loading" />}
      {value && (
        <div className="table-scroll">
          <table className="build-table">
            <caption className="sr">Parts in {build.name}</caption>
            <thead><tr><th>Component</th><th>Selection</th><th className="right">Price</th><th>Where</th><th><span className="sr">Actions</span></th></tr></thead>
            <tbody>
              {SLOTS.map((slot) => {
                const here = lines.filter((l) => l.item.category === slot.category)
                const button = (another: boolean) => (
                  <button type="button" className={another ? 'plain' : 'primary'} onClick={() => void choose(slot.category)}>
                    {another ? `Add additional ${slot.name.toLowerCase()}` : `Choose ${slotPhrase(slot.name)}`}
                  </button>
                )
                if (!here.length) return <tr key={slot.category} className="empty"><th scope="row">{slot.name}</th><td colSpan={4}>{shared ? <span className="muted">None</span> : button(false)}</td></tr>
                return [
                  ...here.map((l, i) => <LineRow key={l.item.id} line={l} slot={i === 0 ? slot.name : ''} many={!!slot.many} account={shared ? null : account} shops={names} run={run} />),
                  ...(slot.many && !shared ? [<tr key={`${slot.category}-more`} className="more"><th scope="row"><span className="sr">{slot.name}</span></th><td colSpan={4}>{button(true)}</td></tr>] : []),
                ]
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>
                  <div className="build-total">
                    <strong>Total: <span className="price num">{formatEuro(total)}</span></strong>
                    {missing > 0 && <span className="small muted">{missing} {missing === 1 ? 'part has' : 'parts have'} no current price and {missing === 1 ? 'is' : 'are'} not counted.</span>}
                    {below && !shared && <span className="badge">Below target</span>}
                  </div>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {!shared && !unsaved && <BuildHead build={build} account={account} onError={setProblem} />}
      {value && build.items.length > 0 && (
        <section className="stack" aria-labelledby="build-checks">
          <h2 id="build-checks">Compatibility</h2>
          {checks.length ? <Checks checks={checks} shops={names} /> : <p className="muted">Add a CPU and a motherboard to check they fit.</p>}
        </section>
      )}
      {value && build.items.length > 0 && (
        <section className="stack" aria-labelledby="build-history">
          <h2 id="build-history">Part List Price History</h2>
          {histories.error && <Notice title="The price history could not be loaded" error><p>{histories.error}</p></Notice>}
          {!histories.value && !histories.error && <Notice title="Loading" />}
          {histories.value && <BuildChart days={days} names={histories.value.map((h) => h.name)} />}
          {histories.value && histories.value.length >= PART_CHARTS_ROW && <PartCharts days={days} names={histories.value.map((h) => h.name)} />}
        </section>
      )}
      {saving && <SaveAs build={build} account={account} onClose={() => setSaving(false)} />}
    </div>
  )
}

/** The small per-part charts show only when there are enough parts to fill their row (board note, T-241). */
const PART_CHARTS_ROW = 4

/** One small price chart per part, titled with its name (T-241): its price each day, as the total's chart counts it. */
function PartCharts({ days, names }: { days: Day[]; names: string[] }) {
  return (
    <ul className="part-charts">
      {names.map((name, i) => {
        const values = days.map((d) => d.parts[i] ?? null)
        const priced = values.filter((v): v is number => v !== null)
        const last = priced.at(-1)
        return (
          <li key={`${i}-${name}`} className="panel">
            <h3 className="small">{name}</h3>
            {last === undefined ? <p className="small muted">No price yet</p> : <>
              <MiniLine values={values} />
              <span className="small muted">Now <span className="num">{formatEuro(last)}</span></span>
            </>}
          </li>
        )
      })}
    </ul>
  )
}

/** A day-by-day line, scaled to its own low and high; a day without a price is a gap. */
function MiniLine({ values }: { values: (number | null)[] }) {
  const W = 240
  const H = 64
  const priced = values.filter((v): v is number => v !== null)
  const lo = Math.min(...priced)
  const hi = Math.max(...priced)
  const x = (i: number) => (values.length < 2 ? W : (i / (values.length - 1)) * W)
  const y = (v: number) => (hi === lo ? H / 2 : H - 4 - ((v - lo) / (hi - lo)) * (H - 8))
  let d = ''
  values.forEach((v, i) => {
    if (v === null) return
    d += `${i > 0 && values[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`
    if (values.length === 1) d += `H${W}`
  })
  return (
    <svg className="spark mini-line" width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** The "Save As" pop-up (T-242): a new build under the name given, private or in All Builds, with a picture. */
function SaveAs({ build, account, onClose }: { build: BuildData; account: Account; onClose: () => void }) {
  const [name, setName] = useState('')
  const [hidden, setHidden] = useState(true)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!file) return setPreview(undefined)
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const made = build.id === 0
        ? await account.act('/builds', 'POST', { name: name.trim(), target: null })
        : await account.act(`/builds/${build.id}/copy`, 'POST', { name: name.trim() })
      const id = (made as { id: number }).id
      if (!hidden) await account.act(`/builds/${id}`, 'PATCH', { shared: true })
      if (file) await account.act(`/builds/${id}/image`, 'PUT', await toJpeg(file))
      location.hash = buildLink(id)
    } catch (x) {
      setError((x as Error).message)
      setBusy(false)
    }
  }
  return (
    <Window title="Save new parts list as" onClose={onClose}>{(close) => (
      <form className="track-form save-as" onSubmit={(e) => void save(e)}>
        <label htmlFor="save-as-name">Name</label>
        <input id="save-as-name" type="text" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="My Custom Build" autoFocus />
        <label className="check share"><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> Private</label>
        <p className="small muted">{hidden ? 'Only you can see it.' : 'It shows in All Builds, with its parts, picture and your username.'}</p>
        <div className="save-as-picture">
          <div className="card-image build-photo">{preview ? <ShopPicture src={preview} /> : <span className="small muted">No picture yet</span>}</div>
          <input ref={input} id="save-as-picture" className="sr" type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <button type="button" onClick={() => input.current?.click()}>Upload</button>
        </div>
        {error && <p className="track-error" role="alert">{error}</p>}
        <div className="row">
          <button type="button" onClick={close}>Cancel</button>
          <button className="primary" type="submit" disabled={busy}>Save</button>
        </div>
      </form>
    )}</Window>
  )
}

/** The target, and Rename, Copy and Delete, with the build's picture and sharing. */
function BuildHead({ build, account, onError }: { build: BuildData; account: Account; onError: (e: string | null) => void }) {
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(build.name)
  const [editing, setEditing] = useState(false)
  const [target, setTarget] = useState(build.target === null ? '' : (build.target / 100).toFixed(2))
  const done = (p: Promise<unknown>, then: () => void) => p.then(() => { then(); onError(null) }, (e: Error) => onError(e.message))
  const rename = (e: FormEvent) => {
    e.preventDefault()
    done(account.act(`/builds/${build.id}`, 'PATCH', { name: name.trim() }), () => setRenaming(false))
  }
  const saveTarget = (e: FormEvent) => {
    e.preventDefault()
    const cents = euroToCents(target)
    if (cents === 'bad') return onError('Enter the target in euro, such as 1499.99, or leave it empty.')
    done(account.act(`/builds/${build.id}`, 'PATCH', { target: cents }), () => setEditing(false))
  }
  return (
    <section className="stack" aria-labelledby="build-settings">
      <h2 id="build-settings">This build</h2>
      {renaming ? (
        <form className="row" onSubmit={rename}>
          <label className="sr" htmlFor="build-name">Build name</label>
          <input id="build-name" type="text" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <button className="primary" type="submit">Save</button>
          <button type="button" onClick={() => { setRenaming(false); setName(build.name) }}>Cancel</button>
        </form>
      ) : (
        <div className="row">
          <a className="chip" href={hubLink('builds')}>My Builds</a>
          <button type="button" className="plain" onClick={() => setRenaming(true)}>Rename</button>
          <button type="button" className="plain" onClick={() => account.act(`/builds/${build.id}/copy`, 'POST', {}).then((r) => { location.hash = buildLink((r as { id: number }).id) }, (e: Error) => onError(e.message))}>Copy</button>
          <button type="button" className="plain" onClick={() => {
            if (confirm(`Delete the build "${build.name}"?`)) done(account.act(`/builds/${build.id}`, 'DELETE'), () => { location.hash = hubLink('builds') })
          }}>Delete</button>
        </div>
      )}
      {editing ? (
        <form className="row target-form" onSubmit={saveTarget}>
          <label htmlFor="build-target">Target total, in euro</label>
          <input id="build-target" type="text" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="€" autoFocus />
          <button className="primary" type="submit">Save</button>
          <button type="button" onClick={() => setEditing(false)}>Cancel</button>
        </form>
      ) : (
        <div className="row small">
          <span>Target total: {build.target === null ? <span className="muted">none</span> : <span className="num">{formatEuro(build.target)}</span>}</span>
          <button type="button" className="plain small" onClick={() => setEditing(true)}>{build.target === null ? 'Set target' : 'Edit target'}</button>
        </div>
      )}
      <BuildShare build={build} account={account} onError={onError} />
    </section>
  )
}

/** The build's picture, and whether it is in All Builds (T-165). */
function BuildShare({ build, account, onError }: { build: BuildData; account: Account; onError: (e: string | null) => void }) {
  const src = usePicture(account, build.id, build.image)
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  // Ticked at once; put back if the server refuses.
  const [shared, setShared] = useState(build.shared !== null)
  useEffect(() => setShared(build.shared !== null), [build.shared])
  const done = (p: Promise<unknown>, undo?: () => void) => {
    setBusy(true)
    p.then(() => onError(null), (e: Error) => { undo?.(); onError(e.message) }).finally(() => setBusy(false))
  }
  const send = (f: File | undefined) => {
    if (f) done(toJpeg(f).then((jpeg) => account.act(`/builds/${build.id}/image`, 'PUT', jpeg)))
    if (file.current) file.current.value = ''
  }
  return (
    <div className="build-share">
      <div className="card-image build-photo">
        {build.image ? <ShopPicture src={src} /> : <span className="small muted">No picture yet</span>}
      </div>
      <div className="stack">
        <label className="check share">
          <input type="checkbox" checked={shared} disabled={busy} onChange={(e) => {
            const on = e.target.checked
            setShared(on)
            done(account.act(`/builds/${build.id}`, 'PATCH', { shared: on }), () => setShared(!on))
          }} />
          Show in All Builds
        </label>
        <p className="small muted">Everyone with an account can then see this build, its parts, its picture and your username, and vote for it. The target stays yours.</p>
        {account.owner && shared && <Feature build={build} account={account} onError={onError} />}
        <div className="row">
          <input ref={file} id="build-picture" className="sr" type="file" accept="image/*" onChange={(e) => send(e.target.files?.[0])} />
          <button type="button" disabled={busy} onClick={() => file.current?.click()}>{build.image ? 'Change picture' : 'Add a picture'}</button>
          {build.image && <button type="button" className="plain" disabled={busy} onClick={() => done(account.act(`/builds/${build.id}/image`, 'DELETE'))}>Remove picture</button>}
          {busy && <span className="small muted" role="status">Saving…</span>}
        </div>
      </div>
    </div>
  )
}

/** Someone else's build: whose it is, its picture and votes. */
function SharedHead({ build, account, onError }: { build: SharedBuild; account: Account; onError: (e: string | null) => void }) {
  const src = usePicture(account, build.id, build.image)
  const [vote, setVote] = useState({ votes: build.votes, voted: build.voted })
  const toggle = () => {
    const on = !vote.voted
    setVote({ votes: vote.votes + (on ? 1 : -1), voted: on })
    void account.act(`/builds/${build.id}/vote`, on ? 'POST' : 'DELETE').then(() => onError(null), (e: Error) => { setVote(vote); onError(e.message) })
  }
  return (
    <div className="stack">
      <a className="chip" href={buildsLink(false)}>All Builds</a>
      <div className="row list-head">
        <Title>{build.name}</Title>
        {build.mine
          ? <span className="vote num muted">{vote.votes} {vote.votes === 1 ? 'vote' : 'votes'}</span>
          : <button type="button" className="vote num" aria-pressed={vote.voted} onClick={toggle}>{vote.voted ? 'Voted' : 'Vote'} · {vote.votes}</button>}
      </div>
      <p className="small muted">By {build.owner}{build.shared && `, shared ${new Date(build.shared).toLocaleDateString('en-IE', { dateStyle: 'medium' })}`}</p>
      <div className="row">
        {/* T-185: the parts go into a new build of the reader's own, to change as they like. */}
        <button type="button" onClick={() => account.act(`/builds/${build.id}/copy`, 'POST', {}).then((r) => { location.hash = buildLink((r as { id: number }).id) }, (e: Error) => onError(e.message))}>Copy to my builds</button>
        {account.owner && <Feature build={build} account={account} onError={onError} />}
      </div>
      {build.image && <div className="card-image build-photo large"><ShopPicture src={src} /></div>}
    </div>
  )
}

/** The owner account's tick for putting a shared build under Featured in All Builds (T-186). */
function Feature({ build, account, onError }: { build: BuildData; account: Account; onError: (e: string | null) => void }) {
  const [on, setOn] = useState(build.featured !== null)
  useEffect(() => setOn(build.featured !== null), [build.featured])
  return (
    <label className="check share">
      <input type="checkbox" checked={on} onChange={(e) => {
        const next = e.target.checked
        setOn(next)
        account.act(`/builds/${build.id}/feature`, next ? 'PUT' : 'DELETE').then(() => onError(null), (x: Error) => { setOn(!next); onError(x.message) })
      }} />
      Featured
    </label>
  )
}

const GEAR = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></></svg>

/** One part: picture, name, price (times the quantity), shop and stock, Buy, the shop it is pinned to, and Remove. */
function LineRow({ line, slot, many, account, shops, run }: {
  /** account: null on someone else's build, which cannot be changed. */
  line: Line; slot: string; many: boolean; account: Account | null; shops: Map<string, { name: string; host: string }>; run: (p: Promise<unknown>) => void
}) {
  const { item, row, offer } = line
  const [pinning, setPinning] = useState(false)
  const category = item.category as Category
  const shop = offer ? shops.get(offer.shop) : undefined
  const choices = row ? [...new Set(row.product.offers.map((o) => o.shop))] : []
  return (
    <tr>
      <th scope="row">{slot}</th>
      <td>
        <div className="drop-part">
          <div className="card-image drop-image"><ShopPicture src={offer?.image ?? row?.product.offers.find((o) => o.image)?.image} lazy /></div>
          <div>
            {row ? <a className="name" href={partLink(category, row.id)}>{row.product.name}</a>
              : <><span className="name">{item.label}</span><div className="small muted">No longer listed: it may have been joined to another part.</div></>}
            {many && !account && item.quantity > 1 && <div className="small muted">Quantity {item.quantity}</div>}
            {many && account && (
              <div className="row small quantity">
                <span>Quantity</span>
                <button type="button" aria-label={`One fewer: ${item.label}`} disabled={item.quantity <= 1} onClick={() => run(account.act(`/build-items/${item.id}`, 'PATCH', { quantity: item.quantity - 1 }))}>−</button>
                <span className="num" aria-live="polite">{item.quantity}</span>
                <button type="button" aria-label={`One more: ${item.label}`} disabled={item.quantity >= 16} onClick={() => run(account.act(`/build-items/${item.id}`, 'PATCH', { quantity: item.quantity + 1 }))}>+</button>
              </div>
            )}
          </div>
        </div>
      </td>
      <td className="right">
        <Price cents={line.price} />
        {item.quantity > 1 && line.each !== null && <div className="small muted num">{item.quantity} × {formatEuro(line.each)}</div>}
      </td>
      <td>
        {offer && shop ? (
          <>
            <div>{shop.name}{item.shop && <span className="small muted"> (chosen)</span>}</div>
            <div className="small muted">{offer.inStock ? 'In stock' : 'Out of stock'}</div>
          </>
        ) : <span className="small muted">{item.shop ? `Not in stock at ${shops.get(item.shop)?.name ?? item.shop}` : 'Not in stock anywhere'}</span>}
        {pinning && row && account && (
          <label className="small pin">Shop<span className="sr"> for {item.label}</span>{' '}
            <select value={item.shop ?? ''} autoFocus onChange={(e) => { setPinning(false); run(account.act(`/build-items/${item.id}`, 'PATCH', { shop: e.target.value || null })) }}>
              <option value="">Cheapest</option>
              {choices.map((s) => <option key={s} value={s}>{shops.get(s)?.name ?? s}</option>)}
            </select>
          </label>
        )}
      </td>
      <td>
        <div className="row build-actions">
          {offer && shop && <ShopLink className="button primary" url={offer.url} host={shop.host}>Buy</ShopLink>}
          {row && account && <button type="button" className="icon" aria-label={`Choose the shop: ${item.label}`} aria-expanded={pinning} onClick={() => setPinning(!pinning)}>{GEAR}</button>}
          {account && <button type="button" className="icon" aria-label={`Remove ${item.label}`} onClick={() => run(account.act(`/build-items/${item.id}`, 'DELETE'))}>×</button>}
        </div>
      </td>
    </tr>
  )
}
