// Findings from the site review.
import { expect, test, type Page } from '@playwright/test'
import { CODE } from './demo.ts'

async function open(page: Page, hash = '#/') {
  await page.goto(hash)
  await page.getByLabel('Unlock code').fill(CODE)
  await page.getByRole('button', { name: 'Unlock' }).click()
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
}
const filters = (page: Page) => page.getByRole('region', { name: 'Filters' })

test('prices that go stale after publishing lose their drops and badges', async ({ page }) => {
  await page.clock.install({ time: Date.now() + 10 * 86_400_000 })
  await open(page)
  await page.clock.runFor(500)
  await expect(page.locator('.drops li')).toHaveCount(0)
  await expect(page.getByText(/not been published for/)).toBeVisible()
  await page.goto('#/p/gpu/gpu-steps')
  await page.clock.runFor(500)
  await expect(page.getByText('No current price in stock')).toBeVisible()
  await expect(page.locator('.badge')).toHaveCount(0)
  await page.goto('#/c/gpu?drop=30d:10')
  await page.clock.runFor(500)
  await expect(page.getByText('0 of 125 parts')).toBeVisible()
})

test('typing a range does not wipe it', async ({ page }) => {
  await open(page, '#/c/gpu')
  const from = filters(page).getByLabel('From (€)').first()
  const to = filters(page).getByLabel('To (€)').first()
  await from.pressSequentially('300')
  await to.pressSequentially('500')
  await expect(from).toHaveValue('300')
  await expect(to).toHaveValue('500')
  await expect(page).toHaveURL(/price=300-500/)
  await to.press('Backspace')
  await expect(from).toHaveValue('300')
  await expect(to).toHaveValue('50')
  await expect(page.getByText('From is more than To')).toBeVisible()
  await to.pressSequentially('0')
  await expect(page).toHaveURL(/price=300-500/)
  await filters(page).getByRole('button', { name: 'Clear all' }).click()
  await expect(from).toHaveValue('')
})

test('drops on the Ireland basis compare like with like', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'To Ireland (estimate)' }).click()
  const first = page.locator('.drops li').first()
  await expect(first).not.toContainText('No current price')
  await expect(first).toContainText('No estimate')
  await page.getByRole('button', { name: '30 days' }).click()
  const ash = page.locator('.drops li', { hasText: 'Ash Parts' })
  await expect(ash.locator('.now')).toHaveText('€559.00')
  await expect(ash).toContainText('€568.95')
})

test('the phone filter drawer keeps focus inside and closes with Escape', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await open(page, '#/c/gpu')
  const button = page.getByRole('button', { name: 'Filters', exact: true })
  await button.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => !document.activeElement || document.activeElement === document.body || !!document.activeElement.closest('dialog'))).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(button).toBeFocused()
})

test('missing files in any order are asked for a few times only', async ({ page }) => {
  await open(page, '#/status')
  let asked = 0
  await page.route(/index-.*\.bin/, async (r) => {
    asked++
    await new Promise((f) => setTimeout(f, (asked * 37) % 50))
    await r.fulfill({ status: 404, contentType: 'text/plain', body: 'no' })
  })
  await page.goto('#/')
  await expect(page.getByRole('alert')).toContainText('missing')
  await page.waitForTimeout(1500)
  expect(asked).toBeLessThanOrEqual(18)
})

test('blocked storage still shows the site', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked') } }))
  await open(page)
  await expect(page.getByRole('heading', { name: 'Biggest price drops' })).toBeVisible()
})

test('locking while a reload is pending stays locked', async ({ page }) => {
  await open(page, '#/status')
  let release = () => {}
  const held = new Promise<void>((f) => { release = f })
  await page.route(/manifest\.bin/, async (r) => { await held; await r.continue() })
  await page.route(/index-cpu\.bin/, (r) => r.fulfill({ status: 404, contentType: 'text/plain', body: 'no' }))
  await page.goto('#/c/cpu')
  await page.waitForTimeout(200)
  await page.getByRole('button', { name: 'Lock' }).click()
  await expect(page.getByLabel('Unlock code')).toBeVisible()
  release()
  await page.waitForTimeout(400)
  await expect(page.getByLabel('Unlock code')).toBeVisible()
})

test('phones can sort', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await open(page, '#/c/gpu')
  await page.getByLabel('Sort by').selectOption('-price')
  await expect(page).toHaveURL(/sort=-price/)
  expect(await page.locator('thead button:visible').count()).toBe(0)
})

test('opening a part starts at its heading, with a title', async ({ page }) => {
  await open(page, '#/c/gpu')
  await expect(page).toHaveTitle(/GPUs/)
  await page.locator('td .name').nth(40).click()
  const h1 = page.getByRole('heading', { level: 1 })
  await expect(h1).toBeFocused()
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await expect(page).toHaveTitle(/Vortex/)
  await page.goBack()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('Page 2 of 3')).toBeAttached()
  expect(await page.evaluate(() => scrollY)).toBe(0)
})

test('every page has one main heading', async ({ page }) => {
  await open(page)
  for (const hash of ['#/', '#/c/gpu', '#/p/gpu/gpu-steps', '#/p/gpu/not-there', '#/status', '#/about', '#/nope']) {
    await page.goto(hash)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
  }
})

test('clearing a range keeps its group open', async ({ page }) => {
  await open(page, '#/c/gpu?length=200-250')
  const box = filters(page).getByLabel('From (mm)')
  await expect(box).toHaveValue('200')
  await filters(page).getByLabel('To (mm)').fill('')
  await box.fill('')
  await expect(box).toBeVisible()
  await expect(box).toBeFocused()
})

test('choosing a period alone does not filter', async ({ page }) => {
  await open(page, '#/c/gpu')
  await filters(page).locator('summary', { hasText: 'Dropped by' }).click()
  await filters(page).getByLabel('Within').selectOption('30d')
  await expect(page.getByText('125 of 125 parts')).toBeVisible()
  await filters(page).getByLabel('At least (%)').fill('10')
  await expect(page).toHaveURL(/drop=30d%3A10/)
})

test('a retry after a failed first unlock is remembered', async ({ page }) => {
  let fail = true
  await page.route(/manifest\.bin/, (r) => (fail ? r.abort() : r.continue()))
  await page.goto('')
  await page.getByLabel('Unlock code').fill(CODE)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('could not be loaded')
  fail = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
})

test('moving the mouse over the graph does not flood screen readers', async ({ page }) => {
  await open(page, '#/p/gpu/gpu-steps')
  const graph = page.getByRole('img', { name: /Price history/ })
  await graph.hover({ position: { x: 300, y: 100 } })
  await expect(page.locator('.tip')).toBeVisible()
  expect(await page.locator('.tip[role=status]').count()).toBe(0)
  await graph.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.chart-box [role=status]')).toContainText('Ash Parts')
})
