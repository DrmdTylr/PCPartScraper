// Builds (T-140, T-165): All Builds that people have shared, and My Builds, as a gallery of cards with filters.
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { formatEuro, Notice, ShopPicture } from '../components/bits.tsx'
import { Section, Slider, SLIDERS } from '../components/FilterPanel.tsx'
import { Title } from '../components/Title.tsx'
import { Window } from '../components/Track.tsx'
import { linesOf } from '../builds.ts'
import { euroToCents, useAccount, type Account, type SharedBuild } from '../data/account.ts'
import { useAsync } from '../data/useAsync.ts'
import { cardOf, emptyGalleryQuery, FACETS, filterCards, galleryCounts, PUBLISHED, sortCards, SORTS, splitFeatured, type Card, type GalleryBuild, type GalleryQuery, type Published, type Sort } from '../gallery.ts'
import { useMedia, useNow } from '../hooks.ts'
import { usePicture } from '../picture.ts'
import { buildLink, buildsLink } from '../route.ts'
import { toRows, type Row } from '../rows.ts'

/** Options shown before "Show more". */
const SHOWN = 6

export function Builds({ data, reload, mine }: PageProps & { mine: boolean }) {
  const account = useAccount()
  const title = mine ? 'My Builds' : 'All Builds'
  if (!account) return <div className="stack"><Title>{title}</Title><Notice title="Builds need you to be logged in" /></div>
  if (account.builds === null) return <div className="stack"><Title>{title}</Title><Notice title="Builds are not available yet"><p>The accounts server has not been updated for builds.</p></Notice></div>
  return <Gallery data={data} reload={reload} mine={mine} account={account} />
}

