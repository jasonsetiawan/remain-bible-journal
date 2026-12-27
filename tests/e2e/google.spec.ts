import { expect, test, type Browser, type Page } from '@playwright/test'
import { FakeGoogle } from '../fakeGoogle'

const editor = (page: Page) => page.getByLabel('Entry', { exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

/** A browser of its own, where Google's sign-in page is skipped and `person` decides who signs in. */
async function device(browser: Browser, google: FakeGoogle, person: { name: string }) {
  const context = await browser.newContext()
  const session: { name?: string } = {}
  await context.route('**/api/*', async (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop()
    if (action === 'signin') return route.fulfill({ json: { url: new URL('/api/callback', route.request().url()).toString() } })
    if (action === 'signout') session.name = undefined
    if (action === 'token') {
      return session.name
        ? route.fulfill({ json: { token: session.name, seconds: 3600, id: session.name, email: `${session.name}@example.com` } })
        : route.fulfill({ status: 401, json: {} })
    }
    if (action === 'callback') {
      session.name = person.name
      return route.fulfill({ status: 302, headers: { Location: '/#/sync/signed-in' } })
    }
    return route.fulfill({ json: {} })
  })
  await context.route('https://www.googleapis.com/**', async (route) => {
    const r = route.request()
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    return route.fulfill({ ...google.drive(r.method(), r.url(), (await r.allHeaders()).authorization ?? '', r.postData() ?? ''), headers: cors })
  })
  return { page: await context.newPage(), context, session }
}

async function write(page: Page, text: string) {
  await page.goto('/#/entry/new')
  await editor(page).fill(text)
  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { name: 'Journal', exact: true })).toBeVisible()
}
const synced = (page: Page) => expect(page.getByRole('heading', { name: 'Synced just now' })).toBeVisible({ timeout: 6_000 })
const openSync = (page: Page) => button(page, 'Sync and backup').click()

test('sign in, sync a second device both ways, and sign out', async ({ browser }) => {
  test.setTimeout(40_000)
  const google = new FakeGoogle()
  const sam = { name: 'sam' }
  const { page: phone } = await device(browser, google, sam)
  await write(phone, 'From the phone')
  await openSync(phone)
  await button(phone, 'Continue with Google').click()
  const ask = phone.getByRole('dialog')
  await expect(ask).toContainText('Save this journal to your account?')
  await expect(ask).toContainText('sam@example.com')
  await expect(ask).toContainText('Entries1')
  expect(google.folder('sam')).toEqual([]) // nothing is sent before the answer

  await button(phone, 'Cancel').click()
  await expect(button(phone, 'Continue with Google')).toBeVisible()
  await button(phone, 'Continue with Google').click()
  await button(phone, 'Save and sync').click()
  await synced(phone)
  expect(google.folder('sam')).toHaveLength(1)

  // A second device with an entry of its own
  const { page: pc } = await device(browser, google, sam)
  await write(pc, 'From the PC')
  await openSync(pc)
  await button(pc, 'Continue with Google').click()
  await expect(pc.getByRole('dialog')).toContainText('Together2 entries')
  await expect(pc.getByText('becomes #2')).toBeVisible()
  await button(pc, 'Put together').click()
  await synced(pc)
  await button(pc, 'Back to Journal').click()
  await expect(pc.locator('.entry')).toHaveCount(2)

  // New writing syncs by itself
  await write(pc, 'Written later')
  await expect.poll(() => google.folder('sam').some((f) => f.content.includes('Written later')), { timeout: 8_000 }).toBe(true)
  await button(phone, 'Sync now').click()
  await synced(phone)
  await button(phone, 'Back to Journal').click()
  await expect(phone.locator('.entry')).toHaveCount(3)

  // Signing out empties the device, and an empty device gets everything back without questions
  await openSync(phone)
  await button(phone, 'Sign out').click()
  await expect(phone.getByRole('dialog')).toContainText('removed from this device')
  await phone.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click()
  await expect(phone.getByText('Your first entry starts here')).toBeVisible()
  await button(phone, 'Continue with Google').click()
  await expect(phone.locator('.entry')).toHaveCount(3)
})

