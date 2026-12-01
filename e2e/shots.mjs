import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import './server.ts'
const CODE = 'A'.repeat(43), out = process.argv[2]
mkdirSync(out, { recursive: true })
const b = await chromium.launch()
for (const [w, theme] of [[1440, 'light'], [1440, 'dark'], [360, 'light']]) {
  const c = await b.newContext({ viewport: { width: w, height: w > 500 ? 900 : 740 }, colorScheme: theme, locale: 'en-IE' })
  const p = await c.newPage()
  await p.goto('http://127.0.0.1:4181/PCPartScraper/')
  await p.waitForTimeout(400)
  await p.screenshot({ path: `${out}/unlock-${w}-${theme}.png` })
  await p.getByLabel('Unlock code').fill(CODE); await p.keyboard.press('Enter')
  for (const [n, h] of [['drops', '#/'], ['cat', '#/c/gpu'], ['part', '#/p/gpu/gpu-steps']]) {
    await p.goto('http://127.0.0.1:4181/PCPartScraper/' + h); await p.waitForTimeout(1200)
    if (n === 'part' && w > 500) await p.getByRole('img', { name: /Price history/ }).hover({ position: { x: 600, y: 120 } })
    await p.screenshot({ path: `${out}/${n}-${w}-${theme}.png` })
  }
}
await b.close(); process.exit(0)