function Gallery({ data, reload, mine, account }: Pick<PageProps, 'data' | 'reload'> & { mine: boolean; account: Account }) {
  const now = useNow()
  const { manifest } = data
  const narrow = useMedia('(max-width: 860px)')
  const drawer = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState(emptyGalleryQuery)
  const [creating, setCreating] = useState(false)
  // Votes given here show at once, without loading All Builds again.
  const [votes, setVotes] = useState<Map<number, { votes: number; voted: boolean }>>(new Map())

  const shared = useAsync(() => (mine ? Promise.resolve([]) : account.read<{ builds: SharedBuild[] }>('/shared-builds').then((r) => r.builds)),
    [mine], reload, manifest.buildId)
  const builds: GalleryBuild[] | null = mine ? account.builds : shared.value
  const used = [...new Set((builds ?? []).flatMap((b) => b.items.map((i) => i.category as Category)))].sort()
  const prices = useAsync(async () => Object.fromEntries(await Promise.all(used.map(async (c) => [c, toRows(await data.category(c), manifest, now)] as const))) as Partial<Record<Category, Row[]>>,
    [data, used.join()], reload, manifest.buildId)

  const cards = useMemo(() => (builds && prices.value ? builds.map((b) => cardOf({ ...b, ...votes.get(b.id) }, linesOf(b, prices.value!, manifest, now))) : null),
    [builds, prices.value, votes, manifest, now])
  const found = useMemo(() => (cards ? sortCards(filterCards(cards, query, now), query.sort, mine) : []), [cards, query, now, mine])
  const counts = useMemo(() => (cards ? galleryCounts(cards, query, now) : {}), [cards, query, now])
  const bounds = useMemo((): [number, number] | null => {
    const totals = (cards ?? []).filter((c) => c.total > 0).map((c) => c.total / 100)
    return totals.length ? [Math.floor(Math.min(...totals)), Math.ceil(Math.max(...totals))] : null
  }, [cards])

  const vote = (b: GalleryBuild) => {
    const on = !b.voted
    setVotes(new Map(votes).set(b.id, { votes: b.votes + (on ? 1 : -1), voted: on }))
    void account.act(`/builds/${b.id}/vote`, on ? 'POST' : 'DELETE').catch(() => setVotes(new Map(votes).set(b.id, { votes: b.votes, voted: !on })))
  }
  const error = shared.error ?? prices.error
  const panel = (done?: ReactNode) => (
    <BuildFilters query={query} counts={counts} bounds={bounds} mine={mine} onChange={setQuery}
      onClear={() => setQuery({ ...emptyGalleryQuery(), sort: query.sort })} done={done} />
  )
  return (
    <div className="category gallery">
      {narrow ? (
        <dialog ref={drawer} className="drawer" aria-label="Filters">{panel(<button type="button" className="primary" onClick={() => drawer.current?.close()}>Show {found.length} builds</button>)}</dialog>
      ) : panel()}
      <div className="stack">
        <div className="row gallery-head">
          <div className="build-tabs">
            {mine ? <a href={buildsLink(false)}>All Builds</a> : <Title>All Builds</Title>}
            {mine ? <Title>My Builds</Title> : <a href={buildsLink(true)}>My Builds</a>}
          </div>
          {cards && <span className="muted num" role="status">{found.length} of {cards.length} builds</span>}
          {narrow && <button type="button" onClick={() => drawer.current?.showModal()}>Filters</button>}
          <label className="sort">Sort by <select value={query.sort} onChange={(e) => setQuery({ ...query, sort: e.target.value as Sort })}>
            {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{mine && k !== 'votes' && k !== 'price' ? v.replace('shared', 'started') : v}</option>)}
          </select></label>
          <form role="search" className="find" onSubmit={(e) => e.preventDefault()}>
            <label className="sr" htmlFor="q">Search builds</label>
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            <input id="q" type="search" placeholder="Search builds" value={query.q} onChange={(e) => setQuery({ ...query, q: e.target.value })} />
          </form>
          <button type="button" className="primary" aria-haspopup="dialog" onClick={() => setCreating(true)}>New build</button>
        </div>
        {error && <Notice title="The builds could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
        {!cards && !error && <Notice title="Loading" />}
        {cards && !cards.length && (mine
          ? <Notice title="You have no builds yet"><p>Use New build to start one. A build is a parts list for one PC: its total, how it changed and, with a Discord channel set, an alert when it gets cheaper.</p></Notice>
          : <Notice title="No one has shared a build yet"><p>Open one of <a href={buildsLink(true)}>your builds</a> and choose Show in All Builds.</p></Notice>)}
        {cards && cards.length > 0 && !found.length && (
          <Notice title="No builds match these filters"><button type="button" onClick={() => setQuery({ ...emptyGalleryQuery(), sort: query.sort })}>Clear all filters</button></Notice>
        )}
        {found.length > 0 && (() => {
          // All Builds puts the featured builds first, under their own heading (T-186).
          const { featured, rest } = mine ? { featured: [], rest: found } : splitFeatured(found)
          const list = (cs: Card[]) => <ul className="cards build-cards">{cs.map((c) => <BuildCard key={c.build.id} card={c} mine={mine} account={account} onVote={vote} />)}</ul>
          if (!featured.length) return list(rest)
          return (<>
            <section className="stack" aria-labelledby="builds-featured"><h2 id="builds-featured">Featured</h2>{list(featured)}</section>
            {rest.length > 0 && <section className="stack" aria-labelledby="builds-shared"><h2 id="builds-shared">Shared by people</h2>{list(rest)}</section>}
          </>)
        })()}
      </div>
      {creating && <Window title="New build" onClose={() => setCreating(false)}>{() => <NewBuild account={account} />}</Window>}
    </div>
  )
}

function BuildCard({ card, mine, account, onVote }: { card: Card; mine: boolean; account: Account; onVote: (b: GalleryBuild) => void }) {
  const { build: b } = card
  const src = usePicture(account, b.id, b.image)
  const link = buildLink(b.id)
  // Others vote; a build's own owner sees its count.
  const canVote = !mine && !b.mine
  return (
    <li className="card build-card">
      <a className="card-image" href={link} tabIndex={-1} aria-hidden="true"><ShopPicture src={src} /></a>
      <div className="card-body">
        <div className="small owner">{mine ? (b.featured ? <span className="badge">Featured</span> : b.shared ? <span className="badge">Shared</span> : <span className="muted">Only you</span>) : b.owner}</div>
        <a className="name" href={link}><strong>{b.name}</strong></a>
        <div className="small muted parts">
          <span>{card.cpu ?? 'No CPU yet'}</span>
          {card.gpu && <span>{card.gpu}</span>}
        </div>
        <div className="card-foot">
          <span className="price num" title={card.missing ? `${card.missing} ${card.missing === 1 ? 'part has' : 'parts have'} no current price` : undefined}>
            {b.items.length ? `${formatEuro(card.total)}${card.missing ? '+' : ''}` : 'Empty'}
          </span>
          {canVote ? (
            <button type="button" className="vote num" aria-pressed={!!b.voted} aria-label={`${b.voted ? 'Take back your vote for' : 'Vote for'} ${b.name}, ${b.votes} ${b.votes === 1 ? 'vote' : 'votes'}`} onClick={() => onVote(b)}>
              {UP} {b.votes}
            </button>
          ) : <span className="vote num muted" aria-label={`${b.votes} ${b.votes === 1 ? 'vote' : 'votes'}`}>{UP} {b.votes}</span>}
        </div>
      </div>
    </li>
  )
}

