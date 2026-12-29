import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const PARTS = ['The evening before the cross.', 'By tradition, John.', 'Vineyards were everywhere.', 'Part of a long goodbye.', 'Verse 2 is debated.']

/** Stands in for the helper on the server. */
async function helper(page: Page, reply: { status: number; body?: object }) {
  const asked: unknown[] = []
  await page.route('**/api/*', (route) => {
    if (!/(background|question)$/.test(route.request().url())) return route.fulfill({ status: 401, json: {} })
    asked.push(route.request().postDataJSON())
    return route.fulfill({ status: reply.status, json: reply.body ?? {} })
  })
  return asked
}

test('shows the background, sends only the scripture, and opens it again offline', async ({ page }) => {
  const asked = await helper(page, { status: 200, body: { parts: PARTS } })
  await page.goto('/#/entry/new')
  await page.getByLabel('Entry', { exact: true }).fill('My private words')
  await button(page, 'Background').click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('heading', { name: 'Background on Genesis 1' })).toBeVisible()
  await expect(sheet.getByRole('heading', { name: 'Who wrote it' })).toBeVisible()
  await expect(sheet).toContainText('Verse 2 is debated.')
  expect(asked).toEqual([{ b: 'GEN', c1: 1, c2: 1 }])
  await button(page, 'Done').click()
  await expect(sheet).toHaveCount(0)
  await expect(page.getByLabel('Entry', { exact: true })).toHaveText('My private words')

  await page.unroute('**/api/*')
  await page.route('**/api/*', (route) => route.abort('internetdisconnected'))
  await button(page, 'Background').click()
  await expect(sheet).toContainText('By tradition, John.')
})

test('explains the daily limit, a lost connection, and being signed out', async ({ page }) => {
  const reply = { status: 429 }
  const asked = await helper(page, reply)
  await page.goto('/#/entry/new')
  await button(page, 'Background').click()
  await expect(page.getByRole('dialog')).toContainText('No new backgrounds left today')
  await button(page, 'Close').last().click()
  reply.status = 502
  await button(page, 'Background').click()
  await expect(page.getByRole('dialog')).toContainText("Couldn't get this background")
  reply.status = 401
  await button(page, 'Try again').click()
  await expect(page.getByRole('dialog')).toContainText('Sign in to use Background')
  expect(asked).toHaveLength(3)
  await button(page, 'Not now').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('asks two questions, keeps the answers, and says when they are used up', async ({ page }) => {
  const reply: { status: number; body?: object } = { status: 200, body: { parts: PARTS } }
  const asked = await helper(page, reply)
  await page.goto('/#/entry/new')
  await button(page, 'Background').click()
  const box = page.getByLabel('Ask about Genesis 1', { exact: true })
  await expect(page.getByText('2 questions for this scripture')).toBeVisible()
  await expect(button(page, 'Ask')).toBeDisabled()

  reply.status = 502
  await box.fill('Who is us?')
  await button(page, 'Ask').click()
  await expect(page.getByRole('alert')).toContainText("wasn't counted")
  await expect(box).toHaveValue('Who is us?')
  reply.status = 200
  reply.body = { answer: 'Views differ.', left: 1 }
  await box.press('Enter')
  await expect(page.getByText('Views differ.')).toBeInViewport()
  await expect(page.getByText('1 question left')).toBeVisible()
  expect(asked.at(-1)).toEqual({ b: 'GEN', c1: 1, c2: 1, question: 'Who is us?' })

  await page.reload()
  await button(page, 'Background').click()
  await expect(page.getByText('Views differ.')).toBeVisible()
  reply.status = 429
  reply.body = { error: 'used' } // the second one was asked on another device
  await box.fill('And the light?')
  await button(page, 'Ask').click()
  await expect(page.getByText("You've asked both questions")).toBeVisible()
  await expect(box).toHaveCount(0)
})

test('says so when Background is not set up', async ({ page }) => {
  await helper(page, { status: 503 })
  await page.goto('/#/entry/new')
  await button(page, 'Background').click()
  await expect(page.getByRole('dialog')).toContainText("Background isn't ready yet")
})
