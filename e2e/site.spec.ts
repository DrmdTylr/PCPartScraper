import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { CODE, demoProducts, OTHER_CODE, root, writeData } from './demo.ts'

const problems: string[] = []
test.beforeEach(({ page }) => {
  problems.length = 0
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !/404/.test(m.text())) problems.push(m.text())
  })
  page.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1') && !/^(data|blob):/.test(r.url())) problems.push(`outside request ${r.url()}`)
  })
})
test.afterEach(() => expect(problems).toEqual([]))

async function open(page: Page, hash = '#/', base = '') {
  await page.goto(`${base}${hash}`)
  await page.getByLabel('Unlock code').fill(CODE)
  await page.getByRole('button', { name: 'Unlock' }).click()
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible()
}

test('unlock: bad, wrong and right codes, remembered', async ({ page }) => {
  await page.goto('')
  await page.getByLabel('Unlock code').fill('short')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('not an unlock code')
  await page.getByLabel('Unlock code').fill(OTHER_CODE)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('does not open')
  await page.getByLabel('Unlock code').fill(` ${CODE} `)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Welcome To PartCatcher', level: 1 })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Welcome To PartCatcher', level: 1 })).toBeVisible()
})

test('drops: periods and order, laid out as the wireframe (T-249)', async ({ page }) => {
  await open(page, '#/drops')
  await expect(page.getByRole('heading', { name: 'Biggest Price Drops', level: 1 })).toBeVisible()
  const items = page.locator('.drops tbody tr')
  await expect(items.first()).toContainText('Down 12%')
  await expect(items.first().locator('.drop-image')).toBeVisible()
  // The shop as its web address, and a small price line under Trend.
  await expect(items.first().locator('td').nth(1)).toContainText(/\.example/)
  await expect(items.first().locator('.drop-trend svg')).toBeVisible()
  const filters = page.getByRole('region', { name: 'Filters' })
  const period = page.getByRole('group', { name: 'Period' })
  for (const p of ['24Hr', '7 Days', '30 Days', '90 Days', 'All Time']) await expect(period.getByRole('button', { name: p })).toBeVisible()
  await expect(period.getByRole('button', { name: '7 Days' })).toHaveAttribute('aria-pressed', 'true')
  // The table took three quarters of the window (T-287), less a quarter of the Part column (T-299).
  const box = (await page.locator('.drops').boundingBox())!
  expect(Math.abs(box.width - page.viewportSize()!.width * 0.68)).toBeLessThan(25)
  await period.getByRole('button', { name: '90 Days' }).click()
  const pct = (await page.locator('.drops .fall').allTextContents()).map((t) => Number(t.match(/[\d.]+/)![0]))
  expect(pct).toEqual([...pct].sort((a, b) => b - a))
  await period.getByRole('button', { name: 'All Time' }).click()
  await expect(items.first()).toContainText('Down')
  // Shop, Country and Part narrow the table.
  await filters.getByRole('group', { name: 'Part' }).getByLabel('GPU').check()
  await expect(items.first()).toBeVisible()
  await filters.getByRole('group', { name: 'Country' }).getByLabel('UK').check()
  for (const shop of await page.locator('.drops tbody tr td:nth-child(2) > div:first-child').allTextContents()) expect(shop).toBe('Oak.example')
  await filters.getByRole('group', { name: 'Shop' }).getByLabel('Ash.example').check()
  await expect(page.getByText(/^Nothing has dropped since tracking began with these filters$/)).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/drops-light.png', fullPage: true })
  await filters.getByRole('button', { name: 'Clear all' }).click()
  await period.getByRole('button', { name: '24Hr' }).click()
  await expect(page.getByText('Nothing has dropped in the last 24 hours')).toBeVisible()
})

test('drops: any column sorts the table, and again the other way', async ({ page }) => {
  await open(page, '#/drops')
  await page.getByRole('button', { name: '90 Days' }).click()
  const prices = async () => (await page.locator('.drops tbody .now .price').allTextContents()).map((t) => Number(t.replace(/[^\d.]/g, '')))
  // Anywhere in the heading cell sorts, not only on its word.
  const now = page.getByRole('columnheader', { name: /Now/ })
  await now.click({ position: { x: (await now.boundingBox())!.width - 4, y: 4 } })
  await expect(now).toHaveAttribute('aria-sort', 'descending')
  const down = await prices()
  expect(down).toEqual([...down].sort((a, b) => b - a))
  await page.getByRole('button', { name: /Now/ }).click()
  const up = await prices()
  expect(up).toEqual([...up].sort((a, b) => a - b))
  await page.getByRole('button', { name: 'Part', exact: true }).click()
  const names = await page.locator('.drops tbody .name').allTextContents()
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
})

