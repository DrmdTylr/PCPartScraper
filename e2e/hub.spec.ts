// My Hub (T-223 to T-230, T-253) and the build page's wireframe layout (T-240 to T-242), on the build with accounts.
import { expect, test, type Page } from '@playwright/test'
import { ACCOUNTS_SITE, API_URL } from './demo.ts'

const PASSWORD = 'correct horse battery'
let n = 0

/** An account made through the API, with what it holds, then logged in on the site. */
async function person(page: Page, fill: (call: (path: string, method: string, body?: unknown) => Promise<{ id: number }>) => Promise<void> = async () => {}) {
  const username = `hub${++n}_${Date.now() % 1e6}`
  const { session } = await (await fetch(`${API_URL}/signup`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: PASSWORD }),
  })).json() as { session: string }
  await fill(async (path, method, body) => (await fetch(`${API_URL}${path}`, {
    method, headers: { authorization: `Bearer ${session}`, 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}),
  })).json() as Promise<{ id: number }>)
  await page.goto(ACCOUNTS_SITE)
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.locator('form').getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible()
  return username
}

const problems: string[] = []
test.beforeEach(({ page }) => {
  problems.length = 0
  page.on('pageerror', (e) => problems.push(e.message))
})
test.afterEach(() => expect(problems).toEqual([]))

