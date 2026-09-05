import { expect, test } from '@playwright/test'

test('mobile growth surfaces fit without hiding status or actions', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.goto('/#/stats')

  await expect(page.locator('.growth-status--compact')).toBeVisible()
  await expect(page.getByRole('region', { name: '本月学习记录' })).toBeVisible()
  await expect(page.getByRole('region', { name: '连续保护' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

  for (const button of [page.getByRole('button', { name: '上个月' }), page.getByRole('button', { name: '下个月' })]) {
    const box = await button.boundingBox()
    expect(box?.width).toBeGreaterThanOrEqual(44)
    expect(box?.height).toBeGreaterThanOrEqual(44)
  }

  await page.goto('/#/exercise/filtering/filter-1')
  await expect(page.locator('.growth-status--compact')).toBeVisible()
  await expect(page.getByRole('navigation', { name: '移动主导航' })).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})