test('a part opens as a pop-up over its list, and Back returns to the list as it was', async ({ page }) => {
  await open(page, '#/c/gpu')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('Page 2 of 3')).toBeVisible()
  await page.locator('.card .name').first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { level: 1 })).toBeVisible()
  await dialog.getByRole('button', { name: 'Back to GPUs' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Page 2 of 3')).toBeVisible()
  await page.locator('.card .name').first().click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('drops: says so when there is not enough history yet', async ({ page }) => {
  await open(page, '#/drops', 'http://127.0.0.1:4183/PCPartScraper/')
  await page.getByRole('button', { name: '30 Days' }).click()
  await expect(page.getByText('Not enough history for 30 days yet')).toBeVisible()
})

test('filters: choose, share, go back, clear', async ({ page }) => {
  await open(page, '#/c/gpu')
  await expect(page.getByText('125 of 125 parts')).toBeVisible()
  const filters = page.getByRole('region', { name: 'Filters' })
  await filters.getByRole('button', { name: 'Zotac', exact: true }).click()
  await expect(page).toHaveURL(/brand=Zotac/)
  await expect(page.getByText('42 of 125 parts')).toBeVisible()
  await filters.getByRole('slider', { name: 'Lowest price' }).fill('500')
  await expect(page.getByText('42 of 125 parts')).toBeHidden()
  const url = page.url()
  const count = await page.getByText(/of 125 parts/).textContent()
  await page.goto('about:blank')
  await page.goto(url)
  await expect(page.getByText(count!)).toBeVisible()
  await filters.getByRole('button', { name: 'Clear all' }).click()
  await expect(page.getByText('125 of 125 parts')).toBeVisible()
  await page.goBack()
  await expect(page.getByText(count!)).toBeVisible()
})

test('a value typed under a slider applies on Enter, stays inside the track, and Escape drops it (T-397)', async ({ page }) => {
  await open(page, '#/c/gpu')
  const filters = page.getByRole('region', { name: 'Filters' })
  const low = filters.getByRole('textbox', { name: /^Lowest price,/ })
  const high = filters.getByRole('textbox', { name: /^Highest price,/ })
  await low.fill('500')
  await low.press('Enter')
  await expect(page).toHaveURL(/price=500-/)
  await expect(low).toHaveValue('500.00')
  await expect(filters.getByRole('slider', { name: 'Lowest price' })).toHaveAttribute('aria-valuetext', '€500.00')
  // Escape leaves the limit as it was.
  await high.fill('600')
  await high.press('Escape')
  await expect(page).toHaveURL(/price=500-/)
  await expect(page).not.toHaveURL(/price=500-600/)
  // A highest limit below the lowest is held at the lowest.
  await high.fill('100')
  await high.press('Enter')
  await expect(page).toHaveURL(/price=500-500/)
})

test('filters: nothing found, and nonsense in a link', async ({ page }) => {
  await open(page, '#/c/gpu?brand=Nope&vram=x&drop=9d:1&sort=__proto__')
  await expect(page.getByText('125 of 125 parts')).toBeVisible()
  await page.getByLabel('Search GPUs').fill('zzzz')
  await expect(page.getByText('No parts match these filters')).toBeVisible()
  await page.getByRole('button', { name: 'Clear all filters' }).click()
  await expect(page.getByText('125 of 125 parts')).toBeVisible()
})

test('choices and the in stock button show what is chosen; show all lists every option', async ({ page }) => {
  await open(page, '#/c/gpu')
  const filters = page.getByRole('region', { name: 'Filters' })
  const stock = filters.getByRole('button', { name: 'In stock' })
  await stock.click()
  await expect(stock).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(/stock=1/)
  await filters.getByRole('button', { name: 'About Manufacturer' }).click()
  await expect(filters.getByRole('note')).toBeVisible()
  await filters.getByRole('button', { name: 'Hide Manufacturer' }).click()
  await expect(filters.getByRole('button', { name: 'Zotac', exact: true })).toBeHidden()
  await filters.getByRole('button', { name: 'Collapse all' }).click()
  await expect(filters.getByRole('button', { name: 'Expand all' })).toBeVisible()
})

test('sort, pages and price per unit', async ({ page }) => {
  await open(page, '#/c/gpu')
  await page.getByLabel('Sort by').selectOption('-price')
  await expect(page).toHaveURL(/sort=-price/)
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('Page 2 of 3')).toBeVisible()
  await page.goto('#/c/ram')
  await expect(page.getByRole('listitem').filter({ hasText: 'Corsair 16GB' })).toContainText('€5.63')
})

test('stale and sold out parts say so', async ({ page }) => {
  await open(page, '#/c/gpu?q=zotac s')
  await expect(page.getByRole('listitem').filter({ hasText: 'Stale Card' })).toContainText('Last seen')
  await expect(page.getByRole('listitem').filter({ hasText: 'Sold Out' })).toContainText('Out of stock')
  await page.goto('#/p/gpu/gpu-stale')
  await expect(page.getByText('No current price in stock')).toBeVisible()
})

test('product information shows the variant, EANs and UPCs, one code a line', async ({ page }) => {
  await open(page, '#/p/gpu/gpu-steps')
  const info = page.locator('details', { hasText: 'Product information' })
  await expect(info.locator('div', { hasText: 'Variant' }).locator('dd')).toHaveText('Workstation Edition')
  await expect(info.locator('div', { hasText: 'EAN' }).locator('dd')).toHaveText('5056636425774')
  const upc = info.locator('div', { hasText: 'UPC' }).locator('dd')
  await expect(upc).toHaveText('810152850206\n810152850213')
  expect((await upc.boundingBox())!.height).toBeGreaterThan(30)
})

test('graph: ranges, pointer, keyboard and table', async ({ page }) => {
  await open(page, '#/p/gpu/gpu-steps')
  const graph = page.getByRole('img', { name: /Price history/ })
  await expect(graph.locator('.series')).toHaveCount(3)
  await graph.hover({ position: { x: 300, y: 100 } })
  await expect(page.locator('.tip')).toContainText('Elm Hardware')
  // The tip sits just above the pointer, centred on it (T-389).
  const g = (await graph.boundingBox())!
  const tip = (await page.locator('.tip').boundingBox())!
  expect(tip.y + tip.height).toBeLessThanOrEqual(g.y + 100)
  expect(tip.y + tip.height).toBeGreaterThan(g.y + 100 - 30)
  expect(Math.abs(tip.x + tip.width / 2 - (g.x + 300))).toBeLessThan(2)
  await page.mouse.move(0, 0)
  await graph.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.tip')).toContainText('Ash Parts')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '7 days' }).click()
  await page.getByRole('button', { name: 'Show table' }).click()
  await expect(page.getByRole('cell', { name: '€449.00' }).first()).toBeVisible()
})

test('a part that no longer exists, and unknown pages', async ({ page }) => {
  await open(page, '#/p/gpu/gone-forever')
  await expect(page.getByText('no longer listed')).toBeVisible()
  await page.goto('#/nope')
  await expect(page.getByText('no page at this address')).toBeVisible()
})

test('names are text and bad links are not links', async ({ page }) => {
  await open(page, '#/p/gpu/gpu-evil')
  await expect(page.getByRole('dialog').getByRole('heading', { level: 1 })).toContainText('<img src=x')
  expect(await page.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined()
  expect(await page.locator('a[href^="javascript"]').count()).toBe(0)
})

test('status and about', async ({ page }) => {
  await open(page, '#/status')
  await expect(page.getByText('The shop refused (HTTP 403)')).toBeVisible()
  await page.getByRole('link', { name: 'About these prices' }).click()
  // OpenDB's licence; the tier sheet states none (T-061).
  await expect(page.getByText('CC BY-NC-SA 4.0')).toHaveCount(1)
  await expect(page.getByText(/SPL's PSU Tier List/)).toBeVisible()
})

test('theme follows the choice, from the switch at the top right (T-243)', async ({ page }) => {
  await open(page)
  await expect(page.locator('.shell-head').getByRole('switch', { name: 'Dark mode' })).toHaveAttribute('aria-checked', 'false')
  await page.getByRole('switch', { name: 'Dark mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('the menu opens from the left, leads to a category and closes', async ({ page }) => {
  await open(page)
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden()
  await page.getByRole('button', { name: 'Menu' }).click()
  const nav = page.getByRole('navigation', { name: 'Main' })
  await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
  await expect(nav.getByRole('heading', { name: 'Parts' })).toBeVisible()
  await expect.poll(async () => (await page.getByRole('dialog', { name: 'Menu' }).boundingBox())?.x).toBe(0)
  for (const group of ['Price Tracking', 'Parts', 'Builds', 'Useful Tools']) await expect(nav.getByRole('heading', { name: group })).toBeVisible()
  // Without an account there is no My Hub (T-230), and no My Lists or Create a Build.
  await expect(nav.getByRole('link', { name: 'My Hub' })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'My Lists' })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'Trends' })).toBeVisible()
  await nav.getByRole('link', { name: 'GPU', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'GPUs', level: 1 })).toBeVisible()
  await expect(nav).toBeHidden()
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(nav.getByRole('link', { name: 'GPU', exact: true })).toHaveAttribute('aria-current', 'page')
  await page.keyboard.press('Escape')
  await expect(nav).toBeHidden()
})

test('a swipe from left to right opens the menu and one back closes it; a short one or one on a scrolled table does not (T-401, T-402)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '#/benchmarks')
  const swipe = (selector: string, dx: number) => page.evaluate(([selector, dx]) => {
    const target = document.querySelector(selector as string)!
    const box = target.getBoundingClientRect()
    const x = box.left + 20, y = box.top + Math.min(40, box.height / 2)
    const touch = (cx: number) => new Touch({ identifier: 1, target, clientX: cx, clientY: y })
    target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(x)], changedTouches: [touch(x)] }))
    target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [touch(x + (dx as number))] }))
  }, [selector, dx] as const)
  const nav = page.getByRole('navigation', { name: 'Main' })
  await expect(page.locator('.bench tbody tr').first()).toBeVisible()
  await swipe('h1', 30)
  await expect(nav).toBeHidden()
  // A table scrolled sideways scrolls back first.
  await page.locator('.table-scroll.bench').evaluate((e) => { e.scrollLeft = 80 })
  await swipe('.table-scroll.bench td', 150)
  await expect(nav).toBeHidden()
  await swipe('h1', 150)
  await expect(nav).toBeVisible()
  // A swipe from right to left closes it again (T-402); a short one, or one the other way, does not.
  await swipe('.menu-drawer nav a', -30)
  await expect(nav).toBeVisible()
  await swipe('.menu-drawer nav a', 100)
  await expect(nav).toBeVisible()
  await swipe('.menu-drawer nav a', -120)
  await expect(nav).toBeHidden()
})

