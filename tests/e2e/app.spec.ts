import { expect, test, type Page } from '@playwright/test'

const editor = (page: Page) => page.getByLabel('Entry', { exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function write(page: Page, text: string, title = '') {
  await page.goto('/#/entry/new')
  if (title) await page.getByLabel('Title').fill(title)
  await editor(page).fill(text)
  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible()
}

test('first entry: number, title, passages, then the next suggestion', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Your first entry starts here')).toBeVisible()
  await button(page, 'New entry').click()
  await expect(page.getByRole('heading', { name: '#1' })).toBeVisible()
  await expect(button(page, 'Save')).toBeDisabled()
  await page.getByLabel('Title').fill('Journey started')

  // Change Genesis 1 to John 15-16
  await button(page, 'Genesis 1').click()
  await button(page, 'Back to books').click()
  await button(page, 'New Testament').click()
  await button(page, 'John').click()
  await expect(button(page, 'Pick a chapter')).toBeDisabled()
  await button(page, 'Chapter 15').click()
  await button(page, 'Chapter 16').click()
  await button(page, 'Use John 15–16').click()

  // Add Psalm 80:8-19
  await button(page, 'Add another passage').click()
  await button(page, 'Old Testament').click()
  await button(page, 'Psalms').click()
  await button(page, 'Chapter 80').click()
  await button(page, 'Choose verses').click()
  await button(page, 'Verse 8').click()
  await button(page, 'Verse 19').click()
  await button(page, 'Use Psalm 80:8–19').click()

  await editor(page).fill('Here we go')
  await button(page, 'Save').click()
  await expect(page.getByText('#1 Journey started')).toBeVisible()
  await expect(page.getByText('John 15–16 · Psalm 80:8–19')).toBeVisible()
  await expect(page.getByText(/^1 entry in/)).toBeVisible()

  await button(page, 'New entry').click()
  await expect(page.getByRole('heading', { name: '#2' })).toBeVisible()
  await expect(button(page, 'John 17')).toBeVisible()
})

test('changes the date, and edits, removes a passage from and deletes an entry', async ({ page }) => {
  await write(page, 'Original')
  await page.getByText('Original').click()
  await page.getByRole('button', { name: /^Today/ }).click()
  await button(page, 'Previous month').click()
  await page.getByRole('button', { name: /^1 / }).click()
  await expect(page.getByRole('button', { name: /^Today/ })).toHaveCount(0)
  await button(page, 'Add another passage').click()
  await button(page, 'Ruth').click()
  await button(page, 'Chapter 2').click()
  await button(page, 'Use Ruth 2').click()
  await button(page, 'Genesis 1').click()
  await button(page, 'Remove').click()
  await editor(page).fill('Changed')
  await button(page, 'Save').click()
  await expect(page.getByText('Changed')).toBeVisible()
  await expect(page.getByText('Ruth 2')).toBeVisible()
  await expect(page.getByText('Genesis 1')).toHaveCount(0)

  await page.getByText('Changed').click()
  await button(page, 'Delete entry').click()
  await button(page, 'Delete').click()
  await expect(page.getByText('Your first entry starts here')).toBeVisible()
})

test('never loses unsaved writing, and asks before discarding', async ({ page }) => {
  await page.goto('/')
  await button(page, 'New entry').click()
  await editor(page).fill('Half a thought')
  await page.reload()
  await expect(editor(page)).toHaveValue('Half a thought')
  await page.goBack()
  await button(page, 'New entry').click()
  await expect(editor(page)).toHaveValue('Half a thought')
  await button(page, 'Close').click()
  await button(page, 'Keep writing').click()
  await expect(editor(page)).toHaveValue('Half a thought')
  await button(page, 'Close').click()
  await button(page, 'Discard').click()
  await button(page, 'New entry').click()
  await expect(editor(page)).toHaveValue('')
})

test('tracker follows the journal and ticks by hand, with undo', async ({ page }) => {
  await write(page, 'In the beginning')
  await page.getByRole('link', { name: 'Tracker' }).click()
  await expect(page.getByText('1 of 1,189 chapters')).toBeVisible()
  await expect(page.getByText('0.1%').first()).toBeVisible()
  await button(page, 'Mark all of Exodus as read').click()
  await expect(page.getByText('41 of 1,189 chapters')).toBeVisible()
  await button(page, 'Undo').click()
  await expect(page.getByText('1 of 1,189 chapters')).toBeVisible()

  await page.getByRole('button', { name: /^Genesis/ }).click()
  await expect(button(page, 'Chapter 1, read in your journal')).toBeDisabled()
  await button(page, 'Chapter 2').click()
  await expect(button(page, 'Chapter 2')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Mark all').click()
  await expect(page.getByText('50 of 50 chapters read')).toBeVisible()
  await button(page, 'Undo').click()
  await expect(page.getByText('2 of 50 chapters read')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByText('2 of 1,189 chapters')).toBeVisible()
})

test('exports on one device and imports on another, fixing a shared number', async ({ browser }) => {
  const phone = await (await browser.newContext()).newPage()
  const pc = await (await browser.newContext()).newPage()
  await write(phone, 'Written first')
  await write(pc, 'Written second')

  await phone.getByRole('button', { name: 'Export and import' }).click()
  await expect(phone.getByText('Last export: not yet')).toBeVisible()
  const download = phone.waitForEvent('download')
  await button(phone, 'Export journal').click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^bible-journal-\d{4}-\d\d-\d\d\.json$/)

  await pc.goto('/#/sync')
  await pc.locator('input[type=file]').setInputFiles({ name: 'photo.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await expect(pc.getByRole('alert')).toContainText("isn't a journal export")
  await pc.locator('input[type=file]').setInputFiles(await file.path())
  await expect(pc.getByText('Both devices have a #1')).toBeVisible()
  await expect(pc.getByText('becomes #2')).toBeVisible()
  await button(pc, 'Import').click()
  await expect(pc.getByText('Import finished.')).toBeVisible()
  await button(pc, 'Back to Journal').click()
  await expect(pc.locator('.entry').nth(0)).toContainText('#2')
  await expect(pc.locator('.entry').nth(0)).toContainText('Written second')
  await expect(pc.locator('.entry').nth(1)).toContainText('Written first')

  await pc.goto('/#/sync')
  await pc.locator('input[type=file]').setInputFiles(await file.path())
  await expect(pc.getByText('Nothing new in this file')).toBeVisible()
})

test('fits a 320px split-screen window', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 })
  await write(page, 'x'.repeat(200), 'A title that is much longer than the screen')
  for (const path of ['', 'tracker', 'sync', 'entry/new']) {
    await page.goto(`/#/${path}`)
    await expect(page.locator('h1').first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(320)
  }
  await button(page, 'Genesis 2').click()
  await expect(button(page, 'Use Genesis 2')).toBeInViewport()
})

test.describe('offline', () => {
  test.use({ serviceWorkers: 'allow' })
  test('opens and saves without a connection', async ({ page, context }) => {
    await page.goto('/')
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await context.setOffline(true)
    await page.reload()
    await write(page, 'Offline note')
    await expect(page.getByText('Offline note')).toBeVisible()
    expect(await page.evaluate(() => document.fonts.check('16px "Inter Variable"'))).toBe(true)
  })
})
