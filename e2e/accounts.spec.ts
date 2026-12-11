// Accounts and tracked lists (T-120 to T-127), on the build made with VITE_API_URL.
import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { ACCOUNTS_SITE, ADMIN_TOKEN, API_URL, CODE, demoProducts, OTHER_CODE, root, writeData } from './demo.ts'

const problems: string[] = []
test.beforeEach(({ page }) => {
  problems.length = 0
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => {
    // Refusals the tests ask for (a wrong password, a taken name, a bad webhook, a logged-out session) are logged by the browser.
    if (m.type() === 'error' && !/status of 40[019]/.test(m.text())) problems.push(m.text())
  })
  page.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1') && !/^(data|blob):/.test(r.url())) problems.push(`outside request ${r.url()}`)
  })
})
test.afterEach(() => expect(problems).toEqual([]))

let n = 0
const admin = (path: string, body: unknown) => fetch(`${API_URL}/admin/${path}`, {
  method: 'POST', headers: { authorization: `Bearer ${ADMIN_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
})
const PASSWORD = 'correct horse battery'

/** Signs up a new username on the site, or the given one. */
async function login(page: Page, username = `person${++n}_${Date.now() % 1e6}`): Promise<string> {
  await page.goto(ACCOUNTS_SITE)
  await page.getByRole('button', { name: 'Sign up', exact: true }).first().click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Password again').fill(PASSWORD)
  await page.locator('form').getByRole('button', { name: 'Sign up' }).click()
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible()
  return username
}

test('sign up, stay logged in, log out, and log in again; a wrong password is refused', async ({ page }) => {
  await page.goto(ACCOUNTS_SITE)
  await expect(page.getByLabel('Unlock code')).toHaveCount(0)
  const username = await login(page)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Welcome To PartCatcher', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByText(`Logged in as ${username}`)).toBeVisible()
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByText('You are logged out.')).toBeVisible()

  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill('wrong password')
  await page.locator('form').getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('alert')).toContainText('Wrong username or password')
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.locator('form').getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible()
})

test('sign up: a taken username and two different passwords are refused', async ({ page }) => {
  const username = await login(page)
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Log out' }).click()
  await page.getByRole('button', { name: 'Sign up', exact: true }).first().click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Password again').fill('something else')
  await page.locator('form').getByRole('button', { name: 'Sign up' }).click()
  await expect(page.getByRole('alert')).toContainText('not the same')
  await page.getByLabel('Password again').fill(PASSWORD)
  await page.locator('form').getByRole('button', { name: 'Sign up' }).click()
  await expect(page.getByRole('alert')).toContainText('That username is taken')
})

test('change password in Settings', async ({ page }) => {
  const username = await login(page)
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByLabel('Current password').fill(PASSWORD)
  await page.getByLabel('New password (at least 8 characters)').fill('a new password')
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('Password changed.')).toBeVisible()
  await page.getByRole('button', { name: 'Log out' }).click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill('a new password')
  await page.locator('form').getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible()
})

test('track a part with a target; it shows as tracked on its card, on My Hub and on the drops page; Edit changes the target (T-227, T-253)', async ({ page }) => {
  await login(page)
  await page.goto(`${ACCOUNTS_SITE}#/p/gpu/gpu-010`)
  await page.getByRole('button', { name: 'Track: Palit Vortex 110' }).click()
  const dialog = page.getByRole('dialog', { name: 'Track Palit Vortex 110' })
  await dialog.getByLabel("New list's name").fill('Next PC')
  await dialog.getByLabel('Target price').fill('lots')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Enter the target in euro')
  await dialog.getByLabel('Target price').fill('1000')
  await dialog.getByRole('button', { name: 'Save' }).click()
  // Saved, the pop-up closes (T-406); opened again it lists where the part is tracked.
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Tracked: Palit Vortex 110' }).first().click()
  const places = dialog.locator('.track-places')
  await expect(places.getByText('Next PC')).toBeVisible()
  await expect(places.getByText('target €1,000.00')).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: 'Tracked: Palit Vortex 110' }).first()).toBeVisible()

  // The old My lists address opens My Hub.
  await page.goto(`${ACCOUNTS_SITE}#/lists`)
  await expect(page.getByRole('heading', { name: /'s Hub$/, level: 1 })).toBeAttached()
  const card = page.locator('#hub-lists .hub-card', { hasText: 'Palit Vortex 110' })
  await expect(card.getByRole('link', { name: 'Palit Vortex 110' })).toBeVisible()
  await expect(card.getByText('Tracked part')).toBeVisible()
  await expect(card.getByText('Best Price')).toBeVisible()
  await expect(card.getByText('Below target')).toBeVisible()
  await card.getByRole('button', { name: 'Edit Palit Vortex 110' }).click()
  const edit = page.getByRole('dialog', { name: 'Palit Vortex 110' })
  await expect(edit.getByText('Tracked part')).toBeVisible()
  await expect(edit.getByText('Target: €1,000.00')).toBeVisible()
  await expect(edit.getByRole('link', { name: 'Visit' })).toHaveAttribute('href', /^https:/)
  await edit.getByRole('button', { name: 'Edit target' }).click()
  // Enter saves; so does leaving the field; Cancel puts it back (T-295).
  await edit.getByLabel('Target price').fill('2')
  await edit.getByLabel('Target price').press('Enter')
  await expect(edit.getByText('Target: €2.00')).toBeVisible()
  await edit.getByRole('button', { name: 'Edit target' }).click()
  await edit.getByLabel('Target price').fill('5')
  await edit.getByRole('button', { name: 'Cancel' }).click()
  await expect(edit.getByText('Target: €2.00')).toBeVisible()
  await edit.getByRole('button', { name: 'Edit target' }).click()
  await edit.getByLabel('Target price').fill('1')
  await edit.getByRole('heading', { name: 'Trend' }).click()
  await expect(edit.getByText('Target: €1.00')).toBeVisible()
  await edit.getByRole('button', { name: 'Close' }).click()
  await expect(card.getByText('Below target')).toHaveCount(0)

  await page.goto(`${ACCOUNTS_SITE}#/drops`)
  await page.getByLabel('My tracked parts only').check()
  const rows = page.locator('.drops tbody tr')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Palit Vortex 110')
  await expect(rows.first().getByText('Tracked')).toBeVisible()
  await page.getByLabel('My tracked parts only').uncheck()
  expect(await rows.count()).toBeGreaterThan(1)

  await page.goto(`${ACCOUNTS_SITE}#/hub`)
  await page.getByRole('button', { name: 'Remove Palit Vortex 110' }).click()
  await expect(page.getByText('You have no lists yet')).toBeVisible()
})

test('save a search as a watch; it is a My Lists card, and its Edit List pop-up shows the matches, renames and removes it (T-227, T-253)', async ({ page }) => {
  await login(page)
  await page.goto(`${ACCOUNTS_SITE}#/c/ram?q=32GB`)
  await page.getByRole('button', { name: 'Save as watch' }).click()
  const dialog = page.getByRole('dialog', { name: 'Save as watch' })
  await expect(dialog.getByText('RAM: "32GB"')).toBeVisible()
  await dialog.getByLabel("New list's name").fill('Memory')
  await dialog.getByLabel('Any match under').fill('200')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('link', { name: 'My Lists' }).click()
  const card = page.locator('#hub-lists .hub-card', { hasText: 'RAM: "32GB"' })
  await expect(card.getByText('1 Part Matches')).toBeVisible()
  await expect(card.getByText('Below target')).toBeVisible()
  await card.getByRole('button', { name: 'Edit RAM: "32GB"' }).click()
  const edit = page.locator('dialog.edit-list')
  await expect(edit.getByRole('heading', { name: 'RAM: "32GB"' })).toBeVisible()
  await expect(edit.getByText('Watch', { exact: true })).toBeVisible()
  await expect(edit.getByText('"32GB"', { exact: true })).toBeVisible()
  await expect(edit.getByRole('link', { name: 'Corsair 32GB DDR5' })).toBeVisible()
  await expect(edit.getByText('Target: Under €200.00')).toBeVisible()

  await edit.getByRole('button', { name: 'Rename' }).click()
  await edit.getByLabel('Name').fill('RAM watch')
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(edit.getByRole('heading', { name: 'RAM watch' })).toBeVisible()
  await edit.getByRole('button', { name: 'Remove' }).click()
  await expect(edit).toBeHidden()
  await expect(page.getByText('You have no lists yet')).toBeVisible()
})

test('a removed account is logged out at its next visit', async ({ page }) => {
  const username = await login(page)
  await admin('remove', { username })
  await page.reload()
  await expect(page.getByText('You have been logged out. Log in again.')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Username')).toBeVisible()
})

test('a Discord webhook is checked, saved and removed from Settings, Notifications', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Notifications' }).click()
  await expect(page.getByText('No channel is set')).toBeVisible()
  const field = page.getByLabel('Discord alerts for my lists')
  const form = page.locator('form', { has: field })
  await field.fill('https://example.com/not-a-webhook')
  await form.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('not a Discord webhook')
  await field.fill('https://discord.com/api/webhooks/123456789012/abcdefghijklmnopqrstuvwxyz_-0123')
  await form.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('A channel is set.')).toBeVisible()
  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByText('No channel is set')).toBeVisible()
})

