import { useMemo } from 'react'
import { CATEGORIES } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { Notice } from '../components/bits.tsx'
import { Title } from '../components/Title.tsx'
import { useAsync } from '../data/useAsync.ts'
import { CATEGORY_NAMES, partLink } from '../route.ts'

/** Every misc part across the categories, with its shops and why it is misc; the Discord summary links here. */
export function Misc({ data, reload }: PageProps) {
  const { manifest } = data
  const { value, error } = useAsync(async () => (await Promise.all(CATEGORIES.map((c) => data.category(c)))).flat(), [data], reload, manifest.buildId)
  const names = new Map(manifest.shops.map((s) => [s.id, s.name]))
  const misc = useMemo(() => (value ?? []).filter((p) => p.miscWhy?.length), [value])
  return (
    <div className="stack">
      <Title>Misc parts</Title>
      <p className="muted">Parts with a maker or a value outside a filter's options. Category pages hide them unless Misc is ticked in the filters.</p>
      {error && <Notice title="The misc parts could not be loaded" error><p>{error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
      {!value && !error && <Notice title="Loading" />}
      {value && misc.length === 0 && <Notice title="No misc parts"><p>Every part fits the filters' options.</p></Notice>}
      {CATEGORIES.map((c) => {
        const list = misc.filter((p) => p.category === c)
        if (!list.length) return null
        return (
          <section className="stack" key={c} aria-labelledby={`m-${c}`}>
            <h2 id={`m-${c}`}>{CATEGORY_NAMES[c]} <span className="muted num">{list.length}</span></h2>
            <div className="table-scroll">
              <table>
                <thead><tr><th>Part</th><th>Shops</th><th>Why it is misc</th></tr></thead>
                <tbody>
                  {list.map((p) => (
                    <tr key={p.id}>
                      <td><a href={partLink(c, p.id)}>{p.name}</a></td>
                      <td>{[...new Set(p.offers.map((o) => names.get(o.shop) ?? o.shop))].join(', ')}</td>
                      <td>{p.miscWhy!.map((r) => <div key={r}>{r}</div>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}
    </div>
  )
}
