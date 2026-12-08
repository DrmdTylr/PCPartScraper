// Compatibility checks on build pages (T-177), and saving a builder result as a build (T-176), on the accounts build.
import { expect, test, type Page } from '@playwright/test'
import { ACCOUNTS_SITE } from './demo.ts'

const problems: string[] = []
test.beforeEach(({ page }) => {
  problems.length = 0
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1') && !/^(data|blob):/.test(r.url())) problems.push(`outside request ${r.url()}`)
  })
})
test.afterEach(() => expect(problems).toEqual([]))

const PASSWORD = 'correct horse battery'
async function signUp(page: Page): Promise<void> {
  await page.goto(ACCOUNTS_SITE)
  await page.getByRole('button', { name: 'Sign up', exact: true }).first().click()
  await page.getByLabel('Username').fill(`checker_${Date.now() % 1e7}`)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Password again').fill(PASSWORD)
  await page.locator('form').getByRole('button', { name: 'Sign up' }).click()
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible()
}

test('a saved builder result opens as a build whose parts all fit; a case too small for the board is flagged', async ({ page }) => {
  await signUp(page)
  await page.goto(`${ACCOUNTS_SITE}#/builder`)
  await page.getByLabel('Budget').fill('2000')
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: 'Save As' }).click()
  const save = page.getByRole('dialog', { name: 'Save new parts list as' })
  await expect(save.getByLabel('Name')).toHaveValue('AI Build: €2,000 gaming')
  await save.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page).toHaveURL(/#\/b\/\d+$/)
  await expect(page.getByRole('heading', { name: 'AI Build: €2,000 gaming', level: 1 })).toBeVisible()
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'Compatibility' }) })
  await expect(section.locator('.checks li').first()).toBeVisible()
  await expect(section.locator('.checks li.fail')).toHaveCount(0)

  await page.goto(`${ACCOUNTS_SITE}#/c/case`)
  await page.getByRole('button', { name: 'Add to build: Fractal Design Shelter 2' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add to build' }).click()
  await expect(page).toHaveURL(/#\/b\/\d+$/)
  await expect(section.locator('.checks li.fail')).toContainText('This case takes Mini-ITX; the board is ATX')
})