test('My Hub: a welcome, then 8 cards a section, a right arrow to the next ones, a left arrow back (T-229, T-278, T-285)', async ({ page }) => {
  const username = await person(page, async (call) => {
    const { id } = await call('/lists', 'POST', { name: 'Cards' })
    for (let i = 0; i < 10; i++) await call(`/lists/${id}/items`, 'POST', { kind: 'part', category: 'gpu', partId: `gpu-${String(i).padStart(3, '0')}`, label: `Card ${i}`, target: null })
    for (let i = 0; i < 9; i++) await call('/builds', 'POST', { name: `Build ${i}`, target: null })
  })
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'My Hub' }).click()
  // First a welcome like Home's: the reader's name and a line on what the hub holds (T-285).
  const welcome = page.locator('.fullpage > section#hub-welcome')
  await expect(welcome.getByRole('heading', { name: `${username}'s Hub`, level: 1 })).toBeVisible()
  await expect(welcome.getByText('Your lists and builds in one place.', { exact: false })).toBeVisible()
  await expect(page).toHaveTitle(`${username}'s Hub - PartCatcher`)

  const lists = page.locator('#hub-lists')
  await expect(lists.getByRole('heading', { name: 'My Lists' })).toBeVisible()
  // A full page each for the welcome, My Lists and My Builds, scrolled one at a time like Home (T-260).
  await expect(page.locator('.fullpage > section')).toHaveCount(3)
  await expect(page.locator('.fullpage > section#hub-builds')).toHaveCount(1)
  await expect(lists.getByRole('button', { name: 'Create new list' })).toBeVisible()
  await expect(lists.locator('.hub-card')).toHaveCount(8)
  await expect(lists.getByText('Showing 1–8 of 10')).toBeVisible()
  // Four to a row.
  const tops = await lists.locator('.hub-card').evaluateAll((cards) => cards.map((c) => Math.round(c.getBoundingClientRect().top)))
  expect(new Set(tops).size).toBe(2)
  // Layout places, as the page may be scrolling.
  const middle = (name: string | RegExp) => lists.getByRole('button', { name }).evaluate((b) => (b as HTMLElement).offsetTop)
  const fullPage = await middle('Show the next 2 lists')
  await lists.getByRole('button', { name: 'Show the next 2 lists' }).click()
  await expect(lists.locator('.hub-card')).toHaveCount(2)
  // A page with one row of cards keeps the arrows where a full page has them (T-279).
  expect(Math.abs((await middle('Show the previous 8 lists')) - fullPage)).toBeLessThanOrEqual(1)
  await expect(lists.getByText('Showing 9–10 of 10')).toBeVisible()
  // The last page has only a left arrow back; the first only a right one (T-278).
  await expect(lists.getByRole('button', { name: /^Show the next/ })).toHaveCount(0)
  await lists.getByRole('button', { name: 'Show the previous 8 lists' }).click()
  await expect(lists.locator('.hub-card')).toHaveCount(8)
  await expect(lists.getByRole('button', { name: 'Show the previous 8 lists' })).toHaveCount(0)

  const builds = page.locator('#hub-builds')
  await expect(builds.getByRole('link', { name: 'Create new build' })).toHaveAttribute('href', '#/b/new')
  await expect(builds.locator('.hub-card')).toHaveCount(8)
  await builds.getByRole('button', { name: 'Show the next 1 builds' }).click()
  await expect(builds.locator('.hub-card')).toHaveCount(1)

  // Create new list leads to the parts pages, where a search is saved as a watch.
  await lists.getByRole('button', { name: 'Create new list' }).click()
  const create = page.getByRole('dialog', { name: 'Create new list' })
  await create.getByRole('link', { name: 'RAM' }).click()
  await expect(page.getByRole('heading', { name: 'RAM', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save as watch' })).toBeVisible()
})

test('My Hub cards and the Edit List pop-up, in light and dark (T-227, T-228, T-230, T-253)', async ({ page }) => {
  const username = await person(page, async (call) => {
    const { id } = await call('/lists', 'POST', { name: 'Mine' })
    await call(`/lists/${id}/items`, 'POST', { kind: 'watch', category: 'ram', query: 'q=GB', label: 'RAM', target: 11000 })
    await call(`/lists/${id}/items`, 'POST', { kind: 'part', category: 'gpu', partId: 'gpu-003', label: 'Zotac card', target: null })
    const build = await call('/builds', 'POST', { name: 'Desk PC', target: null })
    await call(`/builds/${build.id}/items`, 'POST', { category: 'cpu', partId: 'cpu-0', label: 'CPU' })
  })
  await page.goto(`${ACCOUNTS_SITE}#/hub`)
  const watch = page.locator('#hub-lists .hub-card', { hasText: 'RAM' })
  await expect(watch.getByText('Parts Match')).toBeVisible()
  await expect(watch.getByText('Under €110.00')).toBeVisible()
  await expect(watch.getByText(/^At /)).toBeVisible()
  const build = page.locator('#hub-builds .hub-card', { hasText: 'Desk PC' })
  await expect(build).toContainText(username)
  await expect(build).toContainText('No graphics card')
  await expect(build.getByText('Best Price')).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/hub-light.png', fullPage: true })

  await watch.getByRole('button', { name: 'Edit RAM' }).click()
  const edit = page.locator('dialog.edit-list')
  await expect(edit.getByRole('heading', { name: 'RAM' })).toBeVisible()
  await expect(edit.getByText('Watch', { exact: true })).toBeVisible()
  // Five matches, cheapest first, then See All.
  await expect(edit.locator('tbody tr')).toHaveCount(5)
  const prices = (await edit.locator('tbody td.right').allTextContents()).map((t) => Number(t.replace(/[^\d.]/g, '')))
  expect(prices).toEqual([...prices].sort((a, b) => a - b))
  await expect(edit.getByRole('link', { name: /^See All \d+$/ })).toBeVisible()
  await expect(edit.getByRole('heading', { name: 'Trend' })).toBeVisible()
  await expect(edit.getByText('Target: Under €110.00')).toBeVisible()
  await expect(edit.getByText(/^Best Price: €/)).toBeVisible()
  await expect(edit.getByRole('link', { name: 'Visit' })).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/edit-list-light.png' })
  await edit.getByRole('button', { name: 'Close' }).click()

  await page.locator('.shell-head').getByRole('switch', { name: 'Dark mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.screenshot({ path: 'test-results/shots/hub-dark.png', fullPage: true })
  await watch.getByRole('button', { name: 'Edit RAM' }).click()
  await page.screenshot({ path: 'test-results/shots/edit-list-dark.png' })
})

test('build page: Choose Your Parts bar, wattage, This Build page, and Save As with a picture (T-240 to T-242, T-303)', async ({ page }) => {
  let id = 0
  await person(page, async (call) => {
    id = (await call('/builds', 'POST', { name: 'Four parts', target: null })).id
    await call(`/builds/${id}/items`, 'POST', { category: 'cpu', partId: 'cpu-0', label: 'CPU' })
    await call(`/builds/${id}/items`, 'POST', { category: 'gpu', partId: 'gpu-003', label: 'Card' })
    await call(`/builds/${id}/items`, 'POST', { category: 'cooler', partId: 'cooler-1', label: 'Cooler' })
  })
  await page.goto(`${ACCOUNTS_SITE}#/b/${id}`)
  await expect(page.locator('.build-bar').getByRole('heading', { name: 'Four parts', level: 1 })).toBeVisible()
  await expect(page.locator('.build-bar').getByRole('link', { name: 'Start New' })).toHaveAttribute('href', '#/b/new')
  await expect(page.getByText(/^Compatibility: /)).toBeVisible()
  await expect(page.getByText(/^Estimated Wattage: \d+ W$/)).toBeVisible()
  await expect(page.locator('.build-table thead')).toContainText('Component')
  await expect(page.locator('.build-table tfoot')).toContainText(/Total: €/)
  // This Build (T-303), the second page: the board's layout, a fit row per part, and a key cell per priced part.
  const about = page.locator('section.this-build')
  await expect(about.getByRole('heading', { name: 'This Build', level: 2 })).toBeVisible()
  await expect(about.locator('.build-about-name')).toContainText('Four parts')
  await expect(about.getByRole('button', { name: 'Rename' })).toBeVisible()
  await expect(about.getByLabel('Show in All Builds')).not.toBeChecked()
  await expect(about.getByRole('button', { name: 'Add a picture' })).toBeVisible()
  await expect(about.locator('.fit-row .fit-name')).toHaveText(['CPU', 'Motherboard', 'RAM', 'Power Supply', 'Case'])
  await expect(about.locator('.fit-row').filter({ hasText: 'Case' })).toContainText('No case yet')
  // The description (T-304) saves when the box loses focus, and is there after a reload.
  await about.getByLabel('Description').fill('Quiet 1440p gaming.')
  await about.getByLabel('Description').blur()
  await expect(about.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
  await page.reload()
  await expect(about.getByLabel('Description')).toHaveValue('Quiet 1440p gaming.')
  await expect(about.getByRole('heading', { name: 'Part List Price History' })).toBeVisible()
  await expect(about.locator('.build-key > li')).toHaveCount(3)
  await about.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/shots/this-build-light.png' })

  await page.locator('.build-table').getByRole('button', { name: 'Choose a Case' }).click()
  // The cases open in a pop-up over the build, those that fit first (T-309).
  await expect(page.getByRole('dialog', { name: 'Cases' }).locator('.card').first()).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/picker-light.png' })
  await page.getByRole('button', { name: 'Fractal Design Shelter 0, add to the build' }).click()
  await expect(about.locator('.build-key > li')).toHaveCount(4)
  await expect(about.locator('.build-key')).toContainText('Fractal Design Shelter 0')
  await expect(about.locator('.fit-row').filter({ hasText: 'Case' }).locator('.checks li')).not.toHaveCount(0)
  await page.screenshot({ path: 'test-results/shots/build-light.png', fullPage: true })

  await page.getByRole('button', { name: 'Save As' }).click()
  const save = page.getByRole('dialog', { name: 'Save new parts list as' })
  await expect(save.getByLabel('Name')).toHaveAttribute('placeholder', 'My Custom Build')
  await expect(save.getByLabel('Private')).toBeChecked()
  await save.getByLabel('Name').fill('My Custom Build')
  await save.getByLabel('Private').uncheck()
  const png = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 320; c.height = 240
    c.getContext('2d')!.fillRect(0, 0, 320, 240)
    return [...new Uint8Array(await (await new Promise<Blob>((done) => c.toBlob((b) => done(b!), 'image/png'))).arrayBuffer())]
  })
  await save.locator('#save-as-picture').setInputFiles({ name: 'pc.png', mimeType: 'image/png', buffer: Buffer.from(png) })
  await expect(save.locator('img')).toHaveAttribute('src', /^blob:/)
  await page.locator('html').evaluate((h) => h.setAttribute('data-theme', 'dark'))
  await page.screenshot({ path: 'test-results/shots/save-as-dark.png' })
  await save.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'My Custom Build', level: 1 })).toBeVisible()
  await expect(page.getByLabel('Show in All Builds')).toBeChecked()
  await expect(page.locator('.build-about img')).toHaveAttribute('src', /^blob:/)
  await expect(page.locator('.build-table').getByRole('link', { name: 'Fractal Design Shelter 0' })).toBeVisible()
  await page.screenshot({ path: 'test-results/shots/build-dark.png', fullPage: true })
})

