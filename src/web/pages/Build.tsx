// A build (T-140, T-141): one row per slot with the part's price, shop and stock, the total, and the price history.
// Someone else's shared build (T-165) shows the same, without the controls that change it.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import type { Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { formatEuro, Notice, Price, ShopLink, ShopPicture } from '../components/bits.tsx'
import { toJpeg, usePicture } from '../picture.ts'
import { BuildChart, colour } from '../components/BuildChart.tsx'
import { FullPage } from '../components/FullPage.tsx'
import { setChoosing, useChoosing } from '../components/BuildButton.tsx'
import { CategoryPage, type Picker } from './Category.tsx'
import { Title } from '../components/Title.tsx'
import { Window } from '../components/Track.tsx'
import { buildHistory, linesOf, partHistory, SLOTS, slotPhrase, totalOf, type Line } from '../builds.ts'
import { useAccount, type Account, type Build as BuildData, type SharedBuild } from '../data/account.ts'
import { Checks } from '../components/Checks.tsx'
import { BuildFacts } from '../components/BuildFacts.tsx'
import { checkBuild, compatSummary, estimatedWattage, type Check, type CheckId, type Parts } from '../compat.ts'
import { useAsync } from '../data/useAsync.ts'
import { draftAccount, NEW_NAME, saveDraft, setDraft, useDraft, type Draft } from '../draft.ts'
import { useMedia, useNow } from '../hooks.ts'
import { buildLink, buildsLink, newBuildLink, partLink } from '../route.ts'
import { toRows, type Row } from '../rows.ts'

/** A build that is not saved yet (T-240): it is made only with Save As (T-407). */
const NEW_BUILD: BuildData = { id: 0, name: NEW_NAME, target: null, shared: null, image: null, votes: 0, featured: null, description: null, items: [] }

export function Build({ data, reload, id }: PageProps & { id: number | null; ai: boolean }) {
  const account = useAccount()
  // The new build's parts, the AI Builder's (T-318) or those chosen one by one, stay in the tab until Save As (T-407).
  const stored = useDraft()
  const draft = id === null ? stored ?? { name: NEW_NAME, items: [] } : null
  const build = id === null ? (draft ? { ...NEW_BUILD, name: draft.name, items: draft.items } : NEW_BUILD) : account?.builds?.find((b) => b.id === id) ?? null
  if (!account) return <div className="stack"><Title>Build</Title><Notice title="Builds need you to be logged in" /></div>
  if (account.builds === null) return <div className="stack"><Title>Build</Title><Notice title="Builds are not available yet"><p>The accounts server has not been updated for builds.</p></Notice></div>
  if (!build) return <Shared data={data} reload={reload} id={id!} account={account} />
  return <BuildView key={build.id} data={data} reload={reload} build={build} draft={draft} account={account} shared={null} />
}

/** Someone else's build, found among All Builds; to its owner's account only, an unshared build does not exist. */
function Shared({ data, reload, id, account }: Pick<PageProps, 'data' | 'reload'> & { id: number; account: Account }) {
  const { value, error } = useAsync(() => account.read<{ builds: SharedBuild[] }>('/shared-builds').then((r) => r.builds.find((b) => b.id === id) ?? 'none' as const),
    [id], reload, data.manifest.buildId)
  if (error) return <div className="stack"><Title>Build</Title><Notice title="The build could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice></div>
  if (!value) return <div className="stack"><Title>Build</Title><Notice title="Loading" /></div>
  if (value === 'none') return <div className="stack"><Title>Build not found</Title><Notice title="There is no such build, or its owner has stopped sharing it"><div className="row"><a href={newBuildLink}>Create a build</a><a href={buildsLink(false)}>Go to All Builds</a></div></Notice></div>
  return <BuildView data={data} reload={reload} build={value} account={account} shared={value} />
}

