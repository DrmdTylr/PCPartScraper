// Trends (T-232 to T-236), on the demo prices.
import { expect, test, type Page } from '@playwright/test'
import { CODE } from './demo.ts'

const problems: string[] = []
test.beforeEach(({ page }) => {
  problems.length = 0
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
})
test.afterEach(() => expect(problems).toEqual([]))

async function open(page: Page) {
  await page.goto('')
  await page.getByLabel('Unlock code').fill(CODE)
  await page.getByRole('button', { name: 'Unlock' }).click()
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Trends' }).click()
  await expect(page.getByRole('heading', { name: 'Trends', level: 1 })).toBeVisible()
}

test('Trends: cards lead to their sections, FAQs open, and the region switch picks the charts (T-233, T-234)', async ({ page }) => {
  await open(page)
  for (const card of ['CPU Price Trends', 'GPU Price Trends', 'Memory Price Trends', 'Storage Price Trends']) await expect(page.getByText(card)).toBeVisible()
  await page.getByText('What do the charts show?').click()
  await expect(page.getByText('The line is the average price each day.')).toBeVisible()

  // The whole card is the button, its foot the groups and products charted (T-373).
  const card = page.getByRole('button', { name: /GPU Price Trends/ })
  await expect(card).toContainText(/\d+ groups? · \d+ products?/)
  await card.click()
  const gpu = page.getByRole('region', { name: 'GPU Trends' })
  await expect(gpu.getByRole('heading', { name: 'GPU Trends' })).toBeFocused()
  await expect(gpu.getByRole('heading', { name: 'Chart Index' })).toBeVisible()
  const charts = gpu.locator('.trend-chart')
  await expect(charts).toHaveCount(4)
  await expect(charts.first()).toContainText('History through')
  await expect(charts.first()).toContainText(/UTC/)

  // All is shown first (T-378): every region merged, in euro.
  await expect(gpu.locator('.trend-chart svg[role="img"]').first()).toHaveAttribute('aria-label', /on the last day an average of €/)
  await expect(gpu.locator('.trend-chart text').filter({ hasText: '£' })).toHaveCount(0)
  // UK charts are in pounds; Germany and Ireland in euro. A group with no shop in the region says so.
  await page.getByRole('button', { name: 'UK', exact: true }).click()
  await expect(gpu.locator('.trend-chart text').filter({ hasText: '£' }).first()).toBeVisible()
  // Groups with no parts in the region come last (T-325).
  await gpu.getByRole('navigation', { name: 'Chart Index: GPU Trends' }).getByRole('button').last().click()
  await expect(gpu.getByText('No prices in UK for this group yet.').first()).toBeVisible()
  await gpu.getByRole('navigation', { name: 'Chart Index: GPU Trends' }).getByRole('button').first().click()
  await page.getByRole('button', { name: 'Germany', exact: true }).click()
  await expect(gpu.locator('.trend-chart text').filter({ hasText: '€' }).first()).toBeVisible()
  await expect(gpu.locator('.trend-chart svg[role="img"]').first()).toHaveAttribute('aria-label', /on the last day an average of €/)
  // All (T-321): every region merged, in euro. A card keeps its size whether or not it has prices (T-323).
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await expect(gpu.locator('.trend-chart svg[role="img"]').first()).toHaveAttribute('aria-label', /on the last day an average of €/)
  await expect(gpu.locator('.trend-chart text').filter({ hasText: '£' })).toHaveCount(0)
  await page.getByRole('button', { name: 'UK', exact: true }).click()
  const heights = () => charts.evaluateAll((els) => els.map((e) => (e as HTMLElement).offsetHeight))
  const full = await heights()
  await gpu.getByRole('navigation', { name: 'Chart Index: GPU Trends' }).getByRole('button').last().click()
  await expect(gpu.getByText('No prices in UK for this group yet.').first()).toBeVisible()
  expect(new Set([...full, ...await heights()]).size).toBe(1)
  await page.getByRole('button', { name: 'Germany', exact: true }).click()
  await page.screenshot({ path: 'test-results/shots/trends-light.png', fullPage: true })
  await page.locator('.shell-head').getByRole('switch', { name: 'Dark mode' }).click()
  await page.screenshot({ path: 'test-results/shots/trends-dark.png', fullPage: true })
})

