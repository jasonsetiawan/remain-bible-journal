import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const editor = (page: Page) => page.getByLabel('Entry', { exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function write(page: Page, text: string, title = '') {
  await page.goto('/#/entry/new')
  if (title) await page.getByLabel('Title').fill(title)
  await editor(page).fill(text)
  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { name: 'Journal', exact: true })).toBeVisible()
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
  await expect(editor(page)).toHaveText('Half a thought')
  await page.goBack()
  await button(page, 'New entry').click()
  await expect(editor(page)).toHaveText('Half a thought')
  await button(page, 'Close').click()
  await button(page, 'Keep writing').click()
  await expect(editor(page)).toHaveText('Half a thought')
  await button(page, 'Close').click()
  await button(page, 'Discard').click()
  await button(page, 'New entry').click()
  await expect(editor(page)).toHaveText('')
})

test('formats text and keeps it after saving', async ({ page }) => {
  await page.goto('/#/entry/new')
  const area = editor(page)
  await area.click()
  await button(page, 'Heading').click()
  await expect(button(page, 'Heading')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.type('Remain')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Not ')
  await button(page, 'Bold').click()
  await page.keyboard.type('strive')
  await button(page, 'Bold').click()
  await button(page, 'Italic').click()
  await page.keyboard.type(' at all')
  await button(page, 'Italic').click()
  await page.keyboard.press('Enter')
  await button(page, 'List').click()
  await page.keyboard.type('one')
  await page.keyboard.press('Enter')
  await page.keyboard.type('two')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await button(page, 'Quote').click()
  await page.keyboard.type('I am the vine')
  const check = async () => {
    await expect(area.locator('h2')).toHaveText('Remain')
    await expect(area.locator('strong')).toHaveText('strive')
    await expect(area.locator('em')).toHaveText(' at all')
    await expect(area.locator('li')).toHaveText(['one', 'two'])
    await expect(area.locator('blockquote')).toHaveText('I am the vine')
  }
  await check()
  await page.reload()
  await check()
  await button(page, 'Save').click()
  await expect(page.locator('.excerpt')).toHaveText('Remain Not strive at all one two I am the vine')
  await page.locator('.entry').click()
  await check()
  await button(page, 'Close').click()
  await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible() // unchanged, so it doesn't ask
})

test('opens entries written before formatting unchanged', async ({ page }) => {
  await write(page, 'x')
  await page.evaluate(() => new Promise<void>((done, fail) => {
    const open = indexedDB.open('bible-journal-2')
    open.onsuccess = () => {
      const store = open.result.transaction('entries', 'readwrite').objectStore('entries')
      const all = store.getAll()
      all.onsuccess = () => {
        const { format: _, ...old } = all.result[0]
        const put = store.put({ ...old, text: '# plain\n- 2 * 3 * 4' })
        put.onsuccess = () => { open.result.close(); done() }
        put.onerror = fail
      }
    }
  }))
  await page.goto('/')
  await page.reload()
  await expect(page.locator('.excerpt')).toHaveText('# plain - 2 * 3 * 4')
  await page.locator('.entry').click()
  await expect(editor(page).locator('p')).toHaveText(['# plain', '- 2 * 3 * 4'])
  await expect(editor(page).locator('h2, li, em')).toHaveCount(0)
})

test('streak: grows today, and a late entry from the calendar repairs it', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 22, 9))
  await write(page, 'Tuesday')
  await page.clock.setFixedTime(new Date(2026, 11, 24, 9))
  await page.goto('/#/tracker')
  await page.goto('/#/')
  await expect(button(page, '0 day streak. Open calendar')).toContainText('Write today to start again')
  await write(page, 'Thursday')
  await expect(button(page, '1 day streak. Open calendar')).toContainText('You wrote today')
  await button(page, '1 day streak. Open calendar').click()
  await expect(button(page, 'Next month')).toBeDisabled()
  await expect(button(page, '25 December, write an entry')).toBeDisabled()
  await button(page, '23 December, write an entry').click()
  await expect(button(page, 'Wed, 23 Dec')).toBeVisible()
  await editor(page).fill('Wednesday, late')
  await button(page, 'Save').click()
  await button(page, '3 day streak. Open calendar').click()
  await expect(page.getByRole('dialog')).toContainText('Longest3')
  await button(page, '22 December, open entry').click()
  await expect(editor(page)).toHaveText('Tuesday')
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
  await button(page, 'Check all').click()
  await expect(page.getByText('50 of 50 chapters read')).toBeVisible()
  await expect(button(page, 'Check all')).toBeDisabled()
  await button(page, 'Undo').click()
  await expect(page.getByText('2 of 50 chapters read')).toBeVisible()

  // Uncheck all leaves the chapter from the journal, and can be undone too
  await button(page, 'Check all').click()
  await expect(page.getByText('50 of 50 chapters read')).toBeVisible()
  await button(page, 'Uncheck all').click()
  await expect(page.getByText('1 of 50 chapters read')).toBeVisible()
  await expect(button(page, 'Uncheck all')).toBeDisabled()
  await button(page, 'Undo').click()
  await expect(page.getByText('50 of 50 chapters read')).toBeVisible()
  await button(page, 'Uncheck all').click()
  await button(page, 'Chapter 2').click()
  await expect(page.getByText('2 of 50 chapters read')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByText('2 of 1,189 chapters')).toBeVisible()
})

