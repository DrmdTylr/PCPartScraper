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
  await expect(page.getByRole('heading', { name: 'PartCatcher', level: 1 })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'PartCatcher', level: 1 })).toBeVisible()
})

test('drops: periods and order', async ({ page }) => {
  await open(page, '#/drops')
  const items = page.locator('.drops tbody tr')
  await expect(items.first()).toContainText('Down 12%')
  await expect(items.first().locator('.drop-image')).toBeVisible()
  await page.getByRole('button', { name: '90 days' }).click()
  const pct = (await page.locator('.drops .fall').allTextContents()).map((t) => Number(t.match(/[\d.]+/)![0]))
  expect(pct).toEqual([...pct].sort((a, b) => b - a))
  await page.getByRole('button', { name: '24 hours' }).click()
  await expect(page.getByText('Nothing has dropped in the last 24 hours')).toBeVisible()
})

test('drops: any column sorts the table, and again the other way', async ({ page }) => {
  await open(page, '#/drops')
  await page.getByRole('button', { name: '90 days' }).click()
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
  await page.getByRole('button', { name: 'Part' }).click()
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
  await page.getByRole('button', { name: '30 days' }).click()
  await expect(page.getByText('Not enough history for 30 days yet')).toBeVisible()
})

test('filters: choose, share, go back, clear', async ({ page }) => {
  await open(page, '#/c/gpu')
  await expect(page.getByText('125 of 125 parts')).toBeVisible()
  const filters = page.getByRole('region', { name: 'Filters' })
  await filters.getByRole('button', { name: 'Zotac', exact: true }).click()
  await expect(page).toHaveURL(/brand=Zotac/)
  await expect(page.getByText('42 of 125 parts')).toBeVisible()
  await filters.getByLabel('Lowest price').fill('500')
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

test('the header stays at the top when the page scrolls', async ({ page }) => {
  await open(page, '#/c/gpu')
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

for (const hash of ['#/', '#/drops', '#/c/gpu', '#/p/gpu/gpu-steps', '#/p/gpu/gpu-long', '#/status', '#/about', '#/misc']) {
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
  await page.getByRole('button', { name: /^Show \d+ parts/ }).click()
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

test('benchmarks: one row per chip, fastest first, any column sorts, sources linked (T-175)', async ({ page }) => {
  await open(page, '#/benchmarks/gpu')
  await expect(page.getByRole('heading', { name: 'Graphics card benchmarks' })).toBeVisible()
  const scores = async () => (await page.locator('.bench tbody tr td:nth-child(2) .num').allTextContents()).map(Number)
  await expect(page.locator('.bench tbody tr').first()).toBeVisible()
  const down = await scores()
  expect(down.length).toBeGreaterThan(3)
  expect(down).toEqual([...down].sort((a, b) => b - a))
  await page.getByRole('button', { name: /Gaming$/ }).click()
  const up = await scores()
  expect(up).toEqual([...up].sort((a, b) => a - b))
  await expect(page.locator('.bench tbody tr').first().getByRole('link', { name: 'PassMark G3D Mark' })).toHaveAttribute('href', 'https://www.videocardbenchmark.net/gpu.php?gpu=GeForce+RTX+4070&id=4795')
  await page.getByLabel('In stock only').check()
  await page.getByLabel('Search graphics cards').fill('nothing like this')
  await expect(page.getByText('No graphics cards match these filters')).toBeVisible()
  await page.getByRole('button', { name: 'Clear all filters' }).click()
  await page.getByRole('link', { name: 'CPU benchmarks' }).click()
  await expect(page.getByRole('heading', { name: 'CPU benchmarks' })).toBeVisible()
})

test('builder: a budget gives a build within it, with reasons and checks; Keep pins a part (T-176)', async ({ page }) => {
  await open(page, '#/builder')
  await expect(page.getByRole('heading', { name: 'Builder', level: 1 })).toBeVisible()
  await page.getByLabel('Budget').fill('2000')
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  const table = page.locator('.builder-result')
  await expect(table).toBeVisible()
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
