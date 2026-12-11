// The other wireframe pages (T-243, T-244, T-246, T-248, T-249), checked together for T-250, in light and dark.
import { expect, test, type Page } from '@playwright/test'
import { CODE } from './demo.ts'

const problems: string[] = []
test.beforeEach(({ page }) => {
  problems.length = 0
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
})
test.afterEach(() => expect(problems).toEqual([]))

async function open(page: Page, hash = '#/') {
  await page.goto('')
  await page.getByLabel('Unlock code').fill(CODE)
  await page.getByRole('button', { name: 'Unlock' }).click()
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible()
  await page.goto(hash)
}

test('Home: full-page sections, one at a time, with the menu groups and part cards (T-244)', async ({ page }) => {
  await open(page)
  await expect(page.getByRole('heading', { name: 'Welcome To PartCatcher', level: 1 })).toBeVisible()
  await expect(page.getByText(/^[\d,]+ parts from \d+ shops, last published /)).toBeVisible()
  // Welcome To above the logo and PartCatcher, the whole block in the middle of the window, navbar and all (T-268, T-271).
  const mid = await page.locator('.home-welcome').evaluate((s) => {
    const h = s.querySelector('h1')!.getBoundingClientRect(), p = s.querySelector('p')!.getBoundingClientRect()
    return [innerHeight / 2, (h.top + p.bottom) / 2]
  })
  expect(Math.abs(mid[0]! - mid[1]!)).toBeLessThan(4)
  for (const s of ['Price Tracking', 'Parts', 'Builds', 'Useful Tools']) await expect(page.getByRole('heading', { name: s, level: 2 })).toBeAttached()
  // Each section fills the window, and the page snaps to them.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType)).toContain('mandatory')
  const height = page.viewportSize()!.height
  for (const box of await page.locator('.home-section').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(box).toBeGreaterThan(height * 0.8)
  // No down arrows; each section's heading and cards sit centered, as on the board (T-258).
  await expect(page.locator('.home-down')).toHaveCount(0)
  for (const sel of ['.home-section h2', '.home-links']) {
    const box = (await page.locator(sel).first().boundingBox())!
    const main = (await page.locator('main').boundingBox())!
    expect(Math.abs(box.x + box.width / 2 - (main.x + main.width / 2))).toBeLessThan(4)
  }
  const parts = page.locator('.home-parts li')
  await expect(parts).toHaveCount(8)
  await expect(parts.first()).toContainText(/CPU[\s\S]*\d+ parts[\s\S]*\d+ Listings/)
  // Each Parts card centered: the picture on top, the name in the middle under it (T-272).
  for (const card of await parts.locator('a').all()) {
    const [box, name, picture] = await Promise.all([card.boundingBox(), card.locator('.home-link-name').boundingBox(), card.locator('.card-image').boundingBox()])
    expect(name!.y).toBeGreaterThanOrEqual(picture!.y + picture!.height - 1)
    expect(Math.abs(name!.x + name!.width / 2 - (box!.x + box!.width / 2))).toBeLessThan(2)
  }
  await expect(page.locator('.home-section', { hasText: 'Useful Tools' }).getByRole('link', { name: /Trends/ })).toBeVisible()
})

test("Home's cards have the board's sizes, in units of the window (T-262)", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await open(page)
  // One board unit: the window's width over 2001, or its height below the header over 1018 if that is smaller.
  const u = Math.min(1600 / 2001, (900 - 57) / 1018)
  const tools = page.locator('.home-tools .home-links a')
  // Benchmarks, Trends and Compare (T-349), with the Builds cards' gap between them.
  await expect(tools).toHaveCount(3)
  const [a, b, c] = await tools.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))
  expect(a!.width).toBeCloseTo(491 * u, -1)
  expect(a!.height).toBeCloseTo(560 * u, -1)
  expect(b!.left - a!.right).toBeCloseTo(95 * u, -1)
  // The three sit in the middle of the window.
  expect(Math.abs((a!.left + c!.right) / 2 - 800)).toBeLessThan(10)
  // The Parts cards 340 by 270, a small even gap between them (T-274).
  const parts = await page.locator('.home-parts .home-links a').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))
  expect(parts[0]!.width).toBeCloseTo(340 * u, -1)
  expect(parts[0]!.height).toBeCloseTo(270 * u, -1)
  expect(parts[1]!.left - parts[0]!.right).toBeCloseTo(24 * u, 0)
  expect(parts[4]!.top - parts[0]!.bottom).toBeCloseTo(24 * u, 0)
})

