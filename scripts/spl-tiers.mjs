// Refreshes src/shared/spl-tiers.json from SPL's PSU Tier List (https://psutierlist.org/), tab "Main List (Proper Ratings Only)".
// The sheet states no licence. Run by hand when a new version comes out: node scripts/spl-tiers.mjs
// Only brand, series, wattages and tier are kept; tier is the letter (A+ and B- become A and B), raw keeps the sub-tier for the badge.
// The plain CSV export needs a Google sign-in; the gviz CSV endpoint does not.
import { writeFileSync } from 'node:fs'

const SHEET = '1akCHL7Vhzk_EhrpIGkz8zTEvYfLDcaSpZRB6Xt6JWkc'
const UNITS = '1078495601' // "Main List (Proper Ratings Only)"; the Full List adds speculative ratings
const CHANGELOG = '954805662'
const csvUrl = (gid) => `https://docs.google.com/spreadsheets/d/${SHEET}/gviz/tq?tqx=out:csv&gid=${gid}`

/** RFC 4180: quoted fields may hold commas, quotes and line breaks. */
function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++ } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += c
  }
  if (field || row.length) { row.push(field); rows.push(row) }
  return rows
}

const get = async (gid) => {
  const res = await fetch(csvUrl(gid), { headers: { 'user-agent': 'PCPartPriceTracker/0.1 (+https://github.com/DrmdTylr/PCPartScraper)' } })
  if (!res.ok) throw new Error(`HTTP ${res.status} for tab ${gid}`)
  return res.text()
}

const clean = (s) => s.replace(/\s+/g, ' ').trim()
// The changelog's first line: "Version 3.0 - 12/1/26".
const revision = (await get(CHANGELOG)).match(/version\s+([0-9][0-9.]*[a-z]?)\s*-\s*([0-9/]+)/i)
const rows = parseCsv(await get(UNITS)).slice(1)
const units = []
let brand = ''
let lineup = ''
let sub = ''
let sub2 = ''
for (const r of rows) {
  // Each column holds its value until the next row that sets it, within the column to its left.
  if (r[0]) { brand = clean(r[0]); lineup = ''; sub = ''; sub2 = '' }
  if (r[1]) { lineup = clean(r[1]); sub = ''; sub2 = '' }
  if (r[2]) { sub = clean(r[2]); sub2 = '' }
  if (r[3]) sub2 = clean(r[3])
  const tier = clean(r[5] ?? '').match(/^([A-F])/)?.[1]
  // "All PSUs" rows rate a whole maker and name no series a title could carry.
  if (!brand || !lineup || !tier || /^all psus$/i.test(lineup)) continue
  // "FSP (Fortron/Sparkle)", "Antec/Atom": each name the maker goes by.
  const brands = [brand, ...brand.split(/[()/]/).map(clean)].filter((b, i, all) => b && all.indexOf(b) === i)
  units.push({ brand, brands, lineup, sub, sub2, watts: clean(r[4] ?? ''), tier, raw: clean(r[5]) })
}
const out = {
  source: "SPL's PSU Tier List (https://psutierlist.org/), tab \"Main List (Proper Ratings Only)\"",
  licence: 'None stated in the sheet',
  changes: 'Reduced to brand, series, wattages and tier; tier is the letter, raw keeps the sub-tier; whole-maker ("All PSUs") rows left out.',
  revision: revision ? `${revision[1]} (${revision[2]})` : 'unknown',
  fetched: new Date().toISOString().slice(0, 10),
  units,
}
writeFileSync(new URL('../src/shared/spl-tiers.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`)
console.log(`${units.length} rated units, revision ${out.revision}`)
