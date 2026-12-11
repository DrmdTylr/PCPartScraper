// Full-page screenshots of every page at phone width (T-429): node e2e/phone-shots.mjs <folder> [width], after the
// browser tests (or e2e/demo.ts) built dist-e2e. Signs up on the accounts build, makes a build, then visits each page.
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import './server.ts'
const SITE = 'http://127.0.0.1:4184/PCPartScraper/', out = process.argv[2], w = Number(process.argv[3] ?? 390)
mkdirSync(out, { recursive: true })
const b = await chromium.launch()
const c = await b.newContext({ viewport: { width: w, height: 844 }, colorScheme: 'light', locale: 'en-IE', hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
const p = await c.newPage()
const shot = (name, full = true) => p.screenshot({ path: `${out}/${name}.png`, fullPage: full })
await p.goto(SITE)
await p.waitForTimeout(400)
await shot('login', false)
await p.getByRole('button', { name: 'Sign up', exact: true }).first().click()
await shot('signup', false)
await p.getByLabel('Username').fill(`phone${Date.now() % 1e6}`)
await p.getByLabel('Password', { exact: true }).fill('correct horse battery')
await p.getByLabel('Password again').fill('correct horse battery')
await p.locator('form').getByRole('button', { name: 'Sign up' }).click()
await p.getByRole('button', { name: 'Menu' }).waitFor()
const pages = [['home', '#/'], ['hub', '#/hub'], ['builds', '#/builds'], ['trends', '#/trends'], ['bench', '#/benchmarks'],
  ['compare-kinds', '#/compare'], ['compare', '#/compare/gpu?ids=gpu-steps,gpu-long'], ['drops', '#/drops'], ['category', '#/c/gpu'],
  ['part', '#/p/gpu/gpu-steps'], ['builder', '#/builder'], ['build-new', '#/b/new'], ['status', '#/status'], ['about', '#/about']]
for (const [name, hash] of pages) {
  await p.goto(SITE + hash)
  await p.waitForTimeout(1500)
  await shot(name)
}
await p.goto(SITE + '#/')
await p.waitForTimeout(500)
await p.getByRole('button', { name: 'Menu' }).click()
await p.waitForTimeout(400)
await shot('menu', false)
await p.keyboard.press('Escape')
const settings = p.getByRole('button', { name: 'Settings' })
if (await settings.count()) { await settings.first().click(); await p.waitForTimeout(400); await shot('settings', false); await p.keyboard.press('Escape') }
await p.goto(SITE + '#/c/gpu')
await p.waitForTimeout(1200)
const filters = p.getByRole('button', { name: /^Filters/ })
if (await filters.count()) { await filters.first().click(); await p.waitForTimeout(400); await shot('filters', false) }
// A build with parts, and the benchmark preview as a page (T-431).
await p.goto(SITE + '#/b/new')
await p.waitForTimeout(800)
for (const slot of ['Choose a CPU', 'Choose Memory', 'Choose a Case']) {
  await p.locator('.build-table').getByRole('button', { name: slot, exact: true }).click()
  await p.getByRole('button', { name: /, add to the build$/ }).first().click()
  await p.waitForTimeout(900)
}
await shot('build-parts')
await p.goto(SITE + '#/benchmarks')
await p.locator('.bench button.bench-name').first().click()
await p.waitForTimeout(1000)
await shot('bench-preview')
await b.close(); process.exit(0)
