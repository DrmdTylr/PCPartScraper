// Accounts and tracked lists (T-120 to T-127), on the build made with VITE_API_URL.
import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { ACCOUNTS_SITE, ADMIN_TOKEN, API_URL, CODE, demoProducts, OTHER_CODE, root, writeData } from './demo.ts'

const problems: string[] = []
test.beforeEach(({ page }) => {
  problems.length = 0
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => {
    // Refusals the tests ask for (a used link, a bad webhook, a logged-out session) are logged by the browser.
    if (m.type() === 'error' && !/status of 40[01]/.test(m.text())) problems.push(m.text())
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

/** Invites a new address, asks for a link on the login screen and opens it. */
async function login(page: Page): Promise<string> {
  const email = `person${++n}-${Date.now()}@example.com`
  await admin('invite', { email })
  await page.goto(ACCOUNTS_SITE)
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Send login link' }).click()
  await expect(page.getByText('Check your email')).toBeVisible()
  const mail = await (await fetch(`${API_URL}/test/mail`)).json() as { to: string; link: string }
  expect(mail.to).toBe(email)
  await page.goto(mail.link)
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible()
  return email
}

test('login: an uninvited address gets the same answer and no link; the link logs in and is remembered', async ({ page }) => {
  await page.goto(ACCOUNTS_SITE)
  await expect(page.getByLabel('Unlock code')).toHaveCount(0)
  await page.getByLabel('Email').fill('stranger@example.com')
  await page.getByRole('button', { name: 'Send login link' }).click()
  await expect(page.getByText('If stranger@example.com is invited, a login link is on its way.')).toBeVisible()
  const last = await (await fetch(`${API_URL}/test/mail`)).json() as { to: string } | null
  expect(last?.to).not.toBe('stranger@example.com')

  const email = await login(page)
  expect(page.url()).toMatch(/#\/$/)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Biggest price drops' })).toBeVisible()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByText(`Logged in as ${email}`)).toBeVisible()
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByText('You are logged out.')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Email')).toBeVisible()
})

test('a used or broken login link is refused', async ({ page }) => {
  await login(page)
  const mail = await (await fetch(`${API_URL}/test/mail`)).json() as { link: string }
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Log out' }).click()
  await page.goto(mail.link)
  await expect(page.getByRole('alert')).toContainText('expired or was already used')
})

test('track a part with a target; it shows as tracked on its card, in My lists and on the drops page', async ({ page }) => {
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
  const places = dialog.locator('.track-places')
  await expect(places.getByText('Next PC')).toBeVisible()
  await expect(places.getByText('target €1,000.00')).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: 'Tracked: Palit Vortex 110' }).first()).toBeVisible()

  await page.goto(`${ACCOUNTS_SITE}#/lists`)
  const list = page.locator('.list-block', { hasText: 'Next PC' })
  await expect(list.getByRole('link', { name: 'Palit Vortex 110' })).toBeVisible()
  await expect(list.getByText('Below target')).toBeVisible()
  await list.getByRole('button', { name: 'Edit target' }).click()
  await list.getByLabel('Target price, in euro').fill('1')
  await list.getByRole('button', { name: 'Save' }).click()
  await expect(list.getByText('€1.00')).toBeVisible()
  await expect(list.getByText('Below target')).toHaveCount(0)

  await page.goto(`${ACCOUNTS_SITE}#/`)
  await page.getByLabel('Only my tracked parts').check()
  const rows = page.locator('.drops tbody tr')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Palit Vortex 110')
  await expect(rows.first().getByText('Tracked')).toBeVisible()
  await page.getByLabel('Only my tracked parts').uncheck()
  expect(await rows.count()).toBeGreaterThan(1)

  await page.goto(`${ACCOUNTS_SITE}#/lists`)
  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByText('Nothing in this list yet.')).toBeVisible()
})

test('save a search as a watch; its matches show in My lists, and lists can be renamed and deleted', async ({ page }) => {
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
  await page.getByRole('link', { name: 'My lists' }).click()
  const list = page.locator('.list-block', { hasText: 'Memory' })
  await expect(list.getByText('1 part matches')).toBeVisible()
  await expect(list.getByRole('link', { name: 'Corsair 32GB DDR5' })).toBeVisible()
  await expect(list.getByText('Below target')).toBeVisible()

  await list.getByRole('button', { name: 'Rename' }).click()
  await page.getByLabel('List name').fill('RAM watch')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name: 'RAM watch' })).toBeVisible()
  page.once('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: 'Delete list' }).click()
  await expect(page.getByText('You have no lists yet')).toBeVisible()
})

test('a removed account is logged out at its next visit', async ({ page }) => {
  const email = await login(page)
  await admin('remove', { email })
  await page.reload()
  await expect(page.getByText('You have been logged out. Ask for a new login link.')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Email')).toBeVisible()
})

test('a Discord webhook is checked, saved and removed from Settings', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByText('No channel is set')).toBeVisible()
  const field = page.getByLabel('Discord alerts for my lists')
  await field.fill('https://example.com/not-a-webhook')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('not a Discord webhook')
  await field.fill('https://discord.com/api/webhooks/123456789012/abcdefghijklmnopqrstuvwxyz_-0123')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('A channel is set.')).toBeVisible()
  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByText('No channel is set')).toBeVisible()
})

test('after a publish with a new data key, a logged-in browser gets the new key without logging in again', async ({ page }) => {
  await login(page)
  const now = Date.now()
  await writeData(join(root, 'accounts'), OTHER_CODE, demoProducts(now), now)
  await fetch(`${API_URL}/test/key?code=${OTHER_CODE}`)
  try {
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Biggest price drops' })).toBeVisible()
    await expect(page.locator('.drops tbody tr').first()).toBeVisible()
  } finally {
    await writeData(join(root, 'accounts'), CODE, demoProducts(now), now)
    await fetch(`${API_URL}/test/key?code=${CODE}`)
  }
})
