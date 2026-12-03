import type { PageProps } from '../App.tsx'
import { Title } from '../components/Title.tsx'
import { formatDay, formatMoney } from '../components/bits.tsx'

/** Kept in step with src/shared/spl-tiers.json by hand when the list is refreshed (scripts/spl-tiers.mjs). */
const SPL_REVISION = '17.0g'

export function About({ data }: PageProps) {
  const { manifest } = data
  return (
    <div className="stack">
      <Title>About these prices</Title>
      <section className="panel">
        <h2>Prices and drops</h2>
        <p>Each shop price is the one shown on its listing page, including its own VAT, converted to euro at the European Central Bank rate for the day. Check the shop before you buy.</p>
        <p>A drop compares one shop's listing with itself, in the shop's own currency, so exchange rates and new shops cannot create one. It must be at least 5 in that currency and in stock before and after. The percentage is the smaller of the fall since the period began and the fall from the usual price over 30 days, so a price raised and then cut does not count.</p>
        <p>"Lowest since tracking began" needs 30 days of history here. It does not mean the lowest the part has ever been.</p>
      </section>
      <section className="panel">
        <h2>Estimate to Ireland</h2>
        <p>An estimate for one part delivered to Ireland: the shop price, its VAT changed to the Irish 23% where that applies, and delivery. It is not a quote. Shops whose Irish delivery could not be confirmed have no estimate.</p>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Shop</th><th className="right">Delivery</th><th>Basis</th><th>Checked</th></tr></thead>
            <tbody>
              {manifest.shops.map((s) => {
                const d = manifest.delivery[s.id]
                return (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td className="right num">{d && d.shipping !== null ? formatMoney(d.shipping, s.currency) : 'Not known'}</td>
                    <td>{d?.note ?? 'Not checked yet'}{d && URL.canParse(d.source) && <> <a href={d.source} target="_blank" rel="noopener noreferrer nofollow">Source</a></>}</td>
                    <td>{d ? formatDay(d.checked) : ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <h2>Specifications</h2>
        <p>Data from <a href="https://github.com/buildcores/buildcores-open-db" target="_blank" rel="noopener noreferrer">BuildCores OpenDB</a>, licensed under <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0</a>. Changed here: limited to recent parts, simplified and combined with details read from shop titles. Parts not in OpenDB show only what their titles say. This site is for personal, non-commercial use.</p>
      </section>
      <section className="panel">
        <h2>Power supply tiers</h2>
        <p>Tiers from the <a href="https://cultists.network/" target="_blank" rel="noopener noreferrer">SPL PSU Tier List by Cultists Network</a> (revision {SPL_REVISION}), licensed under <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0</a>. Changed here: reduced to maker, series, wattages and tier; sub-tiers (such as A+ or B*) folded into their letter; discontinued and unrated units left out; supplies matched to the list by name, and given no tier when the match is not certain.</p>
      </section>
    </div>
  )
}