test('Benchmarks and Trends scroll one full page at a time like Home, centered (T-260)', async ({ page }) => {
  await open(page, '#/benchmarks')
  await expect(page.getByRole('heading', { name: 'Rankings' })).toBeAttached()
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType)).toContain('mandatory')
  // The charts one above the other on the first page, the rankings on the second.
  await expect(page.locator('.fullpage > section')).toHaveCount(2)
  const [overall, value] = await page.locator('.bench-charts > section').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))
  expect(value!.top).toBeGreaterThan(overall!.bottom - 1)
  const height = page.viewportSize()!.height
  for (const box of await page.locator('.fullpage > section').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(box).toBeGreaterThan(height * 0.8)
  const title = (await page.getByRole('heading', { name: 'Benchmarks', level: 1 }).boundingBox())!
  const main = (await page.locator('main').boundingBox())!
  expect(Math.abs(title.x + title.width / 2 - (main.x + main.width / 2))).toBeLessThan(4)

  await page.goto('#/trends')
  await expect(page.getByRole('heading', { name: 'Storage Trends' })).toBeAttached()
  // Trends, then CPU, GPU, Memory and Storage.
  await expect(page.locator('.fullpage > section')).toHaveCount(5)
})

for (const [hash, count] of [['#/', 5], ['#/benchmarks', 2], ['#/trends', 5]] as const) {
  test(`${hash}: every page exactly one window, one dot per page, one scroll one page (T-264)`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 800 })
    await open(page, hash)
    const sections = page.locator('.fullpage > section')
    await expect(sections).toHaveCount(count)
    await expect(page.getByRole('navigation', { name: 'Pages' }).getByRole('button')).toHaveCount(count)
    // The window's own scrollbar is hidden; the pages and the footer add up to exactly the scroll height.
    const sizes = await page.evaluate(() => {
      const list = [...document.querySelectorAll<HTMLElement>('.fullpage > section')]
      const foot = document.querySelector<HTMLElement>('.shell-foot')!.offsetHeight
      return { heights: list.map((e) => e.getBoundingClientRect().height), foot, scroll: document.documentElement.scrollHeight, bar: getComputedStyle(document.documentElement).scrollbarWidth }
    })
    expect(sizes.bar).toBe('none')
    sizes.heights.forEach((h, i) => expect(Math.abs(h - (800 - 57 - (i === count - 1 ? sizes.foot : 0)))).toBeLessThan(2))
    expect(Math.abs(sizes.scroll - 800 * count + 57 * (count - 1))).toBeLessThan(3)
    // One turn of the wheel goes to the next page, and its dot fills.
    const dots = page.getByRole('navigation', { name: 'Pages' }).getByRole('button')
    await expect(dots.first()).toHaveAttribute('aria-current', 'true')
    await page.mouse.move(40, 400)
    await page.mouse.wheel(0, 120)
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(800 - 57)
    await expect(dots.nth(1)).toHaveAttribute('aria-current', 'true')
    // A dot goes to its page.
    await dots.last().click()
    await expect.poll(() => page.evaluate(() => Math.round(document.querySelector('.fullpage > section:last-child')!.getBoundingClientRect().top))).toBe(57)
    await expect(dots.last()).toHaveAttribute('aria-current', 'true')
  })
}

test('on a phone the Parts cards show each name whole, and the full pages are plain sections with no dots (T-265, T-429)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await open(page, '#/')
  const parts = page.locator('.home-parts')
  await parts.evaluate((e) => e.scrollIntoView())
  for (const card of await parts.locator('.home-links a').all()) {
    const [name, picture] = await Promise.all([card.locator('.home-link-name').boundingBox(), card.locator('.card-image').boundingBox()])
    expect(name!.y).toBeGreaterThanOrEqual(picture!.y + picture!.height - 1)
    expect(await card.locator('.home-link-name').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
  }
  // No full-page script on a phone: no dots, no snapping, and a section is only as tall as what it holds.
  await expect(page.getByRole('navigation', { name: 'Pages' })).toHaveCount(0)
  await expect(page.locator('.fullpage')).toHaveCount(0)
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType)).toBe('none')
  expect(await parts.evaluate((e) => e.scrollHeight <= e.clientHeight + 1 && e.getBoundingClientRect().height < innerHeight * 3)).toBe(true)
})

