// Each build with its total, the change over the last 7 days and a "Below target" badge (T-143): on My builds and My lists.
import { useMemo } from 'react'
import type { Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { buildHistory, changeOver, linesOf, partHistory, totalOf } from '../builds.ts'
import type { Build } from '../data/account.ts'
import { useAsync } from '../data/useAsync.ts'
import { useNow } from '../hooks.ts'
import { buildLink } from '../route.ts'
import { toRows, type Row } from '../rows.ts'
import { formatEuro, Notice } from './bits.tsx'

export function BuildsTable({ builds, data, reload }: Pick<PageProps, 'data' | 'reload'> & { builds: Build[] }) {
  const now = useNow()
  const { manifest } = data
  const used = [...new Set(builds.flatMap((b) => b.items.map((i) => i.category as Category)))].sort()
  const parts = builds.flatMap((b) => b.items.map((i) => `${i.partId}|${i.shop}|${i.quantity}`)).join()
  const { value, error } = useAsync(async () => {
    const rowsBy = Object.fromEntries(await Promise.all(used.map(async (c) => [c, toRows(await data.category(c), manifest, now)] as const))) as Partial<Record<Category, Row[]>>
    return Promise.all(builds.map(async (b) => {
      const lines = linesOf(b, rowsBy, manifest, now)
      const histories = await Promise.all(lines.filter((l) => l.row).map(async (l) =>
        partHistory(l.item, l.row!.product.name, l.row!.product.offers, await data.history(l.item.category as Category, l.item.partId), manifest)))
      // A part no longer listed has no history, so the change is not worked out without it.
      const week = histories.length === lines.length ? changeOver(buildHistory(histories, now, 8), 7) : null
      return { id: b.id, ...totalOf(lines), week }
    }))
  }, [data, parts, builds.map((b) => b.id).join()], reload, manifest.buildId)
  const byId = useMemo(() => new Map((value ?? []).map((s) => [s.id, s])), [value])

  if (error) return <Notice title="The prices could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>
  return (
    <div className="table-scroll">
      <table className="builds-table">
        <caption className="sr">Builds</caption>
        <thead><tr><th>Build</th><th className="right">Parts</th><th className="right">Total</th><th className="right">Last 7 days</th><th className="right">Target</th></tr></thead>
        <tbody>
          {builds.map((b) => {
            const s = byId.get(b.id)
            const count = b.items.reduce((n, i) => n + i.quantity, 0)
            const below = s && b.target !== null && count > 0 && s.missing === 0 && s.total <= b.target
            return (
              <tr key={b.id}>
                <td><a className="name" href={buildLink(b.id)}>{b.name}</a></td>
                <td className="right num">{count}</td>
                <td className="right">
                  {!s ? <span className="muted">…</span> : count === 0 ? <span className="muted">Empty</span> : <>
                    <span className="price num">{formatEuro(s.total)}</span>
                    {s.missing > 0 && <div className="small muted">{s.missing} without a price</div>}
                  </>}
                </td>
                <td className="right num">
                  {s?.week === null || s?.week === undefined ? <span className="muted">–</span>
                    : s.week === 0 ? <span className="muted">No change</span>
                      : <span className={s.week < 0 ? 'fall' : 'rise'}>{s.week < 0 ? 'Down' : 'Up'} {formatEuro(Math.abs(s.week))}</span>}
                </td>
                <td className="right">
                  {b.target === null ? <span className="muted">None</span> : <span className="num">{formatEuro(b.target)}</span>}
                  {below && <div><span className="badge">Below target</span></div>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
