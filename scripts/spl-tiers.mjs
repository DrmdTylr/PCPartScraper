// Refreshes src/shared/spl-tiers.json from the SPL PSU Tier List (Cultists Network), licensed CC BY-NC-SA 4.0.
// Run by hand when a new revision comes out: node scripts/spl-tiers.mjs
// Only brand, series, wattages and tier are kept; tiers are folded to their letter (A+ and A* become A).
import { writeFileSync } from 'node:fs'

const SHEET = '1eL0893Ramlwk6E3s3uSvH1_juom7SMG5SCNzP2Uov8w'
const UNITS = '1529225916' // "Units Index" tab
const CHANGELOG = '954805662'
const csvUrl = (gid) => `https://docs.google.com/spreadsheets/d/${SHEET}/export?format=csv&gid=${gid}`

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
const revision = (await get(CHANGELOG)).match(/revision\s+([0-9][0-9.]*[a-z]?)\s*\(([^)]*)\)/i)
const rows = parseCsv(await get(UNITS)).slice(3)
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
  const tier = clean(r[6] ?? '').match(/^([A-F])/)?.[1]
  // X is a discontinued unit, N not rated: neither gets a tier here.
  if (!brand || !lineup || !tier) continue
  units.push({ brand, lineup, sub, sub2, watts: clean(r[7] ?? ''), tier, raw: clean(r[6]) })
}
const out = {
  source: 'SPL PSU Tier List, Cultists Network (https://cultists.network/), sheet "PSU tier list sources & info", tab "Units Index"',
  licence: 'CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/)',
  changes: 'Reduced to brand, series, wattages and tier; sub-tiers folded to their letter; discontinued (X) and unrated (N) units left out.',
  revision: revision ? `${revision[1]} (${revision[2]})` : 'unknown',
  fetched: new Date().toISOString().slice(0, 10),
  units,
}
writeFileSync(new URL('../src/shared/spl-tiers.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`)
console.log(`${units.length} rated units, revision ${out.revision}`)