/** Two full pages (T-303): "Choose Your Parts" (T-240), the build's bar, the fit and wattage, a row per part and the total; then This Build. */
function BuildView({ data, reload, build, draft = null, account, shared }: Pick<PageProps, 'data' | 'reload'> & { build: BuildData; draft?: Draft | null; account: Account; shared: SharedBuild | null }) {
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
  // A picture chosen with + on a phone before the build is saved goes into Save As (T-431).
  const [picture, setPicture] = useState<File | null>(null)
  // The part whose key is hovered, lit in the graph (T-314).
  const [lit, setLit] = useState<number | null>(null)
  const [aboutProblem, setAboutProblem] = useState<string | null>(null)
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

  // The AI Builder's parts on a new build: their changes stay in the tab until the build is saved (T-318).
  const editor = draft ? draftAccount(account, draft) : account

  /** Choosing a part; on a new build (id 0) it joins the build in the tab, which is saved only with Save As (T-407). */
  const choose = (category: Category) => {
    setChoosing({ build: build.id, name: build.name, category })
    setPicking(category)
  }
  // The category opens in a pop-up over the build (T-309); adding a part ends the choosing, which closes it.
  const choosing = useChoosing()
  const [picking, setPicking] = useState<Category | null>(choosing && choosing.build === build.id && build.id !== 0 ? choosing.category : null)
  useEffect(() => { if (!choosing) setPicking(null) }, [choosing])
  const picker = useMemo((): Picker | null => (picking ? { parts, bench: bench.value ?? null, many: !!SLOTS.find((s) => s.category === picking)?.many } : null),
    [picking, parts, bench.value])
  const priced = histories.value?.map((h) => h.name) ?? []
  return (
    <FullPage className="build-page board">
      <section className="build-parts" aria-labelledby="title">
        {!shared && <p className="build-kicker">Choose Your Parts</p>}
        <div className="build-head">
        {shared ? <SharedHead build={shared} account={account} onError={setProblem} /> : (
          <div className="build-bar">
            <Title>{build.name}</Title>
            <div className="row">
              <button type="button" className="primary" aria-haspopup="dialog" onClick={() => setSaving(true)}>Save As</button>
              <a className="button" href={newBuildLink} onClick={() => setDraft(null)}>Start New</a>
            </div>
          </div>
        )}
        {value && (
          <BuildFacts fail={checks.some((c) => c.status === 'fail')} summary={compatSummary(checks)} watts={watts === null ? 'not known yet' : `${watts} W`}
            details={checks.length > 0 ? '#build-checks' : undefined} />
        )}
        </div>
        {!shared && unsaved && <p className="muted">Not saved yet. Use Save As to keep this build under a name of your own.</p>}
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
                    <button type="button" className={another ? 'plain' : 'primary'} onClick={() => choose(slot.category)}>
                      {another ? `Add additional ${slot.name.toLowerCase()}` : `Choose ${slotPhrase(slot.name)}`}
                    </button>
                  )
                  if (!here.length) return <tr key={slot.category} className="empty"><th scope="row">{slot.name}</th><td colSpan={4}>{shared ? <span className="muted">None</span> : button(false)}</td></tr>
                  return [
                    ...here.map((l, i) => <LineRow key={l.item.id} line={l} slot={i === 0 ? slot.name : ''} many={!!slot.many} account={shared ? null : editor} shops={names} run={run} />),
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
        {saving && <SaveAs build={build} draft={draft} account={account} picture={picture} onClose={() => { setSaving(false); setPicture(null) }} />}
        {picking && picker && <PartPicker data={data} reload={reload} category={picking} picker={picker} onClose={() => { setChoosing(null); setPicking(null) }} />}
      </section>
      {/* This Build (T-303), the board's second page: the build's picture, name and sharing at the left, each part's
          fit at the right, then its price history under a key of the parts in their chart colours. */}
      <section className="this-build" aria-labelledby="this-build">
        <h2 id="this-build">This Build</h2>
        {aboutProblem && <Notice title="That did not work" error><p>{aboutProblem}</p></Notice>}
        <div className="this-build-top">
          {shared ? <SharedAbout build={shared} account={account} /> : <AboutBuild build={build} account={account} onError={setAboutProblem} onPicture={(f) => { setPicture(f); setSaving(true) }} />}
          <Fit lines={lines} checks={checks} shops={names} loading={!value && !error} />
        </div>
        <div className="build-history">
          <h3 id="build-history">Part List Price History</h3>
          {!build.items.length && <p className="small muted">Choose parts to see what the build has cost day by day.</p>}
          {build.items.length > 0 && histories.error && <Notice title="The price history could not be loaded" error><p>{histories.error}</p></Notice>}
          {build.items.length > 0 && !histories.value && !histories.error && <Notice title="Loading" />}
          {priced.length > 0 && (
            <ul className="build-key" onPointerLeave={() => setLit(null)}>
              {priced.map((n, i) => <li key={`${i}-${n}`} className={lit === i ? 'lit' : undefined} onPointerEnter={() => setLit(i)}><span className="build-key-bar" style={{ background: colour(i) }} aria-hidden="true" /><span className="small">{n}</span></li>)}
            </ul>
          )}
          {histories.value && build.items.length > 0 && <BuildChart days={days} names={priced} legend={false} fill lit={lit} />}
        </div>
      </section>
    </FullPage>
  )
}