test('Settings, Notifications: part and build alerts on or off with their own %, kept after a reload (T-198)', async ({ page }) => {
  await login(page)
  const open = async () => {
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('button', { name: 'Notifications' }).click()
  }
  await open()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await expect(dialog.getByLabel('Tracked parts and watches')).toBeChecked()
  const deal = dialog.getByLabel(/A deal when a tracked part is/)
  await expect(deal).toHaveValue('5')
  await deal.fill('12')
  await dialog.getByLabel('Builds').uncheck()
  await expect(dialog.getByLabel(/build's total falls/)).toBeDisabled()
  const mine = dialog.getByRole('form', { name: 'My alerts' })
  await mine.getByRole('button', { name: 'Save' }).click()
  await expect(mine.getByRole('status')).toContainText('Saved')
  // No bot in these tests: the channels say why they cannot be changed.
  await expect(dialog.getByText('Channels cannot be changed from the site yet.')).toBeVisible()
  await page.reload()
  await open()
  await expect(deal).toHaveValue('12')
  await expect(dialog.getByLabel('Builds')).not.toBeChecked()
  await dialog.getByRole('button', { name: 'General' }).click()
  await expect(dialog.getByText(/Logged in as/)).toBeVisible()
})

test('after a publish with a new data key, a logged-in browser gets the new key without logging in again', async ({ page }) => {
  await login(page)
  await page.goto(`${ACCOUNTS_SITE}#/drops`)
  const now = Date.now()
  await writeData(join(root, 'accounts'), OTHER_CODE, demoProducts(now), now)
  await fetch(`${API_URL}/test/key?code=${OTHER_CODE}`)
  try {
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Biggest Price Drops' })).toBeVisible()
    await expect(page.locator('.drops tbody tr').first()).toBeVisible()
  } finally {
    await writeData(join(root, 'accounts'), CODE, demoProducts(now), now)
    await fetch(`${API_URL}/test/key?code=${CODE}`)
  }
})

test('a build: start one, choose parts in a pop-up, pin a shop, two of a part, total and history; rename and delete (T-140, T-141, T-143, T-309)', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Create a Build' }).click()
  await expect(page.getByRole('heading', { name: 'New Build', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save As' })).toBeVisible()
  await expect(page.getByText('Estimated Wattage: not known yet')).toBeVisible()
  const table = page.locator('.build-table')
  for (const slot of ['a CPU', 'a CPU Cooler', 'a Motherboard', 'Memory', 'Storage', 'a Video Card', 'a Case', 'a Power Supply']) {
    await expect(table.getByRole('button', { name: `Choose ${slot}`, exact: true })).toBeVisible()
  }

  // The part comes from its category, in a pop-up over the build (T-309); the build is not saved until Save As (T-407).
  await table.getByRole('button', { name: 'Choose a CPU Cooler' }).click()
  const picker = page.getByRole('dialog', { name: 'CPU coolers' })
  await expect(picker.getByText('Choosing a CPU Cooler for New Build')).toBeVisible()
  // While choosing, the whole card adds the part (T-390).
  await picker.getByRole('button', { name: 'Noctua Breeze 1, add to the build' }).click()
  await expect(picker).toHaveCount(0)
  await expect(table.getByRole('link', { name: 'Noctua Breeze 1' })).toBeVisible()
  await expect(table).toContainText('€85.00')
  await expect(page).toHaveURL(/#\/b\/new$/)
  await expect(page.getByText('Not saved yet.')).toBeVisible()
  await page.getByRole('button', { name: 'Save As' }).click()
  const save = page.getByRole('dialog', { name: 'Save new parts list as' })
  await save.getByLabel('Name').fill('Gaming PC')
  await save.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page).toHaveURL(/#\/b\/\d+$/)
  await expect(page.getByRole('heading', { name: 'Gaming PC', level: 1 })).toBeVisible()
  await expect(table.getByRole('link', { name: 'Noctua Breeze 1' })).toBeVisible()
  // This Build has no target, My Builds, Copy or Delete any more (T-308).
  await expect(page.getByRole('button', { name: 'Set target' })).toHaveCount(0)
  await expect(page.locator('.this-build').getByRole('button', { name: 'Copy' })).toHaveCount(0)

  // Memory takes several: the same kit again is two of it.
  await table.getByRole('button', { name: 'Choose Memory' }).click()
  await page.getByRole('button', { name: 'Corsair 16GB DDR5, add to the build' }).click()
  await table.getByRole('button', { name: 'Add additional memory' }).click()
  await page.getByRole('button', { name: 'Corsair 16GB DDR5, add to the build' }).click()
  await expect(table.getByText('2 × €90.00')).toBeVisible()
  await table.getByRole('button', { name: 'One fewer: Corsair 16GB DDR5' }).click()
  await expect(table.getByText('2 × €90.00')).toHaveCount(0)

  // From a part's page, into a build picked in a window.
  await page.goto(`${ACCOUNTS_SITE}#/p/case/case-0`)
  await page.getByRole('button', { name: 'Add to build: Fractal Design Shelter 0' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add Fractal Design Shelter 0 to a build' })
  // A new build is offered first (T-408); this one goes to the saved build.
  await expect(dialog.getByRole('button', { name: 'Add to a new build' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Add to this build' }).click()
  await expect(table.getByRole('link', { name: 'Fractal Design Shelter 0' })).toBeVisible()

  // Pinned to a shop, the part takes that shop's price.
  await table.getByRole('button', { name: 'Choose the shop: Noctua Breeze 1' }).click()
  await table.getByLabel('Shop for Noctua Breeze 1').selectOption({ label: 'Oak Computers' })
  await expect(table.getByText('(chosen)')).toBeVisible()
  // Oak sells in pounds: £95 at the demo rate of 1.2.
  await expect(table).toContainText('€114.00')
  await expect(table.locator('tfoot')).toContainText('Total: €294.00')
  const graph = page.getByRole('img', { name: /total by day/ })
  await expect(graph).toBeVisible()
  // The hover line follows the pointer, not the middle of the day (T-313).
  const cross = page.locator('.chart-box .cross')
  await graph.hover({ position: { x: 200, y: 60 } })
  const a = Number(await cross.getAttribute('x1'))
  await graph.hover({ position: { x: 203, y: 60 } })
  expect(Number(await cross.getAttribute('x1')) - a).toBeCloseTo(3, 0)
  // Hovering a part's key lights its band and fades the rest (T-314).
  await page.locator('.build-key li').first().hover()
  await expect(page.locator('.chart-box path.area.lit').first()).toBeVisible()
  await expect(page.locator('.chart-box path.area.dim').first()).toBeAttached()
  await page.mouse.move(0, 0)
  await expect(page.locator('.chart-box path.band.lit, .chart-box path.band.dim')).toHaveCount(0)

  // My Hub has it, at the old My builds address too (T-228).
  await page.goto(`${ACCOUNTS_SITE}#/builds/mine`)
  const card = page.locator('#hub-builds .hub-card', { hasText: 'Gaming PC' })
  await expect(card).toContainText('€294.00')
  await expect(card).toContainText('No CPU yet')
  page.once('dialog', (d) => void d.accept())
  await card.getByRole('button', { name: 'Remove Gaming PC' }).click()
  await expect(page.locator('#hub-builds .hub-card')).toHaveCount(0)
})

/** A small JPEG made in the page, as a person's photo would be. */
const photo = (page: Page) => page.evaluate(async () => {
  const c = document.createElement('canvas')
  c.width = 640; c.height = 480
  const x = c.getContext('2d')!
  x.fillStyle = '#c026d3'; x.fillRect(0, 0, 640, 480)
  const blob = await new Promise<Blob>((done) => c.toBlob((b) => done(b!), 'image/png'))
  return [...new Uint8Array(await blob.arrayBuffer())]
})

test('All Builds: a build shared with a picture shows to another account, who can open it, vote and filter (T-165)', async ({ page, browser }) => {
  const owner = await login(page)
  await page.goto(`${ACCOUNTS_SITE}#/builds`)
  await page.getByRole('button', { name: 'New build' }).click()
  await page.getByRole('dialog', { name: 'New build' }).getByLabel('Name').fill('Purple build')
  await page.getByRole('dialog', { name: 'New build' }).getByRole('button', { name: 'Start build' }).click()
  await page.locator('.build-table').getByRole('button', { name: 'Choose a CPU Cooler' }).click()
  await page.getByRole('button', { name: 'Noctua Breeze 1, add to the build' }).click()
  await expect(page.locator('.build-table').getByRole('link', { name: 'Noctua Breeze 1' })).toBeVisible()

  // A PNG is turned into a JPEG in the browser and sent.
  await page.locator('#build-picture').setInputFiles({ name: 'build.png', mimeType: 'image/png', buffer: Buffer.from(await photo(page)) })
  await expect(page.getByRole('button', { name: 'Change picture' })).toBeVisible()
  await expect(page.locator('.build-about img')).toHaveAttribute('src', /^blob:/)
  await page.getByLabel('Description').fill('All purple, all quiet.')
  await page.getByLabel('Description').blur()
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
  await page.getByLabel('Show in All Builds').check()
  await expect(page.getByLabel('Show in All Builds')).toBeChecked()
  await page.goto(`${ACCOUNTS_SITE}#/builds`)
  await expect(page.locator('.build-cards')).toContainText('Purple build')

  // Another account sees it, with its picture and owner, and votes once.
  const other = await (await browser.newContext()).newPage()
  await login(other)
  await other.goto(`${ACCOUNTS_SITE}#/builds`)
  const card = other.locator('.build-cards > li', { hasText: 'Purple build' })
  await expect(card).toContainText(owner)
  await expect(card).toContainText('€85.00')
  await expect(card.locator('img')).toHaveAttribute('src', /^blob:/)
  await card.getByRole('button', { name: /^Vote for Purple build/ }).click()
  await expect(card.getByRole('button', { name: /^Take back your vote/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(card.getByRole('button', { name: /Purple build, 1 vote$/ })).toBeVisible()

  // Filters come from the parts in the builds.
  await other.getByLabel('Liquid cooler (240 mm)').check()
  await expect(card).toBeVisible()
  await other.getByPlaceholder('Search builds').fill('nothing like this')
  await expect(other.getByText('No builds match these filters')).toBeVisible()
  await other.getByRole('button', { name: 'Clear all filters' }).click()

  // Opened, it can be looked at but not changed.
  await card.getByRole('link', { name: 'Purple build' }).click()
  await expect(other.getByRole('heading', { name: 'Purple build' })).toBeVisible()
  await expect(other.getByText(`By ${owner}`)).toBeVisible()
  await expect(other.locator('.build-words-text')).toHaveText('All purple, all quiet.')
  await expect(other.getByLabel('Description')).toHaveCount(0)
  await expect(other.locator('.build-table').getByRole('link', { name: 'Noctua Breeze 1' })).toBeVisible()
  await expect(other.getByRole('button', { name: 'Rename' })).toHaveCount(0)
  await expect(other.getByRole('button', { name: /^Remove / })).toHaveCount(0)
  await expect(other.getByRole('button', { name: /^Choose / })).toHaveCount(0)
  await expect(other.getByRole('button', { name: 'Voted · 1' })).toBeVisible()

  // Unshared, it is gone for others.
  await page.goto(`${ACCOUNTS_SITE}#/hub`)
  await page.locator('#hub-builds').getByRole('link', { name: 'Purple build', exact: true }).click()
  await page.getByLabel('Show in All Builds').uncheck()
  await expect(page.getByLabel('Show in All Builds')).not.toBeChecked()
  await other.reload()
  await expect(other.getByText('There is no such build, or its owner has stopped sharing it')).toBeVisible()
  await other.context().close()
})

test('the owner account features a shared build, which then leads All Builds; anyone can copy it to their builds (T-185, T-186)', async ({ page, browser }) => {
  await login(page)
  await page.goto(`${ACCOUNTS_SITE}#/builds`)
  await page.getByRole('button', { name: 'New build' }).click()
  await page.getByRole('dialog', { name: 'New build' }).getByLabel('Name').fill('Teal build')
  await page.getByRole('dialog', { name: 'New build' }).getByRole('button', { name: 'Start build' }).click()
  await page.locator('.build-table').getByRole('button', { name: 'Choose a CPU Cooler' }).click()
  await page.getByRole('button', { name: 'Noctua Breeze 1, add to the build' }).click()
  await expect(page.locator('.build-table').getByRole('link', { name: 'Noctua Breeze 1' })).toBeVisible()
  // Only the owner account gets the Featured tick.
  await page.getByLabel('Show in All Builds').check()
  await expect(page.getByLabel('Show in All Builds')).toBeChecked()
  await expect(page.getByLabel('Featured')).toHaveCount(0)

  const owner = await (await browser.newContext()).newPage()
  await login(owner, 'siteowner')
  await owner.goto(`${ACCOUNTS_SITE}#/builds`)
  await expect(owner.getByRole('heading', { name: 'Featured' })).toHaveCount(0)
  await owner.locator('.build-cards').getByRole('link', { name: 'Teal build' }).click()
  await owner.getByLabel('Featured').check()
  await expect(owner.getByLabel('Featured')).toBeChecked()
  await owner.goto(`${ACCOUNTS_SITE}#/builds`)
  await expect(owner.getByRole('region', { name: 'Featured' }).getByRole('link', { name: 'Teal build' })).toBeVisible()

  // Copied, it is the reader's own build, with the same parts, kept to themselves.
  await owner.getByRole('region', { name: 'Featured' }).getByRole('link', { name: 'Teal build' }).click()
  await owner.getByRole('button', { name: 'Copy to my builds' }).click()
  await expect(owner.getByRole('heading', { name: 'Copy of Teal build' })).toBeVisible()
  await expect(owner.locator('.build-table').getByRole('link', { name: 'Noctua Breeze 1' })).toBeVisible()
  await expect(owner.getByLabel('Show in All Builds')).not.toBeChecked()
  await owner.context().close()
})

test('a tab choosing a part for a build that is gone drops the choosing; a missing build offers Create a build (T-424)', async ({ page }) => {
  await login(page)
  await page.evaluate(() => sessionStorage.setItem('choosing', JSON.stringify({ build: 999999, name: 'New Build', category: 'ram' })))
  await page.goto(`${ACCOUNTS_SITE}#/c/ram`)
  await expect(page.getByRole('heading', { name: 'RAM', level: 1 })).toBeVisible()
  await expect(page.getByText('Choosing Memory for New Build')).toHaveCount(0)
  expect(await page.evaluate(() => sessionStorage.getItem('choosing'))).toBeNull()
  await page.goto(`${ACCOUNTS_SITE}#/b/999999`)
  await expect(page.getByRole('heading', { name: 'Build not found' })).toBeVisible()
  await page.getByRole('link', { name: 'Create a build' }).click()
  await expect(page.getByRole('heading', { name: 'New Build', level: 1 })).toBeVisible()
})
