import type { PageProps } from '../App.tsx'
import { formatTime } from '../components/bits.tsx'
import { Title } from '../components/Title.tsx'
import { CATEGORY_NAMES } from '../route.ts'
import type { Category } from '../../shared/types.ts'

function meaning(status: string, complete: number): string {
  if (status === 'ok') return complete ? 'Up to date' : 'Partly read: some listings may be missing'
  if (status === 'short') return 'Fewer listings than usual: none were removed'
  if (status === 'page') return 'One page opened in the browser: none were removed'
  if (status.startsWith('refused')) return `The shop refused (${status.replace('refused: ', '')})`
  return `Not stored (${status.replace(/^(rejected|error): /, '')})`
}

export function Status({ data }: PageProps) {
  const { manifest } = data
  return (
    <div className="stack">
      <Title>Shop status</Title>
      <p className="muted">The latest check of each shop. Prices not seen for 24 hours are greyed out and left out of drops.</p>
      {manifest.shops.map((s) => (
        <section className="stack" key={s.id} aria-labelledby={`s-${s.id}`}>
          <h2 id={`s-${s.id}`}>{s.name}</h2>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Category</th><th>Checked</th><th className="right">Listings</th><th>Result</th></tr></thead>
              <tbody>
                {manifest.runs.filter((r) => r.shop === s.id).map((r) => (
                  <tr key={r.category}>
                    <td>{CATEGORY_NAMES[r.category as Category]}</td><td>{formatTime(r.at)}</td>
                    <td className="right num">{r.count}</td><td>{meaning(r.status, r.complete)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  )
}
