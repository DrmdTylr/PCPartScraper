// My Hub (T-226): the reader's lists and builds as cards, in place of the My lists and My builds pages.
// A full page each, scrolled one at a time like Home (T-260); first a welcome like Home's (T-285).
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { CATEGORIES, type Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { formatEuro, Notice, ShopPicture, Spark } from '../components/bits.tsx'
import { EditList } from '../components/EditList.tsx'
import { PageArrows, Showing, usePaging } from '../components/More.tsx'
import { Title } from '../components/Title.tsx'
import { FullPage } from '../components/FullPage.tsx'
import { Window } from '../components/Track.tsx'
import { linesOf } from '../builds.ts'
import { useAccount, type Account, type Build, type Item } from '../data/account.ts'
import { useAsync } from '../data/useAsync.ts'
import { cardOf } from '../gallery.ts'
import { useMedia, useNow } from '../hooks.ts'
import { watchMatches } from '../lists.ts'
import { usePicture } from '../picture.ts'
import { buildLink, categoryLink, MENU_NAMES, MENU_PARTS, newBuildLink, partLink } from '../route.ts'
import { toRows, type Row } from '../rows.ts'

/** Cards in one section at a time: 4 to a row, 2 rows (wireframe). */
const PAGE = 8

const numbers = new Intl.NumberFormat('en-IE')

/** A list card: one watch or one tracked part (T-227, T-238), with what it matches today. */
export type ListEntry = { item: Item; row: Row | null; matches: Row[] }

export function Hub({ data, reload, section }: PageProps & { section: 'lists' | 'builds' | null }) {
  const account = useAccount()
  const now = useNow()
  const { manifest } = data
  const items = useMemo(() => (account?.lists ?? []).flatMap((l) => l.items), [account?.lists])
  const builds = account?.builds ?? []
  const used = useMemo(() => [...new Set([...items.map((i) => i.category), ...builds.flatMap((b) => b.items.map((i) => i.category))])]
    .filter((c): c is Category => (CATEGORIES as readonly string[]).includes(c)).sort(), [items, builds])
  const { value, error } = useAsync(async () => Object.fromEntries(await Promise.all(used.map(async (c) => [c, toRows(await data.category(c), manifest, now)] as const))) as Partial<Record<Category, Row[]>>,
    [data, used.join()], reload, manifest.buildId)
  const entries = useMemo((): ListEntry[] => (value ? items.map((item) => {
    const rows = value[item.category as Category] ?? []
    if (item.kind === 'part') return { item, row: rows.find((r) => r.id === item.partId) ?? null, matches: [] }
    const matches = watchMatches(item, rows)
    return { item, row: matches.find((r) => r.price !== null) ?? null, matches }
  }) : []), [value, items])

  // An old My lists or My builds link opens My Hub at that section.
  useEffect(() => {
    if (section && value) document.getElementById(`hub-${section}`)?.scrollIntoView({ block: 'start' })
  }, [section, !!value])

  if (!account) return <div className="stack"><Title>My Hub</Title><Notice title="My Hub needs you to be logged in" /></div>
  return (
    <FullPage className="hub board">
      <section className="home-section home-welcome hub-welcome" id="hub-welcome" aria-labelledby="title">
        <Title>{`${account.username}'s Hub`}</Title>
        <p className="muted">Your lists and builds in one place. Scroll down for the parts you track and the PCs you put together, each with today's best price.</p>
      </section>
      <ListsSection account={account} entries={value ? entries : null} manifest={manifest} shops={new Map(manifest.shops.map((s) => [s.id, s]))}>
        {error && <Notice title="The prices could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
      </ListsSection>
      {account.builds !== null && <BuildsSection account={account} builds={builds} rowsBy={value} data={data} />}
    </FullPage>
  )
}

function ListsSection({ account, entries, manifest, shops, children }: {
  account: Account; entries: ListEntry[] | null; manifest: PageProps['data']['manifest']; shops: Map<string, { name: string; host: string }>; children: ReactNode
}) {
  const names = new Map([...shops].map(([id, s]) => [id, s.name]))
  const count = entries?.length ?? 0
  const paging = usePaging(count, PAGE)
  const narrow = useMedia('(max-width: 860px)')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const open = entries?.find((e) => e.item.id === editing) ?? null
  const remove = (item: Item) => account.act(`/items/${item.id}`, 'DELETE').then(() => setError(null), (e: Error) => setError(e.message))
  return (
    <section className="hub-section" id="hub-lists" aria-labelledby="hub-lists-title">
      {children}
      <div className="hub-head">
        {/* On a phone the arrows sit either side of the heading (T-431). */}
        <HubTitle id="hub-lists-title" title="My Lists" arrows={narrow && <PageArrows paging={paging} size={PAGE} count={count} what="lists" />} />
        <button type="button" className="primary" aria-haspopup="dialog" onClick={() => setCreating(true)}>Create new list</button>
        <Showing paging={paging} count={count} />
      </div>
      {error && <Notice title="That did not work" error><p>{error}</p></Notice>}
      {!entries && <Notice title="Loading" />}
      {entries && !count && (
        <Notice title="You have no lists yet">
          <p>Use Create new list to save a parts search as a watch, or Track on a part to follow its price.</p>
        </Notice>
      )}
      {count > 0 && (
        <div className="hub-row">
          <ul className="cards hub-cards">
            {entries!.slice(paging.from, paging.to).map((e) => (
              <ListCard key={e.item.id} entry={e} names={names} onEdit={() => setEditing(e.item.id)} onRemove={() => void remove(e.item)} />
            ))}
          </ul>
          {!narrow && <PageArrows paging={paging} size={PAGE} count={count} what="lists" />}
        </div>
      )}
      {creating && (
        <Window title="Create new list" onClose={() => setCreating(false)}>{() => (
          <>
            <p>Choose a part, set the filters you want, then choose <strong>Save as watch</strong>. Every part that matches shows on its card.</p>
            <ul className="hub-parts">
              {/* Home's part cards, smaller: the picture, the name, then the counts. */}
              {MENU_PARTS.map((c) => (
                <li key={c}>
                  <a href={categoryLink(c, '')}>
                    <span className="card-image"><ShopPicture src={manifest.pictures?.[c]} lazy /></span>
                    <span className="hub-part-name">{MENU_NAMES[c]}</span>
                    <span className="small muted">{numbers.format(manifest.counts[c] ?? 0)} parts</span>
                    {manifest.listings && <span className="small muted">{numbers.format(manifest.listings[c])} Listings</span>}
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}</Window>
      )}
      {open && <EditList entry={open} account={account} shops={shops} onClose={() => setEditing(null)} />}
    </section>
  )
}

function ListCard({ entry, names, onEdit, onRemove }: { entry: ListEntry; names: Map<string, string>; onEdit: () => void; onRemove: () => void }) {
  const { item, row, matches } = entry
  const category = item.category as Category
  const name = item.kind === 'part' ? row?.product.name ?? item.label : item.label
  const href = item.kind === 'part' ? (row ? partLink(category, row.id) : null) : categoryLink(category, item.query ?? '')
  const below = item.target !== null && row?.price !== null && row?.price !== undefined && row.price <= item.target
  return (
    <li className="card hub-card">
      <div className="card-image"><ShopPicture src={row?.best?.image ?? row?.product.offers.find((o) => o.image)?.image} lazy /></div>
      <div className="card-body">
        {href ? <a className="name" href={href}><strong>{name}</strong></a> : <span className="name"><strong>{name}</strong></span>}
        <dl className="hub-facts">
          <div><dt>Best Price</dt><dd>{row?.price != null ? <span className="price num">{formatEuro(row.price)}</span> : <span className="muted">None</span>}
            <span className="small muted">{row?.best ? `At ${names.get(row.best.shop) ?? row.best.shop}` : ''}</span></dd></div>
          <div><dt>Target Price</dt><dd>{item.target === null ? <span className="muted">None</span> : <span className="num">{item.kind === 'watch' ? 'Under ' : ''}{formatEuro(item.target)}</span>}
            <span className="small">{below && <span className="badge">Below target</span>}</span></dd></div>
        </dl>
        <div className="spark-box">{row?.best ? <Spark trend={row.best.trend} end={row.best.lastSeen} width={200} height={36} /> : <span className="small muted">No price line yet</span>}</div>
        <div className="card-foot">
          <span className="small muted">{item.kind === 'watch' ? `${matches.length} ${matches.length === 1 ? 'Part Matches' : 'Parts Match'}` : row ? 'Tracked part' : 'No longer listed'}</span>
          <button type="button" aria-haspopup="dialog" aria-label={`Edit ${name}`} onClick={onEdit}>Edit</button>
          <button type="button" aria-label={`Remove ${name}`} onClick={onRemove}>Remove</button>
        </div>
      </div>
    </li>
  )
}

function BuildsSection({ account, builds, rowsBy, data }: { account: Account; builds: Build[]; rowsBy: Partial<Record<Category, Row[]>> | null; data: PageProps['data'] }) {
  const now = useNow()
  const paging = usePaging(builds.length, PAGE)
  const narrow = useMedia('(max-width: 860px)')
  const [error, setError] = useState<string | null>(null)
  const cards = useMemo(() => (rowsBy ? builds.map((b) => cardOf(b, linesOf(b, rowsBy, data.manifest, now))) : null), [builds, rowsBy, data.manifest, now])
  const remove = (b: Build) => {
    if (confirm(`Delete the build "${b.name}"?`)) account.act(`/builds/${b.id}`, 'DELETE').then(() => setError(null), (e: Error) => setError(e.message))
  }
  return (
    <section className="hub-section" id="hub-builds" aria-labelledby="hub-builds-title">
      <div className="hub-head">
        <HubTitle id="hub-builds-title" title="My Builds" arrows={narrow && <PageArrows paging={paging} size={PAGE} count={builds.length} what="builds" />} />
        <a className="button primary" href={newBuildLink}>Create new build</a>
        <Showing paging={paging} count={builds.length} />
      </div>
      {error && <Notice title="That did not work" error><p>{error}</p></Notice>}
      {!cards && <Notice title="Loading" />}
      {cards && !cards.length && <Notice title="You have no builds yet"><p>Use Create new build to choose parts for one PC: its total, how it changed and, with a Discord channel set, an alert when it gets cheaper.</p></Notice>}
      {cards && cards.length > 0 && (
        <div className="hub-row">
          <ul className="cards hub-cards">
            {cards.slice(paging.from, paging.to).map((c) => (
              <BuildCard key={c.build.id} build={c.build} cpu={c.cpu} gpu={c.gpu} total={c.total} missing={c.missing} account={account} onRemove={() => remove(c.build)} />
            ))}
          </ul>
          {!narrow && <PageArrows paging={paging} size={PAGE} count={builds.length} what="builds" />}
        </div>
      )}
    </section>
  )
}

/** A section's heading; given arrows (phones), they sit at its left and right. */
function HubTitle({ id, title, arrows }: { id: string; title: string; arrows: ReactNode }) {
  const heading = <h2 id={id}>{title}</h2>
  return arrows ? <div className="hub-title">{heading}{arrows}</div> : heading
}

function BuildCard({ build, cpu, gpu, total, missing, account, onRemove }: {
  build: Build; cpu: string | null; gpu: string | null; total: number; missing: number; account: Account; onRemove: () => void
}) {
  const src = usePicture(account, build.id, build.image)
  return (
    <li className="card build-card hub-card">
      <a className="card-image" href={buildLink(build.id)} tabIndex={-1} aria-hidden="true"><ShopPicture src={src} /></a>
      <div className="card-body">
        <a className="name" href={buildLink(build.id)}><strong>{build.name}</strong></a>
        <span className="small owner">{account.username}</span>
        <div className="small muted parts"><span>{cpu ?? 'No CPU yet'}</span><span>{gpu ?? 'No graphics card'}</span></div>
        <dl className="hub-facts">
          <div><dt>Best Price</dt><dd>{build.items.length ? <span className="price num">{formatEuro(total)}{missing ? '+' : ''}</span> : <span className="muted">Empty</span>}</dd></div>
        </dl>
        <div className="card-foot">
          <a className="button" href={buildLink(build.id)} aria-label={`Edit ${build.name}`}>Edit</a>
          <button type="button" aria-label={`Remove ${build.name}`} onClick={onRemove}>Remove</button>
        </div>
      </div>
    </li>
  )
}
