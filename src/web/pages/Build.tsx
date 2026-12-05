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
import { buildHistory, linesOf, partHistory, SLOTS, slotPhrase, totalOf, type Line } from '../builds.ts'
import { euroToCents, useAccount, type Account, type Build as BuildData, type SharedBuild } from '../data/account.ts'
import { Checks } from '../components/Checks.tsx'
import { checkBuild, type Parts } from '../compat.ts'
import { useAsync } from '../data/useAsync.ts'
import { useNow } from '../hooks.ts'
import { buildLink, buildsLink, categoryLink, partLink } from '../route.ts'
import { toRows, type Row } from '../rows.ts'

export function Build({ data, reload, id }: PageProps & { id: number }) {
  const account = useAccount()
  const build = account?.builds?.find((b) => b.id === id) ?? null
  if (!account) return <div className="stack"><Title>Build</Title><Notice title="Builds need you to be logged in" /></div>
  if (account.builds === null) return <div className="stack"><Title>Build</Title><Notice title="Builds are not available yet"><p>The accounts server has not been updated for builds.</p></Notice></div>
  if (!build) return <Shared data={data} reload={reload} id={id} account={account} />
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

function BuildView({ data, reload, build, account, shared }: Pick<PageProps, 'data' | 'reload'> & { build: BuildData; account: Account; shared: SharedBuild | null }) {
  const now = useNow()
  const { manifest } = data
  const used = useMemo(() => [...new Set(build.items.map((i) => i.category as Category))].sort(), [build])
  const { value, error } = useAsync(async () => Object.fromEntries(await Promise.all(used.map(async (c) => [c, await data.category(c)] as const))),
    [data, used.join()], reload, manifest.buildId)
  const rowsBy = useMemo(() => Object.fromEntries(Object.entries(value ?? {}).map(([c, products]) => [c, toRows(products, manifest, now)])) as Partial<Record<Category, Row[]>>,
    [value, manifest, now])
  const lines = useMemo(() => (value ? linesOf(build, rowsBy, manifest, now) : []), [value, build, rowsBy, manifest, now])
  const { total, missing } = totalOf(lines)
  const names = useMemo(() => new Map(manifest.shops.map((s) => [s.id, s])), [manifest])
  const [problem, setProblem] = useState<string | null>(null)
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
  const checks = useMemo(() => {
    const parts: Parts = {}
    for (const l of lines) if (l.row) (parts[l.item.category as Category] ??= []).push(l.row.product)
    return checkBuild(parts, bench.value ?? null)
  }, [lines, bench.value])
  const below = build.target !== null && build.items.length > 0 && missing === 0 && total <= build.target
  return (
    <div className="stack build-page">
      {shared ? <SharedHead build={shared} account={account} onError={setProblem} /> : <BuildHead build={build} account={account} onError={setProblem} />}
      {problem && <Notice title="That did not work" error><p>{problem}</p></Notice>}
      {error && <Notice title="The prices could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
      {!value && !error && <Notice title="Loading" />}
      {value && (
        <div className="table-scroll">
          <table className="build-table">
            <caption className="sr">Parts in {build.name}</caption>
            <thead><tr><th>Part</th><th>Selection</th><th className="right">Price</th><th>Where</th><th><span className="sr">Actions</span></th></tr></thead>
            <tbody>
              {SLOTS.map((slot) => {
                const here = lines.filter((l) => l.item.category === slot.category)
                const choose = (another: boolean) => (
                  <button type="button" className={another ? 'plain' : 'primary'} onClick={() => {
                    setChoosing({ build: build.id, name: build.name, category: slot.category })
                    location.hash = categoryLink(slot.category, '')
                  }}>{another ? `Add another ${slotPhrase(slot.name).replace(/^an? /, '')}` : `Choose ${slotPhrase(slot.name)}`}</button>
                )
                if (!here.length) return <tr key={slot.category} className="empty"><th scope="row">{slot.name}</th><td colSpan={4}>{shared ? <span className="muted">None</span> : choose(false)}</td></tr>
                return [
                  ...here.map((l, i) => <LineRow key={l.item.id} line={l} slot={i === 0 ? slot.name : ''} many={!!slot.many} account={shared ? null : account} shops={names} run={run} />),
                  ...(slot.many && !shared ? [<tr key={`${slot.category}-more`} className="more"><th scope="row"><span className="sr">{slot.name}</span></th><td colSpan={4}>{choose(true)}</td></tr>] : []),
                ]
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td colSpan={4}>
                  <div className="build-total">
                    <strong className="price num">{formatEuro(total)}</strong>
                    {missing > 0 && <span className="small muted">{missing} {missing === 1 ? 'part has' : 'parts have'} no current price and {missing === 1 ? 'is' : 'are'} not counted.</span>}
                    {below && !shared && <span className="badge">Below target</span>}
                  </div>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {value && build.items.length > 0 && (
        <section className="stack" aria-labelledby="build-checks">
          <h2 id="build-checks">Compatibility</h2>
          {checks.length ? <Checks checks={checks} shops={names} /> : <p className="muted">Add a CPU and a motherboard to check they fit.</p>}
        </section>
      )}
      {value && build.items.length > 0 && (
        <section className="stack" aria-labelledby="build-history">
          <h2 id="build-history">Price history</h2>
          {histories.error && <Notice title="The price history could not be loaded" error><p>{histories.error}</p></Notice>}
          {!histories.value && !histories.error && <Notice title="Loading" />}
          {histories.value && <BuildChart days={days} names={histories.value.map((h) => h.name)} />}
        </section>
      )}
    </div>
  )
}

/** The name, target, and Rename, Copy and Delete. */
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
    <div className="stack">
      <a className="chip" href={buildsLink(true)}>My Builds</a>
      {renaming ? (
        <form className="row" onSubmit={rename}>
          <label className="sr" htmlFor="build-name">Build name</label>
          <input id="build-name" type="text" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <button className="primary" type="submit">Save</button>
          <button type="button" onClick={() => { setRenaming(false); setName(build.name) }}>Cancel</button>
        </form>
      ) : (
        <div className="row list-head">
          <Title>{build.name}</Title>
          <button type="button" className="plain" onClick={() => setRenaming(true)}>Rename</button>
          <button type="button" className="plain" onClick={() => account.act(`/builds/${build.id}/copy`, 'POST', {}).then((r) => { location.hash = buildLink((r as { id: number }).id) }, (e: Error) => onError(e.message))}>Copy</button>
          <button type="button" className="plain" onClick={() => {
            if (confirm(`Delete the build "${build.name}"?`)) done(account.act(`/builds/${build.id}`, 'DELETE'), () => { location.hash = buildsLink(true) })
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
    </div>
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