/** Choosing a part (T-309): the category's page in a pop-up over the build, as a part's page is; Back, Escape or a click beside it closes it. */
function PartPicker({ data, reload, category, picker, onClose }: Pick<PageProps, 'data' | 'reload'> & { category: Category; picker: Picker; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    document.getElementById('picker-title')?.focus({ preventScroll: true })
    return () => dialog.close()
  }, [])
  // In the body, so the build page's fitting to the window does not shrink it.
  return createPortal(
    <dialog ref={ref} className="part-dialog" aria-labelledby="picker-title"
      onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="part-dialog-head"><button type="button" onClick={onClose}>← Back to the build</button></div>
      <div className="part-dialog-body"><CategoryPage data={data} reload={reload} category={category} query="" picker={picker} /></div>
    </dialog>,
    document.body,
  )
}

/** A part's picture: its shop's, or any shop's that has one. */
const pictureOf = (line: Line | undefined) => line?.offer?.image ?? line?.row?.product.offers.find((o) => o.image)?.image

/** The board's Compatibility rows (T-303, T-306): a row per part, holding the checks that part is in. Each check is in one row. */
const FIT_ROWS: readonly { category: Category; name: string; none: string; checks: CheckId[] }[] = [
  { category: 'cpu', name: 'CPU', none: 'No CPU yet', checks: ['cpuCooler', 'coolerSocket'] },
  { category: 'motherboard', name: 'Motherboard', none: 'No motherboard yet', checks: ['socket', 'memorySlots', 'driveSlots', 'gpuSlots', 'coolerHeaders'] },
  { category: 'ram', name: 'RAM', none: 'No RAM yet', checks: ['memoryType', 'ramHeight'] },
  { category: 'psu', name: 'Power Supply', none: 'No power supply yet', checks: ['psuWattage', 'psuPlugs', 'cpuPower', 'sataPower'] },
  { category: 'case', name: 'Case', none: 'No case yet', checks: ['boardSize', 'gpuLength', 'coolerHeight', 'psuFit', 'radiator', 'driveBays'] },
]

