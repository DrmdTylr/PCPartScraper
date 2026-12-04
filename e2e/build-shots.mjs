// Screenshots of a build, My builds and the cooler page (T-140, T-152): node e2e/build-shots.mjs <folder>, after the browser tests built dist-e2e.
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import './server.ts'
const SITE = 'http://127.0.0.1:4184/PCPartScraper/', out = process.argv[2]
mkdirSync(out, { recursive: true })
const b = await chromium.launch()
for (const [w, theme] of [[1440, 'light'], [1440, 'dark'], [360, 'light']]) {
  const c = await b.newContext({ viewport: { width: w, height: w > 500 ? 1000 : 800 }, colorScheme: theme, locale: 'en-IE' })
  const p = await c.newPage()
  const name = `shots${w}${theme}${Date.now() % 1e5}`
  await p.goto(SITE)
  await p.getByRole('button', { name: 'Sign up', exact: true }).first().click()
  await p.getByLabel('Username').fill(name)
  await p.getByLabel('Password', { exact: true }).fill('correct horse battery')
  await p.getByLabel('Password again').fill('correct horse battery')
  await p.locator('form').getByRole('button', { name: 'Sign up' }).click()
  await p.getByRole('button', { name: 'Menu' }).waitFor()
  await p.goto(SITE + '#/builds')
  await p.getByLabel('New build').fill('Gaming PC')
  await p.getByLabel(/Target total/).fill('500')
  await p.getByRole('button', { name: 'Start build' }).click()
  for (const [slot, part] of [['Choose a CPU cooler', 'Noctua Breeze 2'], ['Choose a memory', 'Corsair 32GB DDR5'], ['Choose a case', 'Fractal Design Shelter 0'], ['Choose a graphics card', null]]) {
    await p.getByRole('button', { name: slot, exact: true }).click()
    if (slot === 'Choose a CPU cooler') await p.getByText(/^Choosing a CPU cooler/).waitFor(), await p.screenshot({ path: `${out}/choosing-${w}-${theme}.png` })
    if (part) await p.getByRole('button', { name: `Add to Gaming PC: ${part}` }).click()
    else await p.locator('.cards .build-button.choose').first().click()
    await p.locator('.build-table').waitFor()
    await p.waitForTimeout(500)
  }
  await p.getByRole('button', { name: 'One more: Corsair 32GB DDR5' }).click()
  await p.waitForTimeout(800)
  if (w > 500) await p.getByRole('img', { name: /total by day/ }).hover({ position: { x: 900, y: 150 } })
  await p.screenshot({ path: `${out}/build-${w}-${theme}.png`, fullPage: true })
  await p.goto(SITE + '#/builds'); await p.waitForTimeout(800)
  await p.screenshot({ path: `${out}/builds-${w}-${theme}.png` })
  await p.goto(SITE + '#/c/case'); await p.waitForTimeout(800)
  await p.screenshot({ path: `${out}/cases-${w}-${theme}.png` })
}
await b.close(); process.exit(0)
