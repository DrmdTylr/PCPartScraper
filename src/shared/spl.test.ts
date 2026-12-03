import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { plainText } from './filters.ts'
import { SPL, splTier } from './spl.ts'

const tier = (brand: string, title: string, watts: number | null) => splTier(brand, [plainText(title)], watts)

test('spl: series written with the wattage inside ("RM-x" is RM850x), wattage limits and grades', () => {
  assert.equal(tier('Corsair', 'Corsair RM850x 850W 80 Plus Gold Fully Modular', 850), 'A')
  // RM-e rows are split by "Gen 1" and "Gen 2", which titles rarely name.
  assert.equal(tier('Corsair', 'Corsair RM1000e 1000W ATX 3.1', 1000), 'B')
  // Plain "RM" (RM850) is its own, lower series.
  assert.equal(tier('Corsair', 'Corsair RM850 850W 80 Plus Gold', 850), 'B')
  // The 1200W Strix Platinum has its own, lower row.
  assert.equal(tier('ASUS', 'ASUS ROG Strix 1200W Platinum', 1200), 'B')
  assert.equal(tier('ASUS', 'ASUS ROG Strix 1000W Platinum', 1000), 'A')
  assert.equal(tier('ASUS', 'ASUS ROG Loki SFX-L 1000W Platinum', 1000), 'A')
})

test('spl: makers the filters name differently from the sheet', () => {
  assert.equal(tier('1STPLAYER', '1st Player ACK Silver 750W', 750), 'C')
  assert.equal(tier('FSP Group', 'FSP Hydro G Pro 850W', 850), 'A')
})

test('spl: no tier when unsure, never a guess', () => {
  // A grade the row does not have, or a generation it does not name, is a different unit.
  assert.equal(tier('ASUS', 'ASUS ROG Loki SFX-L 1200W Titanium', 1200), null)
  assert.equal(tier('Antec', 'Antec NeoECO Gold 750W', 750), null) // "Modular" (B) or "Modular ATX 3.0" (A)?
  assert.equal(tier('Seasonic', 'Seasonic Core GX-850-V2 850W', 850), null)
  assert.equal(tier('Corsair', 'Corsair Unknown Series 850W', 850), null)
  assert.equal(tier('Nobody', 'Nobody RM850x', 850), null)
  assert.equal(splTier(null, ['corsair rm850x'], 850), null)
})

test('spl: the About page names the revision in the table', () => {
  const about = readFileSync(new URL('../web/pages/About.tsx', import.meta.url), 'utf8')
  assert.match(about, new RegExp(`SPL_REVISION = '${SPL.revision.replace('.', '\\.')}'`))
})