const UP = <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>

function NewBuild({ account }: { account: Account }) {
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const create = (e: FormEvent) => {
    e.preventDefault()
    const cents = euroToCents(target)
    if (cents === 'bad') return setError('Enter the target in euro, such as 1499.99, or leave it empty.')
    setBusy(true)
    account.act('/builds', 'POST', { name: name.trim(), target: cents })
      .then((r) => { location.hash = buildLink((r as { id: number }).id) }, (x: Error) => { setError(x.message); setBusy(false) })
  }
  return (
    <form className="track-form" onSubmit={create}>
      <label htmlFor="new-build">Name</label>
      <input id="new-build" type="text" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Such as Gaming PC" autoFocus />
      <label htmlFor="new-build-target">Target total <span className="muted">(optional)</span></label>
      <input id="new-build-target" type="text" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="€" />
      {error && <p className="track-error" role="alert">{error}</p>}
      <button className="primary" type="submit" disabled={busy}>Start build</button>
    </form>
  )
}

function BuildFilters({ query, counts, bounds, mine, onChange, onClear, done }: {
  query: GalleryQuery; counts: Record<string, Map<string, number>>; bounds: [number, number] | null; mine: boolean
  onChange: (q: GalleryQuery) => void; onClear: () => void; done?: ReactNode
}) {
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const section = (id: string, title: string, children: ReactNode) => (
    <Section key={id} id={id} title={title} open={!closed.has(id)} onToggle={() => {
      const next = new Set(closed)
      if (!next.delete(id)) next.add(id)
      setClosed(next)
    }}>{children}</Section>
  )
  return (
    <section className="filters" aria-label="Filters">
      <div className="filters-head">
        <h2>{SLIDERS} Filters</h2>
        <button type="button" className="plain" onClick={onClear}>Clear all</button>
      </div>
      {done && <div className="row filters-actions">{done}</div>}
      {bounds && bounds[1] > bounds[0] && section('price', 'Price', (
        <Slider label="Price" bounds={bounds} value={query.price ?? undefined} log={false} format={(n) => formatEuro(Math.round(n * 100))}
          onChange={(price) => onChange({ ...query, price })} />
      ))}
      {!mine && section('published', 'Shared', (
        <select aria-label="Shared" value={query.published} onChange={(e) => onChange({ ...query, published: e.target.value as Published })}>
          {Object.entries(PUBLISHED).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      ))}
      {FACETS.map((f) => {
        const chosen = query.choices[f.key] ?? []
        if (!chosen.length && !counts[f.key]?.size) return null
        return section(f.key, f.label, <Choices label={f.label} counts={counts[f.key] ?? new Map()} chosen={chosen} onChange={(next) => {
          const { [f.key]: _old, ...rest } = query.choices
          onChange({ ...query, choices: next.length ? { ...rest, [f.key]: next } : rest })
        }} />)
      })}
    </section>
  )
}

/** The options any build has, by name, with how many builds each would show; the first few, then Show more. */
function Choices({ label, counts, chosen, onChange }: { label: string; counts: Map<string, number>; chosen: string[]; onChange: (next: string[]) => void }) {
  const [more, setMore] = useState(false)
  const options = [...new Map([...chosen.map((c) => [c, 0] as const), ...counts])].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
  const shown = more ? options : options.filter(([v], i) => i < SHOWN || chosen.includes(v))
  return (
    <fieldset>
      <legend className="sr">{label}</legend>
      <div className="option-rows">
        {shown.map(([v, n]) => (
          <label className="check" key={v}>
            <input type="checkbox" checked={chosen.includes(v)} onChange={() => onChange(chosen.includes(v) ? chosen.filter((c) => c !== v) : [...chosen, v])} />
            {v} <span className="num">{n}</span>
          </label>
        ))}
      </div>
      {options.length > SHOWN && <button type="button" className="show-all" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Show less' : 'Show more'}</button>}
    </fieldset>
  )
}