/** Compatibility as five rows (T-303): the part's picture, its name, and its checks; warnings only (T-177). */
function Fit({ lines, checks, shops, loading }: { lines: Line[]; checks: Check[]; shops: Map<string, { name: string }>; loading: boolean }) {
  return (
    <div className="build-fit">
      <h3 id="build-checks">Compatibility</h3>
      <ul className="fit-rows">
        {FIT_ROWS.map((r) => {
          const line = lines.find((l) => l.item.category === r.category && l.row)
          const mine = checks.filter((c) => r.checks.includes(c.id))
          return (
            <li key={r.category} className="fit-row">
              <div className="card-image fit-image"><ShopPicture src={pictureOf(line)} lazy /></div>
              <strong className="fit-name">{r.name}</strong>
              <div className="fit-result">
                {loading ? <span className="small muted">Loading</span>
                  : !line ? <span className="small muted">{r.none}</span>
                  : mine.length ? <Checks checks={mine} shops={shops} brief />
                  : <span className="small muted">Nothing to check it against yet</span>}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** The "Save As" pop-up (T-242): a new build under the name given, private or in All Builds, with a picture. */
function SaveAs({ build, draft, account, picture = null, onClose }: { build: BuildData; draft: Draft | null; account: Account; picture?: File | null; onClose: () => void }) {
  const [name, setName] = useState('')
  const [hidden, setHidden] = useState(true)
  const [file, setFile] = useState<File | null>(picture)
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
      if (draft) await saveDraft(account, id, draft)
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

/**
 * This Build's left column (T-303, board): the picture with + to add or change it, the name with Rename, Show in All
 * Builds and what that shares; the Description (T-304). The target, My Builds, Copy and Delete were taken off (T-308):
 * the target is set when a build is made, and My Hub deletes builds. A build not saved yet shows the same, greyed, until Save As saves it (T-407).
 */
function AboutBuild({ build, account, onError, onPicture }: { build: BuildData; account: Account; onError: (e: string | null) => void; onPicture: (f: File) => void }) {
  const unsaved = build.id === 0
  // On a phone + works before the build is saved too: the picture is chosen, then Save As opens with it (T-431).
  const early = useMedia('(max-width: 860px)') && unsaved
  const src = usePicture(account, build.id, build.image)
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(build.name)
  // Ticked at once; put back if the server refuses.
  const [shared, setShared] = useState(build.shared !== null)
  useEffect(() => setShared(build.shared !== null), [build.shared])
  // The description (T-304) saves when the box loses focus, if it changed.
  const [words, setWords] = useState(build.description ?? '')
  const [saved, setSaved] = useState(false)
  useEffect(() => setWords(build.description ?? ''), [build.description])
  const saveWords = () => {
    if (words.trim() === (build.description ?? '')) return
    done(account.act(`/builds/${build.id}`, 'PATCH', { description: words }), () => setSaved(true))
  }
  const done = (p: Promise<unknown>, then?: () => void, undo?: () => void) => {
    setBusy(true)
    p.then(() => { then?.(); onError(null) }, (e: Error) => { undo?.(); onError(e.message) }).finally(() => setBusy(false))
  }
  const send = (f: File | undefined) => {
    if (f) done(toJpeg(f).then((jpeg) => account.act(`/builds/${build.id}/image`, 'PUT', jpeg)))
    if (file.current) file.current.value = ''
  }
  const rename = (e: FormEvent) => {
    e.preventDefault()
    done(account.act(`/builds/${build.id}`, 'PATCH', { name: name.trim() }), () => setRenaming(false))
  }
  return (
    <div className="build-about">
      <div className="card-image build-photo">
        {build.image ? <ShopPicture src={src} /> : <span className="small muted">No picture yet</span>}
        <input ref={file} id="build-picture" className="sr" type="file" accept="image/*" disabled={unsaved && !early} onChange={(e) => {
          const f = e.target.files?.[0]
          if (!unsaved) return send(f)
          if (f) onPicture(f)
          e.target.value = ''
        }} />
        <button type="button" className="round-arrow build-photo-add" disabled={busy || (unsaved && !early)} onClick={() => file.current?.click()}
          aria-label={build.image ? 'Change picture' : 'Add a picture'}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </button>
      </div>
      <div className="build-about-main">
        {renaming ? (
          <form className="row" onSubmit={rename}>
            <label className="sr" htmlFor="build-name">Build name</label>
            <input id="build-name" type="text" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <button className="primary" type="submit" disabled={busy}>Save</button>
            <button type="button" onClick={() => { setRenaming(false); setName(build.name) }}>Cancel</button>
          </form>
        ) : (
          <div className="build-about-name">
            <strong>{build.name}</strong>
            {!unsaved && <button type="button" className="plain small" onClick={() => setRenaming(true)}>Rename</button>}
          </div>
        )}
        <label className="check share">
          <input type="checkbox" checked={shared} disabled={busy || unsaved} onChange={(e) => {
            const on = e.target.checked
            setShared(on)
            done(account.act(`/builds/${build.id}`, 'PATCH', { shared: on }), undefined, () => setShared(!on))
          }} />
          Show in All Builds
        </label>
        <p className="small muted">{early
          ? 'Use + to choose a picture, or Save As to save this build. Then you can add a description and share it.'
          : unsaved
          ? 'Use Save As to save this build. Then you can add a picture and a description, and share it.'
          : 'Everyone with an account can then see this build, its parts, its picture and your username, and vote for it. The target stays yours.'}</p>
        {account.owner && shared && <Feature build={build} account={account} onError={onError} />}
      </div>
      <div className="build-words">
        <div className="row">
          <label htmlFor="build-description">Description</label>
          <span className="small muted" role="status">{busy ? 'Saving…' : saved ? 'Saved' : ''}</span>
        </div>
        <textarea id="build-description" rows={6} maxLength={2000} value={words} disabled={unsaved}
          placeholder="What the build is for, and anything worth knowing about its parts."
          onChange={(e) => { setWords(e.target.value); setSaved(false) }} onBlur={saveWords} />
      </div>
      {!unsaved && build.image && (
        <div className="row small build-about-more">
          <button type="button" className="plain small" disabled={busy} onClick={() => done(account.act(`/builds/${build.id}/image`, 'DELETE'))}>Remove picture</button>
        </div>
      )}
    </div>
  )
}

/** Someone else's build in This Build's left column: its picture, name and description; whose it is shows on the first page. */
function SharedAbout({ build, account }: { build: SharedBuild; account: Account }) {
  const src = usePicture(account, build.id, build.image)
  return (
    <div className="build-about">
      <div className="card-image build-photo">{build.image ? <ShopPicture src={src} /> : <span className="small muted">No picture</span>}</div>
      <div className="build-about-main">
        <div className="build-about-name"><strong>{build.name}</strong></div>
      </div>
      {build.description && (
        <div className="build-words">
          <h4>Description</h4>
          <p className="build-words-text">{build.description}</p>
        </div>
      )}
    </div>
  )
}

/** Someone else's build: whose it is, and its votes; its picture is on This Build. */
function SharedHead({ build, account, onError }: { build: SharedBuild; account: Account; onError: (e: string | null) => void }) {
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
          <div className="card-image drop-image"><ShopPicture src={pictureOf(line)} lazy /></div>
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
