// My lists (T-125): each list's tracked parts and watches with today's best price, the target and a small price graph.
import { useMemo, useState, type FormEvent } from 'react'
import { CATEGORIES, type Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { formatEuro, Notice, Price, ShopPicture, Spark } from '../components/bits.tsx'
import { BuildsTable } from '../components/BuildsTable.tsx'
import { Title } from '../components/Title.tsx'
import { euroToCents, useAccount, type Account, type Item, type List } from '../data/account.ts'
import { useAsync } from '../data/useAsync.ts'
import { useNow } from '../hooks.ts'
import { watchMatches } from '../lists.ts'
import { categoryLink, partLink } from '../route.ts'
import { toRows, type Row } from '../rows.ts'

const SHOWN_MATCHES = 5

export function Lists({ data, reload }: PageProps) {
  const account = useAccount()
  const now = useNow()
  const { manifest } = data
  const { value, error } = useAsync(async () => {
    const all = await Promise.all(CATEGORIES.map(async (c) => [c, await data.category(c)] as const))
    return all
  }, [data], reload, manifest.buildId)
  const rowsBy = useMemo(() => Object.fromEntries((value ?? []).map(([c, products]) => [c, toRows(products, manifest, now)])) as Record<Category, Row[]>, [value, manifest, now])
  const names = useMemo(() => new Map(manifest.shops.map((s) => [s.id, s.name])), [manifest])

  if (!account) return <div className="stack"><Title>My lists</Title><Notice title="Lists need you to be logged in" /></div>
  return (
    <div className="stack">
      <Title>My lists</Title>
      {error && <Notice title="The prices could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
      {!value && !error && <Notice title="Loading" />}
      {value && !account.lists.length && (
        <Notice title="You have no lists yet">
          <p>Use Track on a part to follow its price, or Save as watch on a category page to follow every part that matches its filters.</p>
        </Notice>
      )}
      {value && account.lists.map((l) => <ListBlock key={l.id} list={l} account={account} rowsBy={rowsBy} names={names} />)}
      {account.builds && account.builds.length > 0 && (
        <section className="list-block" aria-labelledby="lists-builds">
          <div className="row list-head"><h2 id="lists-builds">Builds</h2><a href="#/builds">All builds</a></div>
          <BuildsTable builds={account.builds} data={data} reload={reload} />
        </section>
      )}
    </div>
  )
}

function ListBlock({ list, account, rowsBy, names }: { list: List; account: Account; rowsBy: Record<Category, Row[]>; names: Map<string, string> }) {
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(list.name)
  const [error, setError] = useState<string | null>(null)
  const run = (p: Promise<unknown>) => p.then(() => setError(null), (e: Error) => setError(e.message))
  const rename = (e: FormEvent) => {
    e.preventDefault()
    void run(account.act(`/lists/${list.id}`, 'PATCH', { name: name.trim() }).then(() => setRenaming(false)))
  }
  return (
    <section className="list-block" aria-labelledby={`list-${list.id}`}>
      <div className="row list-head">
        {renaming ? (
          <form className="row" onSubmit={rename}>
            <label className="sr" htmlFor={`name-${list.id}`}>List name</label>
            <input id={`name-${list.id}`} type="text" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <button className="primary" type="submit">Save</button>
            <button type="button" onClick={() => { setRenaming(false); setName(list.name) }}>Cancel</button>
          </form>
        ) : (
          <>
            <h2 id={`list-${list.id}`}>{list.name}</h2>
            <span className="muted small">{list.items.length} {list.items.length === 1 ? 'item' : 'items'}</span>
            <button type="button" className="plain" onClick={() => setRenaming(true)}>Rename</button>
            <button type="button" className="plain" onClick={() => { if (confirm(`Delete the list "${list.name}" and everything in it?`)) void run(account.act(`/lists/${list.id}`, 'DELETE')) }}>Delete list</button>
          </>
        )}
      </div>
      {error && <Notice title="That did not work" error><p>{error}</p></Notice>}
      {!list.items.length ? <p className="muted">Nothing in this list yet.</p> : (
        <div className="table-scroll">
          <table className="list-table">
            <thead><tr><th>Part or watch</th><th>Best price</th><th>Target</th><th>Trend</th><th><span className="sr">Change</span></th></tr></thead>
            <tbody>
              {list.items.map((item) => <ItemRow key={item.id} item={item} account={account} rows={rowsBy[item.category as Category] ?? []} names={names} onError={setError} />)}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function ItemRow({ item, account, rows, names, onError }: { item: Item; account: Account; rows: Row[]; names: Map<string, string>; onError: (e: string | null) => void }) {
  const [editing, setEditing] = useState(false)
  const [target, setTarget] = useState(item.target === null ? '' : (item.target / 100).toFixed(2))
  const matches = useMemo(() => (item.kind === 'watch' ? watchMatches(item, rows) : []), [item, rows])
  const row = item.kind === 'part' ? rows.find((r) => r.id === item.partId) ?? null : matches.find((r) => r.price !== null) ?? null
  const below = item.target !== null && row?.price !== null && row?.price !== undefined && row.price <= item.target
  const category = item.category as Category

  const save = (e: FormEvent) => {
    e.preventDefault()
    const cents = euroToCents(target)
    if (cents === 'bad') return onError('Enter the target in euro, such as 89.99, or leave it empty.')
    account.act(`/items/${item.id}`, 'PATCH', { target: cents }).then(() => { setEditing(false); onError(null) }, (x: Error) => onError(x.message))
  }
  return (
    <tr>
      <td>
        <div className="drop-part">
          <div className="card-image drop-image"><ShopPicture src={row?.best?.image ?? row?.product.offers.find((o) => o.image)?.image} lazy /></div>
          <div>
            {item.kind === 'part' ? (
              row ? <a className="name" href={partLink(category, row.id)}>{row.product.name}</a>
                : <><span className="name">{item.label}</span><div className="small muted">No longer listed: it may have been joined to another part.</div></>
            ) : (
              <>
                <a className="name" href={categoryLink(category, item.query ?? '')}><span className="badge watch">Watch</span> {item.label}</a>
                <div className="small muted">{matches.length} {matches.length === 1 ? 'part matches' : 'parts match'}</div>
                {matches.length > 0 && (
                  <ul className="matches small">
                    {matches.slice(0, SHOWN_MATCHES).map((m) => (
                      <li key={m.id}><a href={partLink(category, m.id)}>{m.product.name}</a> <span className="num">{m.price === null ? 'no price' : formatEuro(m.price)}</span></li>
                    ))}
                    {matches.length > SHOWN_MATCHES && <li><a href={categoryLink(category, item.query ?? '')}>See all {matches.length}</a></li>}
                  </ul>
                )}
              </>
            )}
          </div>
        </div>
      </td>
      <td>
        {row ? <><Price cents={row.price} />{row.best && <div className="small muted">at {names.get(row.best.shop) ?? row.best.shop}{item.kind === 'watch' ? `: ${row.product.name}` : ''}</div>}</> : <span className="muted">No current price</span>}
      </td>
      <td>
        {editing ? (
          <form className="row target-form" onSubmit={save}>
            <label className="sr" htmlFor={`target-${item.id}`}>{item.kind === 'watch' ? 'Any match under, in euro' : 'Target price, in euro'}</label>
            <input id={`target-${item.id}`} type="text" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="€" autoFocus />
            <button className="primary" type="submit">Save</button>
            <button type="button" onClick={() => setEditing(false)}>Cancel</button>
          </form>
        ) : (
          <>
            <div>{item.target === null ? <span className="muted">None</span> : <span className="num">{item.kind === 'watch' ? 'Under ' : ''}{formatEuro(item.target)}</span>}</div>
            {below && <span className="badge">Below target</span>}
            <div><button type="button" className="plain small" onClick={() => setEditing(true)}>{item.target === null ? 'Set target' : 'Edit target'}</button></div>
          </>
        )}
      </td>
      <td className="drop-trend">{row?.best && <Spark trend={row.best.trend} end={row.best.lastSeen} width={160} height={40} />}</td>
      <td><button type="button" onClick={() => account.act(`/items/${item.id}`, 'DELETE').catch((e: Error) => onError(e.message))}>Remove</button></td>
    </tr>
  )
}