test('on a phone the My Lists arrows sit either side of the heading, and + chooses a picture for a new build (T-431)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await person(page, async (call) => {
    const { id } = await call('/lists', 'POST', { name: 'Cards' })
    for (let i = 0; i < 10; i++) await call(`/lists/${id}/items`, 'POST', { kind: 'part', category: 'gpu', partId: `gpu-${String(i).padStart(3, '0')}`, label: `Card ${i}`, target: null })
  })
  await page.goto(`${ACCOUNTS_SITE}#/hub`)
  const lists = page.locator('#hub-lists')
  const heading = await lists.getByRole('heading', { name: 'My Lists' }).boundingBox()
  const next = lists.getByRole('button', { name: 'Show the next 2 lists' })
  const arrow = (await next.boundingBox())!
  // On the heading's line, at its right, above the cards.
  expect(Math.abs(arrow.y + arrow.height / 2 - (heading!.y + heading!.height / 2))).toBeLessThan(8)
  expect(arrow.x).toBeGreaterThan(heading!.x + heading!.width - 1)
  expect(arrow.y).toBeLessThan((await lists.locator('.hub-card').first().boundingBox())!.y)
  await next.click()
  await expect(lists.locator('.hub-card')).toHaveCount(2)
  const back = (await lists.getByRole('button', { name: 'Show the previous 8 lists' }).boundingBox())!
  expect(back.x + back.width).toBeLessThan(heading!.x + 1)

  // A new build's + is on before Save As: the picture is chosen, then Save As opens holding it.
  await page.goto(`${ACCOUNTS_SITE}#/b/new`)
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Add a picture' }).click()
  await (await chooser).setFiles({ name: 'pc.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') })
  const save = page.getByRole('dialog', { name: 'Save new parts list as' })
  await expect(save.locator('.build-photo img')).toBeVisible()
})