test('Trends: the chart index, round arrow, expand and collapse, and View Products (T-235, T-236)', async ({ page }) => {
  await open(page)
  const gpu = page.getByRole('region', { name: 'GPU Trends' })
  const index = gpu.getByRole('navigation', { name: 'Chart Index: GPU Trends' }).getByRole('button')
  await expect(gpu.locator('.trend-chart').first()).toBeVisible()
  const count = await index.count()
  expect(count).toBeGreaterThan(4)
  const titles = () => gpu.locator('.trend-chart h3').allTextContents()
  const first = await titles()
  expect(first).toEqual((await index.allTextContents()).slice(0, 4))
  // Most parts first (T-325); only the top-left chart's group is marked (T-326); the index is as tall as the charts (T-327).
  const parts = (await gpu.locator('.trend-chart-foot').allTextContents()).map((t) => Number(/(\d+) parts?/.exec(t)?.[1] ?? 0))
  expect(parts).toEqual([...parts].sort((x, y) => y - x))
  await expect(gpu.locator('.trend-index [aria-pressed="true"]')).toHaveCount(1)
  await expect(index.first()).toHaveAttribute('aria-pressed', 'true')
  const box = (sel: string) => gpu.locator(sel).evaluate((e) => { const h = e as HTMLElement; return { x: h.offsetLeft, w: h.offsetWidth, h: h.offsetHeight } })
  expect(Math.abs((await box('.trend-index')).h - (await box('.trend-row')).h)).toBeLessThan(2)

  // The right arrow shows the next 4; then a left arrow goes back, and the first page has no left arrow (T-280).
  await expect(gpu.getByRole('button', { name: /^Show the previous/ })).toHaveCount(0)
  await gpu.getByRole('button', { name: /^Show the next \d+ charts$/ }).click()
  await expect.poll(titles).toEqual((await index.allTextContents()).slice(4, 8))
  // The back arrow is left of the Chart Index (T-328).
  const back = await box('.round-arrow.back')
  expect(back.x + back.w).toBeLessThanOrEqual((await box('.trend-index')).x)
  await gpu.getByRole('button', { name: 'Show the previous 4 charts' }).click()
  await expect.poll(titles).toEqual((await index.allTextContents()).slice(0, 4))
  await expect(gpu.getByRole('button', { name: /^Show the previous/ })).toHaveCount(0)
  // The last page has no right arrow, and its arrow is where a full page has it: layout places, as the charts may still be scaling in.
  const top = (name: RegExp) => gpu.getByRole('button', { name }).evaluate((b) => (b as HTMLElement).offsetTop)
  const full = await top(/^Show the next/)
  await index.last().click()
  await expect(gpu.getByRole('button', { name: /^Show the next/ })).toHaveCount(0)
  expect(await top(/^Show the previous/)).toBe(full)

  // A click in the index shows that group's chart.
  const last = (await index.allTextContents()).at(-1)!
  await index.last().click()
  await expect(gpu.locator('.trend-chart h3', { hasText: last })).toBeVisible()
  await expect(index.last()).toHaveAttribute('aria-pressed', 'true')

  // Shown larger, the chart opens in a pop-up wider than it is on the page (T-419); Close shuts it.
  const small = (await gpu.locator('.trend-chart', { hasText: last }).boundingBox())!
  await gpu.getByRole('button', { name: `Show larger: ${last}` }).click()
  const big = page.getByRole('dialog', { name: `${last}, larger` })
  await expect(big.locator('.trend-chart svg')).toBeVisible()
  expect((await big.locator('.trend-chart').boundingBox())!.width).toBeGreaterThan(small.width * 1.5)
  await big.getByRole('button', { name: 'Close' }).click()
  await expect(big).toHaveCount(0)

  // The index's search keeps only the groups whose name has every word (T-418).
  await gpu.getByLabel('Search the charts: GPU Trends').fill(last)
  await expect(index).toHaveCount(1)
  await expect(index.first()).toHaveText(last)
  await gpu.getByLabel('Search the charts: GPU Trends').fill('')
  await expect(index).toHaveCount(count)

  // View Products is the GPU page filtered to that chip.
  await gpu.locator('.trend-chart', { hasText: last }).getByRole('link', { name: 'View Products →' }).click()
  await expect(page.getByRole('heading', { name: 'GPUs', level: 1 })).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`chipset=${encodeURIComponent(last).replace(/%20/g, '(%20|\\+)')}`))
  const cards = page.locator('.cards .card')
  await expect(cards.first()).toBeVisible()
})