test('on a phone the Drops filters open as a drawer (T-429)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await open(page, '#/drops')
  await expect(page.getByRole('heading', { name: 'Biggest Price Drops', level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Filters' })).toBeHidden()
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  const drawer = page.getByRole('dialog', { name: 'Filters' })
  await expect(drawer.getByRole('checkbox', { name: /GPU/ })).toBeVisible()
  // At the right of the drawer (T-434).
  const back = (await drawer.getByRole('button', { name: /^Go back to \d+ drops$/ }).boundingBox())!
  const panel = (await drawer.boundingBox())!
  expect(panel.x + panel.width - (back.x + back.width)).toBeLessThan(40)
  await drawer.getByRole('button', { name: /^Go back to \d+ drops$/ }).click()
  await expect(drawer).toBeHidden()
})

test('on a phone Benchmarks charts fewer bars and its preview is a page, back goes back (T-431)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '#/benchmarks')
  await expect(page.locator('.bench tbody tr').first()).toBeVisible()
  expect(await page.locator('.bench-charts .bench-bar').count()).toBeLessThanOrEqual(6)
  await page.locator('.bench button.bench-name').first().click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.bench-preview-page')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Overall rankings' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByRole('button', { name: '← Back to Benchmarks' }).click()
  await expect(page.locator('.bench-preview-page')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Rankings' })).toBeVisible()
})

test('on a phone Trends shows one chart a part type, chosen from its index, with no arrows (T-431)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '#/trends')
  const gpu = page.locator('.trend-section').filter({ has: page.getByRole('heading', { name: 'GPU Trends' }) })
  await expect(gpu.locator('.trend-chart')).toHaveCount(1)
  await expect(gpu.getByRole('button', { name: /^Show the (next|previous)/ })).toHaveCount(0)
  const index = gpu.getByRole('navigation', { name: /Chart Index/ })
  const second = index.getByRole('button').nth(1)
  const name = (await second.textContent())!
  await second.click()
  await expect(gpu.locator('.trend-chart')).toHaveCount(1)
  await expect(gpu.locator('.trend-chart h3')).toHaveText(name)
})

test('on a phone a compared part\'s remove button sits above its picture and removes it (T-432)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '#/compare/gpu?ids=gpu-steps,gpu-long')
  const remove = page.getByRole('button', { name: /^Remove / }).first()
  await expect(remove).toBeVisible()
  const [x, picture] = await Promise.all([remove.boundingBox(), page.locator('.compare-image').first().boundingBox()])
  expect(x!.y + x!.height).toBeLessThanOrEqual(picture!.y + 1)
  await remove.click()
  await expect(page.getByRole('button', { name: /^Remove / })).toHaveCount(1)
})

for (const theme of ['light', 'dark'] as const) {
  test(`screenshots in ${theme}: side menu, Home, AI Builder, Benchmarks and Drops (T-250)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme })
    await open(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await page.screenshot({ path: `test-results/shots/home-${theme}.png` })
    await page.getByRole('button', { name: 'Menu' }).click()
    const menu = page.getByRole('dialog', { name: 'Menu' })
    await expect(menu.getByRole('link', { name: 'PartCatcher' })).toBeVisible()
    await expect(menu.getByRole('button', { name: 'Close menu' })).toBeVisible()
    await page.screenshot({ path: `test-results/shots/menu-${theme}.png` })
    await page.keyboard.press('Escape')
    for (const [name, hash, heading] of [['ai-builder', '#/builder', 'AI Builder'], ['benchmarks', '#/benchmarks', 'Benchmarks'], ['drops', '#/drops', 'Biggest Price Drops']]) {
      await page.goto(hash!)
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible()
      if (name === 'ai-builder') {
        await page.getByLabel('Budget').fill('1500')
        await page.getByRole('button', { name: 'Build', exact: true }).click()
        await expect(page.locator('.builder-result')).toBeVisible()
      }
      if (name === 'benchmarks') await expect(page.locator('.bench tbody tr').first()).toBeVisible()
      if (name === 'drops') await expect(page.locator('.drops tbody tr').first()).toBeVisible()
      await page.screenshot({ path: `test-results/shots/${name}-${theme}.png`, fullPage: true })
    }
  })
}

test('Drops: the page fits the window and only the table scrolls, its header held (T-311)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 600 })
  await open(page, '#/drops')
  const table = page.locator('.drops-page .table-scroll')
  await expect(table.locator('tbody tr').first()).toBeVisible()
  const sizes = await table.evaluate((t) => ({ doc: document.documentElement.scrollHeight, win: innerHeight, inner: t.scrollHeight, box: t.clientHeight }))
  expect(sizes.doc).toBeLessThanOrEqual(sizes.win)
  expect(sizes.inner).toBeGreaterThan(sizes.box)
  const head = await table.evaluate((t) => { const th = t.querySelector('th')!; const before = th.getBoundingClientRect().top; t.scrollTop = 200; return [before, th.getBoundingClientRect().top] })
  expect(head[1]).toBe(head[0])
})
