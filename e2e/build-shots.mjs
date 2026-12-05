// Screenshots of a build, All Builds, My Builds and the cooler page (T-140, T-152, T-165): node e2e/build-shots.mjs <folder>, after the browser tests built dist-e2e.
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
  await p.goto(SITE + '#/builds/mine')
  await p.getByRole('button', { name: 'New build' }).click()
  await p.getByLabel('Name').fill('Gaming PC')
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
  // A picture, as a photo of the build would be, and shared to All Builds.
  const png = await p.evaluate(async (hue) => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 700
    const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 900, 700)
    g.addColorStop(0, `hsl(${hue} 80% 35%)`); g.addColorStop(1, `hsl(${hue + 60} 80% 12%)`)
    x.fillStyle = g; x.fillRect(0, 0, 900, 700)
    for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(720, 170 + i * 190, 70, 0, 7); x.lineWidth = 14; x.strokeStyle = `hsl(${hue + 30} 100% 65%)`; x.stroke() }
    const b = await new Promise((done) => c.toBlob(done, 'image/png'))
    return [...new Uint8Array(await b.arrayBuffer())]
  }, theme === 'dark' ? 280 : w > 500 ? 190 : 0)
  await p.locator('#build-picture').setInputFiles({ name: 'build.png', mimeType: 'image/png', buffer: Buffer.from(png) })
  await p.getByRole('button', { name: 'Change picture' }).waitFor()
  await p.getByLabel('Show in All Builds').check()
  await p.waitForTimeout(500)
  if (w > 500) await p.getByRole('img', { name: /total by day/ }).hover({ position: { x: 900, y: 150 } })
  await p.screenshot({ path: `${out}/build-${w}-${theme}.png`, fullPage: true })
  await p.goto(SITE + '#/builds'); await p.waitForTimeout(1200)
  await p.screenshot({ path: `${out}/builds-${w}-${theme}.png` })
  await p.goto(SITE + '#/builds/mine'); await p.waitForTimeout(1200)
  await p.screenshot({ path: `${out}/mybuilds-${w}-${theme}.png` })
  await p.goto(SITE + '#/c/case'); await p.waitForTimeout(800)
  await p.screenshot({ path: `${out}/cases-${w}-${theme}.png` })
}
await b.close(); process.exit(0)