/** A noisy picture of the given size, which is hard to compress. */
const picture = async (page: Page, width: number, height: number) => Buffer.from(await page.evaluate(([w, h]) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const c = canvas.getContext('2d')!
  for (let y = 0; y < h!; y += 4) for (let x = 0; x < w!; x += 4) {
    c.fillStyle = `hsl(${Math.random() * 360} 60% 50%)`
    c.fillRect(x, y, 4, 4)
  }
  return canvas.toDataURL('image/png').split(',')[1]!
}, [width, height]), 'base64')
const photoCount = (page: Page) => page.evaluate(() => new Promise<number>((done) => {
  const open = indexedDB.open('bible-journal-2')
  open.onsuccess = () => {
    const count = open.result.transaction('photos').objectStore('photos').count()
    count.onsuccess = () => { open.result.close(); done(count.result) }
  }
}))

test('photos: added, shrunk, kept in a draft, listed, sent to another device and removed', async ({ page, browser }) => {
  await page.goto('/#/entry/new')
  const area = editor(page)
  const input = page.locator('input[type=file]')
  await input.setInputFiles({ name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture') })
  await expect(page.getByRole('alert')).toContainText("couldn't be opened")
  await area.click()
  await page.keyboard.type('Above')
  await input.setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: await picture(page, 2400, 1200) })
  const img = area.getByAltText('Your photo')
  await expect(img).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.keyboard.type('Below')
  await expect(area.locator('p')).toHaveText(['Above', 'Below'])
  const [chars, ratio] = await img.evaluate((el: HTMLImageElement) => [el.src.length, el.naturalWidth / el.naturalHeight])
  expect(chars).toBeLessThanOrEqual(400_000)
  expect(ratio).toBeCloseTo(2, 1)

  await page.reload()
  await expect(img).toBeVisible()
  await button(page, 'Save').click()
  await expect(page.locator('.entry').getByAltText('Has a photo')).toBeVisible()
  await expect(page.locator('.excerpt')).toHaveText('Above Below')

  await page.goto('/#/sync')
  const download = page.waitForEvent('download')
  await button(page, 'Export journal').click()
  const other = await (await browser.newContext()).newPage()
  await other.goto('/#/sync')
  await other.locator('input[type=file]').setInputFiles(await (await download).path())
  await expect(other.getByRole('dialog')).toContainText('New photos1')
  await button(other, 'Import').click()
  await button(other, 'Back to Journal').click()
  await other.locator('.entry').click()
  await expect(editor(other).getByAltText('Your photo')).toBeVisible()

  await page.goto('/#/')
  await page.locator('.entry').click()
  await button(page, 'Remove photo').click()
  await expect(img).toHaveCount(0)
  await button(page, 'Save').click()
  await expect(page.locator('.entry')).toBeVisible()
  await expect(page.locator('.thumb')).toHaveCount(0)
  await expect.poll(() => photoCount(page)).toBe(0)
})

