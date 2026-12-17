import { expect, test } from './fixtures'

test('mobile growth surfaces fit without hiding status or actions', async ({ page }) => {
  await page.goto('/#/learn')
  await page.evaluate(() => localStorage.clear())
  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()
  await page.goto('/#/stats')

  await expect(page.locator('.growth-status--compact')).toBeVisible()
  for (const metric of await page.locator('.growth-status--compact .growth-metric').all()) {
    const buddy = await metric.locator('.growth-buddy').boundingBox()
    const value = await metric.locator('.growth-metric__value').boundingBox()
    expect(buddy).not.toBeNull()
    expect(value).not.toBeNull()
    if (!buddy || !value) continue
    expect(buddy.y + buddy.height).toBeLessThanOrEqual(value.y)
  }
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
