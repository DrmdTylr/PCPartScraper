import type { PageProps } from '../App.tsx'
import { Title } from '../components/Title.tsx'

/** Kept in step with src/shared/spl-tiers.json by hand when the list is refreshed (scripts/spl-tiers.mjs). */
const SPL_REVISION = '3.0'

export function About(_: PageProps) {
  return (
    <div className="stack">
      <Title>About these prices</Title>
      <section className="panel">
        <h2>Prices and drops</h2>
        <p>Each shop price is the one shown on its listing page, including its own VAT, converted to euro at the European Central Bank rate for the day. Check the shop before you buy.</p>
        <p>A drop compares one shop's listing with itself, in the shop's own currency, so exchange rates and new shops cannot create one. It must be at least 5 in that currency, more than 5% for the drops page, and in stock before and after. The percentage is the smaller of the fall since the period began and the fall from the usual price over 30 days, so a price raised and then cut does not count.</p>
        <p>"Lowest since tracking began" needs 30 days of history here. It does not mean the lowest the part has ever been.</p>
      </section>
      <section className="panel">
        <h2>Specifications</h2>
        <p>Data from <a href="https://github.com/buildcores/buildcores-open-db" target="_blank" rel="noopener noreferrer">BuildCores OpenDB</a>, licensed under <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0</a>. Changed here: limited to recent parts, simplified and combined with details read from shop titles. Parts not in OpenDB show only what their titles say. This site is for personal, non-commercial use.</p>
      </section>
      <section className="panel">
        <h2>Power supply tiers</h2>
        <p>Tiers from <a href="https://psutierlist.org/" target="_blank" rel="noopener noreferrer">SPL's PSU Tier List</a> (version {SPL_REVISION}), main list only, without its limited-confidence ratings. Changed here: reduced to maker, series, wattages and tier; sub-tiers (such as A+ or B-) shown on the part but filtered by their letter; supplies matched to the list by name, and given no tier when the match is not certain.</p>
      </section>
    </div>
  )
}