test('two people on one device never see each other’s journal', async ({ browser }) => {
  const google = new FakeGoogle()
  const person = { name: 'sam' }
  const { page } = await device(browser, google, person)
  await write(page, 'Sam only')
  await openSync(page)
  await button(page, 'Continue with Google').click()
  await button(page, 'Save and sync').click()
  await synced(page)
  // Sam leaves something half written
  await page.goto('/#/entry/new')
  await editor(page).fill('Half of a secret')
  await page.goto('/#/sync')
  await button(page, 'Sign out').click()
  await expect(page.getByRole('dialog')).toContainText("haven't saved yet")
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByText('Your first entry starts here')).toBeVisible()

  person.name = 'kim'
  await button(page, 'Continue with Google').click()
  await expect(page.getByText('kim@example.com')).toBeVisible()
  await synced(page)
  await button(page, 'Back to Journal').click()
  await expect(page.locator('.entry')).toHaveCount(0)
  await button(page, 'New entry').click()
  await expect(editor(page)).toHaveText('')
  expect(google.folder('kim').some((f) => f.content.includes('Sam only'))).toBe(false)
  expect(google.folder('sam').some((f) => f.content.includes('Sam only'))).toBe(true)
})

test('offline, an ended sign-in, and the wrong account keep the journal safe', async ({ browser }) => {
  test.setTimeout(40_000)
  const google = new FakeGoogle()
  const person = { name: 'sam' }
  const { page, context, session } = await device(browser, google, person)
  await write(page, 'One')
  await openSync(page)
  await button(page, 'Continue with Google').click()
  await button(page, 'Save and sync').click()
  await synced(page)

  await context.unroute('**/api/*', undefined).catch(() => undefined)
  await context.route('**/api/*', (route) => route.abort('internetdisconnected'), { times: 50 })
  await context.route('https://www.googleapis.com/**', (route) => route.abort('internetdisconnected'), { times: 50 })
  await write(page, 'Two')
  await openSync(page)
  await expect(page.getByRole('heading', { name: 'Waiting for internet' })).toBeVisible({ timeout: 6_000 })
  await expect(page.getByText('1 change is saved on this device')).toBeVisible()
  await button(page, 'Sign out').click()
  await expect(page.getByRole('dialog')).toContainText("1 change isn't synced yet")
  await button(page, 'Cancel').click()

  // Once exported, it may go
  await button(page, 'Sign out').click()
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Export journal' }).click()
  await download
  await button(page, 'Sign out').click()
  await expect(page.getByRole('dialog')).toContainText('only in the file you exported')
  await button(page, 'Cancel').click()
  void session

  const second = await device(browser, google, person)
  const p = second.page
  await p.goto('/')
  await button(p, 'Continue with Google').click()
  await expect(p.locator('.entry')).toHaveCount(1)
  second.session.name = undefined // Google ends the sign-in
  await p.reload()
  const card = p.getByRole('heading', { name: 'Sign in to keep syncing' })
  await expect(card).toBeVisible()
  await expect(p.locator('.entry')).toHaveCount(1)
  person.name = 'kim'
  await button(p, 'Sign in').click()
  await button(p, 'Sign in again').click()
  await expect(p.getByRole('heading', { name: "That's a different Google account" })).toBeVisible()
  expect(google.folder('kim')).toEqual([])
  person.name = 'sam'
  await button(p, 'Sign in again').click()
  await synced(p)
})

test('an edit arriving from another device while an entry is open keeps both', async ({ browser }) => {
  test.setTimeout(30_000)
  const google = new FakeGoogle()
  const sam = { name: 'sam' }
  const a = (await device(browser, google, sam)).page
  const b = (await device(browser, google, sam)).page
  await write(a, 'Start')
  await openSync(a)
  await button(a, 'Continue with Google').click()
  await button(a, 'Save and sync').click()
  await synced(a)
  await b.goto('/')
  await button(b, 'Continue with Google').click()
  await b.locator('.entry').click()
  await editor(b).fill('From B')
  await a.goto('/#/')
  await a.locator('.entry').click()
  await editor(a).fill('From A')
  await button(a, 'Save').click()
  await expect.poll(() => google.folder('sam').some((f) => f.content.includes('From A')), { timeout: 8_000 }).toBe(true)
  await b.reload() // syncs, and the draft comes back
  await expect(editor(b)).toHaveText('From B')
  await expect.poll(() => b.evaluate(() => new Promise<string>((done) => {
    const open = indexedDB.open('bible-journal-2')
    open.onsuccess = () => {
      const all = open.result.transaction('entries').objectStore('entries').getAll()
      all.onsuccess = () => { open.result.close(); done(JSON.stringify(all.result)) }
    }
  })), { timeout: 8_000 }).toContain('From A')
  await expect(editor(b)).toHaveText('From B')
  await button(b, 'Save').click()
  await expect(b.locator('.entry')).toHaveCount(2)
  await expect(b.getByText('Second version, edited on another device')).toBeVisible()
})

test('where sign-in is not set up, it says so and the rest works', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Continue with Google').click()
  await expect(page.getByRole('alert')).toContainText("isn't available here")
  await button(page, 'Back to Journal').click()
  await expect(page.getByText('Your first entry starts here')).toBeVisible()
})