test('the header stays at the top when the page scrolls', async ({ page }) => {
  await open(page, '#/c/gpu')
  // One wheel turn before the parts are drawn scrolls a page too short to move (T-347): wait for them first.
  await expect(page.getByText('125 of 125 parts')).toBeVisible()
  await expect(page.locator('.cards .card').first()).toBeVisible()
  await page.mouse.wheel(0, 2000)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(500)
  expect((await page.locator('.shell-head').boundingBox())?.y).toBe(0)
  await expect(page.getByRole('switch', { name: 'Dark mode' })).toBeInViewport()
})

test('the misc page lists misc parts with their shops and reasons', async ({ page }) => {
  await open(page, '#/c/gpu')
  await page.getByRole('link', { name: 'Misc parts' }).click()
  await expect(page.getByRole('heading', { name: 'Misc parts' })).toBeVisible()
  const row = page.getByRole('row', { name: /Unknownco/ })
  await expect(row).toContainText('Elm Hardware')
  await expect(row).toContainText('Manufacturer: not on the list or not recognised')
  await row.getByRole('link').click()
  await expect(page).toHaveURL(/#\/p\/psu\/psu-misc$/)
})

for (const hash of ['#/', '#/drops', '#/c/gpu', '#/p/gpu/gpu-steps', '#/p/gpu/gpu-long', '#/status', '#/about', '#/misc', '#/compare/gpu?ids=gpu-steps,gpu-long']) {
  test(`no sideways scroll at 360px: ${hash}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await open(page, hash)
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  })
}

test('filters open as a drawer on a phone and give focus back', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await open(page, '#/c/gpu')
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  await page.getByRole('button', { name: 'In stock' }).click()
  // At the right of the drawer (T-435).
  const back = (await page.getByRole('button', { name: /^Go back to \d+ parts/ }).boundingBox())!
  const panel = (await page.getByRole('dialog', { name: 'Filters' }).boundingBox())!
  expect(panel.x + panel.width - (back.x + back.width)).toBeLessThan(40)
  await page.getByRole('button', { name: /^Go back to \d+ parts/ }).click()
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeFocused()
})

test('keyboard reaches a part from the top of the page', async ({ page }) => {
  await open(page, '#/c/gpu?q=staircase')
  await page.getByRole('link', { name: 'Sapphire Staircase' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'Sapphire Staircase' })).toBeVisible()
})

test('a publish while the page is open is picked up', async ({ page }) => {
  await open(page)
  await writeData(join(root, 'main'), CODE, demoProducts(Date.now()), Date.now())
  await page.goto('#/c/ram')
  await expect(page.getByText('6 of 6 parts')).toBeVisible()
})

test('missing files are reported, not retried for ever', async ({ page }) => {
  await open(page, '#/status')
  let asked = 0
  await page.route(/index-cpu.bin/, (r) => {
    asked++
    return r.fulfill({ status: 404, contentType: 'text/plain', body: 'no' })
  })
  await page.goto('#/c/cpu')
  await expect(page.getByRole('alert')).toContainText('missing')
  await page.waitForTimeout(500)
  expect(asked).toBeLessThan(4)
})

test('a new code after publishing asks again', async ({ page }) => {
  await open(page)
  await writeData(join(root, 'main'), OTHER_CODE, demoProducts(Date.now()), Date.now())
  try {
    await page.reload()
    await expect(page.getByRole('alert')).toContainText('newer one')
  } finally {
    await writeData(join(root, 'main'), CODE, demoProducts(Date.now()), Date.now())
  }
})

test('versions of one part are one card, with a versions list on its page', async ({ page }) => {
  await open(page, '#/c/gpu?q=staircase')
  const card = page.getByRole('listitem').filter({ hasText: 'Staircase' })
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('2 versions')
  await card.getByRole('link').first().click()
  const versions = page.getByRole('navigation', { name: /Versions/ })
  await expect(versions.getByRole('link')).toHaveCount(2)
  await versions.getByRole('link', { name: /White/ }).click()
  await expect(page.getByRole('dialog').getByRole('heading', { level: 1 })).toHaveText('Sapphire Staircase White')
  await expect(versions.getByRole('link', { name: /White/ })).toHaveAttribute('aria-current', 'page')
})

test('CPU coolers and cases have their own pages, filters and part specs (T-152)', async ({ page }) => {
  await open(page, '#/c/cooler')
  await expect(page.getByRole('heading', { name: 'CPU coolers' })).toBeVisible()
  await expect(page.locator('.cards .card')).toHaveCount(3)
  await page.getByRole('button', { name: /^Liquid/ }).first().click()
  await expect(page.locator('.cards .card')).toHaveCount(2)
  await expect(page.locator('.cards')).toContainText('Radiator size')
  await page.goto('#/c/case')
  await expect(page.getByRole('heading', { name: 'Cases' })).toBeVisible()
  await expect(page.locator('.cards .card')).toHaveCount(3)
  await page.goto('#/p/case/case-1')
  await expect(page.getByRole('heading', { name: 'Fractal Design Shelter 1' })).toBeVisible()
  await expect(page.getByRole('dialog').getByText('Max graphics card length').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByRole('link', { name: 'CPU Cooler', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Case', exact: true })).toBeVisible()
})

test('benchmarks: the wireframe layout, ranked by Overall (75% gaming, 25% work) with the top chip at 100, any column sorts, sources linked (T-175, T-248)', async ({ page }) => {
  await open(page, '#/benchmarks/gpu')
  await expect(page.getByRole('heading', { name: 'Benchmarks', level: 1 })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'CPU or GPU' }).getByRole('link', { name: 'GPU' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: 'Overall', level: 2 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Performance per euro' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Rankings' })).toBeVisible()
  const head = await page.locator('.bench thead th').allTextContents()
  expect(head.map((t) => t.replace(/[▲▼]/g, '').trim())).toEqual(['Rank', 'Brand', 'Graphics card', 'Overall', 'Gaming', 'Work', 'Price Now', 'Gaming Per 100'])
  const rows = page.locator('.bench tbody tr')
  await expect(rows.first()).toBeVisible()
  const col = async (n: number) => (await page.locator(`.bench tbody tr td:nth-child(${n})`).allTextContents()).map((t) => Number(t))
  const ranks = (await col(1)).filter((n) => !Number.isNaN(n))
  expect(ranks.slice(0, 3)).toEqual([1, 2, 3])
  // The first ranked chip is the reference: 100.0 in all three columns.
  await expect(rows.first().locator('td').nth(3)).toHaveText('100.0')
  await expect(rows.first().locator('td').nth(4)).toHaveText('100.0')
  await expect(rows.first().locator('td').nth(5)).toHaveText('100.0')
  // Overall is 75% gaming and 25% work in every scored row.
  const [overall, gaming, work] = [await col(4), await col(5), await col(6)]
  overall.forEach((o, i) => { if (!Number.isNaN(o) && !Number.isNaN(gaming[i]!) && !Number.isNaN(work[i]!)) expect(Math.abs(o - (0.75 * gaming[i]! + 0.25 * work[i]!))).toBeLessThan(0.11) })
  await page.getByRole('button', { name: /^Gaming$/ }).click()
  const down = (await col(5)).filter((n) => !Number.isNaN(n))
  expect(down).toEqual([...down].sort((a, b) => b - a))
  await expect(page.getByRole('link', { name: 'PassMark G3D Mark' }).first()).toHaveAttribute('href', /videocardbenchmark\.net/)
  await page.screenshot({ path: 'test-results/shots/benchmarks-light.png', fullPage: true })
  await page.getByLabel('Search graphics cards').fill('nothing like this')
  await expect(page.getByText('No graphics cards match this search')).toBeVisible()
  await page.getByRole('button', { name: 'Clear the search' }).click()
  await page.getByRole('link', { name: 'CPU', exact: true }).click()
  await expect(page.locator('.bench thead')).toContainText('Processor')
})

test('benchmarks: hovering a bar or dot shows the chip, clicking opens its preview on one screen, with Compare (T-334, T-338, T-343)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await open(page, '#/benchmarks')
  const bar = page.locator('.bench-charts .bench-point').first()
  await bar.hover()
  const tip = page.locator('.bench-charts .bench-tip').first()
  await expect(tip).toBeVisible()
  const name = (await tip.locator('strong').textContent())!
  await expect(tip).toContainText('Overall')
  await page.screenshot({ path: 'test-results/shots/benchmarks-hover.png' })
  // The page's charts are drawn like the pop-up's: makers' colours, every priced chip on Overall vs. price (T-343).
  await expect(page.locator('.bench-charts .bench-bar.amd').first()).toBeVisible()
  await expect(page.locator('.bench-charts .trend-line.frontier')).toHaveCount(1)
  await bar.click()
  await expect(page.getByRole('dialog', { name: `${name} benchmark preview` })).toBeVisible()
  const dialog = page.locator('dialog.bench-preview')
  await expect(dialog.getByRole('heading', { name, level: 3 })).toBeVisible()
  for (const h of ['Overall', 'Performance per euro']) await expect(dialog.getByRole('heading', { name: h, level: 4 })).toBeVisible()
  for (const h of ['Overall rankings', 'Overall vs. price']) await expect(dialog.getByRole('heading', { name: h, level: 2 })).toBeVisible()
  await expect(dialog.locator('.bench-bar.on')).toHaveCount(1)
  // The chosen chip's tip shows without hovering, the rest is greyed, and only it is named on Overall vs. price (T-343).
  await page.mouse.move(0, 0)
  const value = dialog.locator('.fill-box').nth(1)
  await expect(value.locator('.bench-tip')).toContainText(name)
  await expect(value.locator('svg.dimmed')).toHaveCount(1)
  // The rankings just highlight the chosen bar: no tip of their own, nothing greyed (T-346).
  const ranks = dialog.locator('.fill-box').first()
  await expect(ranks.locator('.bench-tip')).toHaveCount(0)
  await expect(ranks.locator('svg.dimmed')).toHaveCount(0)
  await expect(value.locator('text.tag')).toHaveText([name.replace(/^AMD Ryzen \d /, '')])
  await page.screenshot({ path: 'test-results/shots/benchmarks-preview-top.png' })
  // Only what the owner's screenshot shows, on one screen (T-338).
  await expect(dialog.getByRole('link', { name: 'Open full report' })).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: /Back to rankings/ })).toHaveCount(0)
  expect(await dialog.locator('.bench-preview-body').evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true)
  // Compare opens the Compare page in a pop-up with the chip's part already in it (T-404); the page stays on Benchmarks.
  await dialog.getByRole('button', { name: /Compare/ }).click()
  const compare = page.getByRole('dialog', { name: 'Compare CPUs' })
  await expect(compare).toBeVisible()
  await expect(compare.locator('.compare-col')).toHaveCount(1)
  await expect(compare.locator('.compare-heads')).toContainText(name.replace(/^AMD /, ''))
  await expect(compare.getByRole('button', { name: 'Add more' })).toBeVisible()
  expect(page.url()).toContain('#/benchmarks')
  await page.screenshot({ path: 'test-results/shots/benchmarks-compare.png' })
  // Removing the part changes only the pop-up.
  await compare.getByRole('button', { name: /^Remove / }).click()
  await expect(compare.locator('.compare-col')).toHaveCount(0)
  expect(page.url()).toContain('#/benchmarks')
  await page.keyboard.press('Escape')
  await expect(compare).toBeHidden()
  await expect(dialog).toBeVisible()
  // A dot in the preview switches it to that chip; a cheap one sits outside the top chips' bars and is added after them.
  const dots = dialog.locator('.chart-box').nth(1).locator('.bench-point')
  await dots.first().click()
  const other = (await dialog.locator('h3').textContent())!
  expect(other).not.toBe(name)
  await expect(dialog.locator('.bench-ring')).toHaveCount(1)
  await page.screenshot({ path: 'test-results/shots/benchmarks-preview.png' })
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()
  // From the keyboard too: Enter on a dot opens it, Escape closes it.
  await page.locator('.bench-charts .chart-box').nth(1).locator('.bench-point').first().focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('dialog.bench-preview')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog.bench-preview')).toBeHidden()
})

test('benchmarks: the GPU price axis is not capped at €1,000, the CPU one is (T-344)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await open(page, '#/benchmarks/gpu')
  const ticks = page.locator('.bench-charts .fill-box').nth(1).locator('svg > text:not(.axis-title)')
  // The axes are named (T-412).
  await expect(page.locator('.bench-charts .fill-box').nth(1).locator('svg > text.axis-title')).toHaveText(['Price now (€)', 'Overall score'])
  await expect(ticks.first()).toBeVisible()
  const gpu = await ticks.allTextContents()
  expect(gpu.at(-1)).not.toBe('€1,000')
  expect(gpu).not.toContain('Over €1,000')
  await page.getByRole('link', { name: 'CPU', exact: true }).click()
  await expect(ticks.last()).toHaveText('€1,000')
  // A click on a chip's row in the rankings opens its preview (T-413).
  const row = page.locator('.bench tbody tr').first()
  const chip = (await row.locator('.bench-name').textContent())!
  await row.locator('td').nth(3).click()
  await expect(page.getByRole('dialog', { name: `${chip} benchmark preview` })).toBeVisible()
})

test('compare: choose a kind, then up to four parts side by side in sections, added from the parts pop-up or a part page (T-349, T-351, T-353, T-355, T-357, T-360, T-361, T-369, T-371, T-375, T-380)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await open(page, '#/compare')
  await expect(page.getByRole('heading', { name: 'Compare', level: 1 })).toBeVisible()
  const kinds = page.getByRole('region', { name: 'Kind of part to compare' })
  await expect(kinds.getByRole('link')).toHaveCount(8)
  await expect(kinds.getByRole('link').first()).toContainText(/parts/)
  await page.screenshot({ path: 'test-results/shots/compare-kinds.png' })
  await kinds.getByRole('link', { name: /^CPU \d/ }).click()
  // Two full pages (T-380): opening a kind lands on the comparison, the second page.
  await expect(page.getByRole('heading', { name: 'Compare CPUs', level: 2 })).toBeInViewport()
  await expect(page.getByRole('navigation', { name: 'Pages' }).getByRole('button')).toHaveCount(2)
  // Add more opens the CPUs page in a pop-up (T-353): its search and cards, each with Add to compare.
  const add = async () => {
    await page.getByRole('button', { name: /Add more/ }).click()
    const picker = page.getByRole('dialog', { name: 'CPUs' })
    await expect(picker.getByLabel('Search CPUs')).toBeVisible()
    await picker.getByLabel('Search CPUs').fill('ryzen')
    // A click on the card adds it (T-355): no Add to compare button, no part page.
    await expect(picker.getByRole('button', { name: /^Add to compare/ })).toHaveCount(0)
    await picker.locator('.compare-card:not(.taken) .card-price').first().click()
    await expect(picker).toBeHidden()
  }
  await add()
  await page.getByRole('button', { name: /Add more/ }).click()
  await expect(page.getByRole('dialog', { name: 'CPUs' }).getByRole('button', { name: /, in the comparison$/ })).toBeDisabled()
  await expect(page.getByRole('dialog', { name: 'CPUs' }).getByText('Compared', { exact: true })).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/compare-picker.png' })
  await page.getByRole('button', { name: '← Back to the comparison' }).click()
  await add()
  await expect(page.locator('.compare-name')).toHaveCount(2)
  await expect(page).toHaveURL(/#\/compare\/cpu\?ids=[a-z0-9-]+,[a-z0-9-]+$/)
  // The rows in the owner's sections; CPUs get their benchmark scores under Performance.
  const sections = await page.locator('.compare-section th').allTextContents()
  // Product information last (T-411).
  expect(sections).toEqual(['Benchmarks', 'Product', 'General specifications', 'Performance', 'Product information'])
  // The scores on top in their own section, each value with a bar (T-357).
  for (const label of ['Overall', 'Gaming', 'Work', 'Gaming per €100']) await expect(page.getByRole('row', { name: new RegExp(`^${label} \\d`) }).locator('.compare-meter')).toHaveCount(2)
  await expect(page.getByRole('row', { name: /^Boost clock/ })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open in new tab' }).first()).toHaveAttribute('target', '_blank')
  // Every row one line high (T-371): no row in the table body, nor the header row, is taller than one line.
  const heights = await page.locator('.compare-table tbody tr:not(.multi), .compare-heads').evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().height))
  expect(Math.max(...heights)).toBeLessThan(48)
  // A section heading folds its rows away and back (T-375).
  const fold = page.getByRole('button', { name: 'Product information' })
  await expect(fold).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('row', { name: /^Manufacturer/ })).toBeVisible()
  await fold.click()
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('row', { name: /^Manufacturer/ })).toHaveCount(0)
  await fold.click()
  await expect(page.getByRole('row', { name: /^Manufacturer/ })).toBeVisible()
  // Column headers (T-369): Specs, then each part's name, blank over empty slots.
  const names = await page.locator('.compare-name').allTextContents()
  expect((await page.locator('.compare-heads th').allTextContents()).slice(0, 3)).toEqual(['Specs', ...names])
  await expect(page.getByRole('columnheader', { name: names[0]! })).toBeVisible()
  // The better value has a grey fill (T-360): the higher Overall, the lower price.
  await expect(page.getByRole('row', { name: /^Overall \d/ }).locator('td.best')).toHaveCount(1)
  await expect(page.getByRole('row', { name: /^Price €/ }).locator('td.best')).toHaveCount(1)
  // The comparison page is one window high: the table scrolls inside it, with the part columns pinned on top.
  const tablePage = (await page.locator('section.compare-table-page').boundingBox())!
  expect(tablePage.y + tablePage.height).toBeLessThanOrEqual(1001)
  const scroller = page.locator('.compare > .table-scroll')
  expect(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  await scroller.evaluate((el) => { el.scrollTop = 600 })
  // The headers stay pinned at the top of the table; the pictures row has scrolled away.
  const pinned = (await page.locator('.compare-heads th').first().boundingBox())!
  expect(Math.abs(pinned.y - (await scroller.boundingBox())!.y)).toBeLessThan(3)
  await expect(page.locator('.compare').getByRole('switch')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/shots/compare.png', fullPage: true })
  const first = (await page.locator('.compare-name').first().textContent())!
  await page.getByRole('button', { name: `Remove ${first}` }).click()
  await expect(page.locator('.compare-name')).toHaveCount(1)
  // Add more is a square.
  const box = (await page.getByRole('button', { name: /Add more/ }).boundingBox())!
  expect(Math.abs(box.width - box.height)).toBeLessThan(2)
  // The title is centred with a back button on its left (T-361) that goes up to the first page (T-380).
  const title = (await page.getByRole('heading', { name: 'Compare CPUs', level: 2 }).boundingBox())!
  // It reads Change part (T-410).
  const back = (await page.getByRole('button', { name: 'Change part' }).boundingBox())!
  expect(Math.abs(title.x + title.width / 2 - 720)).toBeLessThan(30)
  expect(back.x).toBeLessThan(title.x)
  await page.getByRole('button', { name: 'Change part' }).click()
  await expect(page.getByRole('heading', { name: 'Compare', level: 1 })).toBeInViewport()
  // The first page has Home's Parts sizes: the same card width at this window.
  const card = (await kinds.getByRole('link').first().boundingBox())!
  expect(card.width).toBeCloseTo(340 * Math.min(1440 / 2001, (1000 - 57) / 1018), -1)
  await expect(kinds.getByRole('link', { name: /^CPU \d/ })).toHaveAttribute('aria-current', 'page')
  await page.screenshot({ path: 'test-results/shots/compare-start.png' })
  // The open kind's card keeps its parts and goes back down to them.
  await kinds.getByRole('link', { name: /^CPU \d/ }).click()
  await expect(page.getByRole('heading', { name: 'Compare CPUs', level: 2 })).toBeInViewport()
  await expect(page.locator('.compare-name')).toHaveCount(1)
  // A part page's Compare starts a comparison of its kind.
  await page.goto('#/p/gpu/gpu-steps')
  await page.getByRole('link', { name: /^Compare: / }).click()
  await expect(page).toHaveURL(/#\/compare\/gpu\?ids=gpu-steps$/)
  await expect(page.locator('.compare-name')).toHaveCount(1)
  // EAN and UPC list one code a line (T-375): this card has two UPCs.
  const upc = page.getByRole('row', { name: /^UPC/ })
  await expect(upc).toContainText('810152850206')
  expect((await upc.boundingBox())!.height).toBeGreaterThan(48)
})

test('builder: a budget gives a build within it, with reasons and checks; Keep pins a part (T-176)', async ({ page }) => {
  await open(page, '#/builder')
  await expect(page.getByRole('heading', { name: 'AI Builder', level: 1 })).toBeVisible()
  // The wireframe's Build Parameters: Required, Optional and Already Have (T-246).
  const params = page.getByRole('form', { name: 'Build Parameters' })
  for (const group of ['Required', 'Optional', 'Already Have']) await expect(params.getByRole('group', { name: group })).toBeVisible()
  for (const label of ['CPU Maker', 'Cooling', 'Memory', 'Storage', 'GPU Maker', 'Case Size']) await expect(params.getByRole('group', { name: 'Optional' }).getByLabel(label)).toBeVisible()
  await expect(params.getByRole('group', { name: 'Shops in' }).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
  for (const label of ['CPU', 'Cooling', 'Motherboard', 'Memory', 'Storage', 'GPU', 'PSU', 'Case']) {
    const field = params.getByRole('group', { name: 'Already Have' }).getByLabel(label, { exact: true })
    await expect(field).toBeVisible()
  }
  // A CPU you have is picked from the CPU page in a pop-up (T-415); Clear takes it off again.
  await params.getByRole('button', { name: 'Choose CPU' }).click()
  const pick = page.getByRole('dialog', { name: 'CPUs' })
  const chosen = (await pick.locator('.card-add').first().getAttribute('aria-label'))!.replace(/, you have it$/, '')
  await pick.locator('.card-add').first().click()
  await expect(pick).toHaveCount(0)
  await expect(params.locator('.owned-name').first()).toHaveText(chosen)
  await params.getByRole('button', { name: 'Clear CPU' }).click()
  await expect(params.locator('.owned-name').first()).toHaveText('None')
  await page.getByLabel('Budget').fill('2000')
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  const table = page.locator('.builder-result')
  await expect(table).toBeVisible()
  // The result is laid out as the build page (T-240): its bar, the fit and wattage, Buy links and Total.
  await expect(page.locator('.build-bar').getByRole('heading', { name: 'AI Build: €2,000 gaming' })).toBeVisible()
  await expect(page.getByText(/^Estimated Wattage: \d+ W$/)).toBeVisible()
  await expect(table.getByRole('link', { name: 'Buy' }).first()).toBeVisible()
  await expect(table.locator('tfoot')).toContainText('Total: €')
  await page.screenshot({ path: 'test-results/shots/ai-builder-light.png', fullPage: true })
  const total = Number((await page.locator('.builder-total .price').textContent())!.replace(/[^\d.]/g, ''))
  expect(total).toBeGreaterThan(0)
  expect(total).toBeLessThanOrEqual(2000)
  await expect(table.getByText(/Fastest card that fits the budget/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Compatibility' })).toBeVisible()
  await expect(page.locator('.checks li.fail')).toHaveCount(0)
  await expect(page.locator('.checks')).toContainText("can't check: the card's power plugs are not on record")
  await page.getByLabel('Budget').fill('300')
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await expect(page.getByText(/No compatible build fits €300; the cheapest found costs €/)).toBeVisible()
  await page.getByLabel('Budget').fill('lots')
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Enter the budget in euro')
})

test('the footer sits at the bottom of the window on a short page (T-301)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1400 })
  await open(page, '#/about')
  const foot = (await page.locator('.shell-foot').boundingBox())!
  expect(Math.abs(foot.y + foot.height - 1400)).toBeLessThan(2)
})