test('a photo alone can be saved, and opening it is not a change', async ({ page }) => {
  await page.goto('/#/entry/new')
  await page.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: await picture(page, 40, 80) })
  await expect(editor(page).getByAltText('Your photo')).toBeVisible()
  await button(page, 'Save').click()
  await page.locator('.entry').click()
  await editor(page).locator('p').click() // the empty line to type on
  await button(page, 'Close').click()
  await expect(page.getByRole('heading', { name: 'Journal', exact: true })).toBeVisible()

  // Discarding a new entry leaves no picture behind
  await button(page, 'New entry').click()
  await page.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: await picture(page, 40, 80) })
  await expect(editor(page).getByAltText('Your photo')).toBeVisible()
  await expect(button(page, 'Save')).toBeEnabled()
  await button(page, 'Close').click()
  await button(page, 'Discard').click()
  await expect.poll(() => photoCount(page)).toBe(1)
})

test('reminds you to back up after 10 entries, and Later hides it for a week', async ({ page }) => {
  test.setTimeout(30_000)
  const card = page.getByRole('heading', { name: 'Back up your journal' })
  await page.clock.setFixedTime(new Date(2026, 11, 1, 9))
  for (let i = 1; i <= 9; i++) await write(page, `Entry ${i}`)
  await expect(page.locator('.entry')).toHaveCount(9)
  await expect(card).toHaveCount(0)
  await write(page, 'Entry 10')
  await expect(card).toBeVisible()
  await expect(page.getByText("You've written 10 entries and never exported them.")).toBeVisible()
  await button(page, 'Later').click()
  await expect(card).toHaveCount(0)
  await page.clock.setFixedTime(new Date(2026, 11, 7, 9))
  await page.reload()
  await expect(page.locator('.entry')).toHaveCount(10)
  await expect(card).toHaveCount(0)
  await page.clock.setFixedTime(new Date(2026, 11, 8, 10))
  await page.reload()
  await expect(card).toBeVisible()
  await button(page, 'Export').click()
  const download = page.waitForEvent('download')
  await button(page, 'Export journal').click()
  await download
  await button(page, 'Back to Journal').click()
  await expect(page.locator('.entry')).toHaveCount(10)
  await expect(card).toHaveCount(0)
})

test('search: by word, book and scripture, and returns to the results', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Your first entry starts here')).toBeVisible()
  await expect(button(page, 'Search')).toHaveCount(0)
  await write(page, 'He washed their feet, knowing what was coming', 'Serve') // Genesis 1
  await write(page, 'A quiet morning') // Genesis 2
  await button(page, 'Search').click()
  const box = page.getByLabel('Search your journal')
  const found = page.locator('.entry')
  await expect(box).toBeFocused()
  await button(page, 'Genesis 2').click()
  await expect(box).toHaveValue('Genesis')
  await expect(found).toHaveCount(2)
  await box.fill('gen 2')
  await expect(found).toHaveCount(1)
  await expect(found.locator('mark')).toHaveText('Genesis 2')
  await box.fill('serve')
  await expect(found).toContainText('#1 Serve')
  await box.fill('know')
  await expect(found.locator('mark')).toHaveText('knowing')

  await found.click()
  await editor(page).fill('Still knowing')
  await button(page, 'Save').click()
  await expect(box).toHaveValue('know')
  await expect(found).toContainText('Still knowing')
  await found.click()
  await expect(editor(page)).toBeVisible()
  await page.goBack()
  await expect(box).toHaveValue('know')
  await box.fill('sabbath')
  await expect(page.getByText('Nothing for "sabbath"')).toBeVisible()
  await button(page, 'Clear').click()
  await expect(box).toBeFocused()
  await box.fill('know')
  await button(page, 'Back to Journal').click()
  await button(page, 'Search').click()
  await expect(box).toHaveValue('')
})

