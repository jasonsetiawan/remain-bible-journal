import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const parts = (word: string) => Array.from({ length: 5 }, (_, i) => `${word} ${i + 1}`)

async function choose(page: Page, setting: RegExp, language: string) {
  await page.getByRole('button', { name: setting }).click()
  await page.getByRole('dialog').getByRole('button', { name: language, exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('the app switches to Indonesian and back, and never changes the writing', async ({ page }) => {
  await page.route('**/api/*', (route) => route.fulfill({ status: 401, json: {} }))
  await page.goto('/#/entry/new')
  await page.getByLabel('Title').fill('Journal')
  await page.getByLabel('Entry', { exact: true }).fill('Save this, Today.')
  await button(page, 'Save').click()
  await button(page, 'Settings').click()
  await choose(page, /^App language/, 'Bahasa Indonesia')
  await expect(page.getByRole('heading', { name: 'Pengaturan' })).toBeVisible()
  await button(page, 'Kembali ke Jurnal').click()
  await expect(page.getByRole('heading', { name: 'Jurnal', exact: true })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'id')
  await expect(page.getByText('#1 Journal')).toBeVisible()
  await expect(page.getByText('Save this, Today.')).toBeVisible()
  await expect(page.getByText('Kejadian 1')).toBeVisible()

  await page.reload() // remembered
  await button(page, 'Tulis entri').click()
  await expect(button(page, 'Kejadian 2')).toBeVisible()
  await button(page, 'Kejadian 2').click()
  await button(page, 'Kembali ke daftar kitab').click()
  await button(page, 'Mazmur').click()
  await button(page, 'Pasal 51').click()
  await button(page, 'Pilih ayat').click()
  await button(page, 'Ayat 20').click()
  await button(page, 'Ayat 21').click() // the numbering of Terjemahan Baru
  await button(page, 'Pakai Mazmur 51:20–21').click()
  await page.getByLabel('Entri', { exact: true }).fill('Sion')
  await button(page, 'Simpan').click()
  await expect(page.getByText('Mazmur 51:20–21')).toBeVisible()

  await button(page, 'Pengaturan').click()
  await expect(page.getByRole('link', { name: 'Tentang dan privasi' })).toHaveAttribute('href', './tentang.html')
  await choose(page, /^Bahasa aplikasi/, 'English')
  await button(page, 'Back to Journal').click()
  await expect(page.getByText('Psalm 51:20–21')).toBeVisible()
})

test('Background has its own language, and keeps both', async ({ page }) => {
  const asked: { lang?: string }[] = []
  await page.route('**/api/*', (route) => {
    if (!route.request().url().endsWith('/background')) return route.fulfill({ status: 401, json: {} })
    asked.push(route.request().postDataJSON())
    return route.fulfill({ json: { parts: parts(asked.at(-1)!.lang === 'id' ? 'Bagian' : 'Part') } })
  })
  const look = async (heading: string, text: string) => {
    await page.goto('/#/entry/new')
    await button(page, 'Background').click()
    await expect(page.getByRole('dialog')).toContainText('Background on Genesis 1')
    await expect(page.getByRole('heading', { name: heading })).toBeVisible()
    await expect(page.getByRole('dialog')).toContainText(text)
    await button(page, 'Done').click()
    await page.goto('/#/sync')
  }
  await look('Who wrote it', 'Part 2')
  await choose(page, /^Background language/, 'Bahasa Indonesia')
  await look('Siapa penulisnya', 'Bagian 2')
  await choose(page, /^Background language/, 'Same as app')
  await look('Who wrote it', 'Part 2')
  expect(asked.map((a) => a.lang)).toEqual([undefined, 'id'])
})

test.describe('on an Indonesian device', () => {
  test.use({ locale: 'id-ID' })
  test('the app starts in Indonesian, and its privacy page opens', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('Entri pertamamu dimulai di sini')).toBeVisible()
    await page.getByRole('link', { name: 'Tentang dan privasi' }).click()
    await expect(page.getByRole('heading', { name: 'Yang disimpan server' })).toBeVisible()
    await page.getByRole('link', { name: 'Kembali ke Remain' }).click()
    await expect(page.getByText('Entri pertamamu dimulai di sini')).toBeVisible()
  })
})
