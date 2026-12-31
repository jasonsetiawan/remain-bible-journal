import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const plan = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}`) })
const dialog = (page: Page) => page.getByRole('dialog')

test('choose a plan, read and write through it, and switch with a warning', async ({ page }) => {
  await page.goto('/#/tracker')
  await button(page, 'Choose a plan').click()
  await plan(page, 'The Gospels').click()
  await expect(dialog(page)).toContainText('Day 1Matthew 1–2')
  await button(page, 'Start plan').click()
  await expect(page.getByText('Day 1 of 30')).toBeVisible()

  // Marking it as read ticks the chapters, and can be undone
  await button(page, 'Mark as read').click()
  await expect(page.getByText('Day 1 done')).toBeVisible()
  await expect(page.getByText('2 of 1,189 chapters')).toBeVisible()
  await button(page, 'Undo').click()
  await expect(page.getByText('Day 1 of 30')).toBeVisible()
  await expect(page.getByText('0 of 1,189 chapters')).toBeVisible()

  // Writing about it finishes the day and comes back here
  await button(page, 'Write').click()
  await expect(button(page, 'Matthew 1–2')).toBeVisible()
  await page.getByLabel('Entry', { exact: true }).fill('A long family line.')
  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { name: 'Tracker' })).toBeVisible()
  await expect(page.getByText('Day 2 of 30')).toBeVisible()

  // The Journal shows the next reading, and + starts with it
  await page.getByRole('link', { name: 'Journal' }).click()
  await expect(page.getByText('The Gospels, day 2 of 30')).toBeVisible()
  await button(page, 'New entry').click()
  await expect(button(page, 'Matthew 3–5')).toBeVisible()
  await button(page, 'Close').click()

  await page.goto('/#/plans')
  await plan(page, 'Psalms').click()
  await expect(dialog(page)).toContainText("From now on, you'll follow Psalms instead of The Gospels. Are you sure?")
  await expect(dialog(page)).toContainText('day 2 of 30, is saved')
  await button(page, 'Keep current plan').click()
  await expect(page.getByText('On this plan, day 2 of 30')).toBeVisible()
  await plan(page, 'Psalms').click()
  await button(page, 'Switch plan').click()
  await expect(page.getByText('Day 1 of 60')).toBeVisible()
  await button(page, 'Plans').click()
  await expect(page.getByText('Saved at day 2 of 30')).toBeVisible()

  await plan(page, 'Psalms').click()
  await button(page, 'Stop plan').click()
  await expect(page.getByText('Follow a reading plan')).toBeVisible()
  await button(page, 'Choose a plan').click()
  await plan(page, 'The Gospels').click()
  await button(page, 'Continue from day 2').click()
  await expect(page.getByText('Day 2 of 30')).toBeVisible()
})

test('a finished plan says so, and the next scripture follows the journal again', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/#/plans')
  await plan(page, 'Proverbs').click()
  await button(page, 'Start plan').click()
  for (let day = 1; day <= 31; day++) {
    await button(page, 'Mark as read').click()
    await expect(page.getByText(`Day ${day} done`, { exact: true })).toBeVisible()
  }
  await expect(page.getByText('You finished this plan')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await button(page, 'New entry').click()
  await expect(button(page, 'Genesis 1')).toBeVisible()
})