test('exports on one device and imports on another, fixing a shared number', async ({ browser }) => {
  const phone = await (await browser.newContext()).newPage()
  const pc = await (await browser.newContext()).newPage()
  await write(phone, 'Written first')
  await write(pc, 'Written second')

  await phone.getByRole('button', { name: 'Settings' }).click()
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
  for (const path of ['', 'tracker', 'sync', 'search', 'entry/new']) {
    await page.goto(`/#/${path}`)
    await expect(page.locator(path === 'search' ? 'form' : 'h1').first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(320)
  }
  await button(page, 'Genesis 2').click()
  await expect(button(page, 'Use Genesis 2')).toBeInViewport()
  await page.goto('/#/tracker')
  await page.getByRole('button', { name: /^Genesis/ }).click()
  await button(page, 'Check all').click()
  await expect(button(page, 'Undo')).toBeInViewport()
  await expect(button(page, 'Uncheck all')).toBeInViewport({ ratio: 1 })
  await page.goto('/#/')
  await page.locator('.streak').click()
  // Every day fits across, Sunday included
  expect(await page.locator('.calendar').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
})

test('about and privacy: linked from the empty journal and from Settings', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  for (const from of ['/', '/#/sync']) {
    await page.goto(from)
    await page.getByRole('link', { name: 'About and privacy' }).click()
    await expect(page.getByRole('heading', { name: 'What Remain uses from Google' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await page.getByRole('link', { name: 'Back to Remain' }).click()
    await expect(page.getByRole('heading', { name: 'Journal', exact: true })).toBeVisible()
  }
})

test('shows its version in Settings and on both privacy pages', async ({ page }) => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
  for (const [path, text] of [['/#/sync', 'Version'], ['/about.html', 'Version'], ['/tentang.html', 'Versi']]) {
    await page.goto(path!)
    await expect(page.getByText(`${text} ${version}`, { exact: true })).toBeVisible()
  }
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
    await page.goto('/#/sync')
    await page.getByRole('link', { name: 'About and privacy' }).click()
    await expect(page.getByRole('heading', { name: 'Your journal is yours' })).toBeVisible()
    expect(await page.evaluate(() => document.fonts.check('16px "Inter Variable"'))).toBe(true)
  })
})

test('a note has no scripture or number, counts for the streak, and can become an entry', async ({ page }) => {
  await write(page, 'With scripture')
  await button(page, 'New entry').click()
  await expect(page.getByRole('heading', { name: '#2' })).toBeVisible()
  await button(page, 'Remove Genesis 2').click()
  await expect(page.getByRole('heading', { name: 'Note:' })).toBeVisible()
  await expect(button(page, 'Background')).toHaveCount(0)
  await editor(page).fill('Just a day')
  await page.reload() // the draft remembers it's a note
  await expect(page.getByRole('heading', { name: 'Note:' })).toBeVisible()
  await button(page, 'Save').click()
  await expect(page.getByText(/^1 entry and 1 note in/)).toBeVisible()
  await expect(page.locator('.entry').first()).toContainText('Note')

  // Alone, a note still makes a streak and opens from the calendar
  await page.getByText('With scripture').click()
  await button(page, 'Delete entry').click()
  await button(page, 'Delete').click()
  await expect(page.getByText(/^1 note in/)).toBeVisible()
  await expect(button(page, '1 day streak. Open calendar')).toContainText('You wrote today')
  await button(page, '1 day streak. Open calendar').click()
  await page.getByRole('button', { name: /open entry$/ }).click()
  await expect(editor(page)).toHaveText('Just a day')

  await button(page, 'Add scripture').click()
  await button(page, 'Ruth').click()
  await button(page, 'Chapter 1').click()
  await button(page, 'Use Ruth 1').click()
  await expect(page.getByRole('heading', { name: '#1' })).toBeVisible()
  await button(page, 'Save').click()
  await expect(page.getByText(/^1 entry in/)).toBeVisible()
  await expect(page.getByText('Ruth 1')).toBeVisible()
})
