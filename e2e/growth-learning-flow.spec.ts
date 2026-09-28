import { expect, test } from '@playwright/test'

test('desktop learner can inspect daily growth, calendar and streak protection', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.goto('/#/learn')

  await expect(page.getByRole('region', { name: '成长状态' }).filter({ visible: true })).toBeVisible()
  for (const metric of await page.locator('.growth-status--desktop .growth-metric').all()) {
    const buddy = await metric.locator('.growth-buddy').boundingBox()
    const value = await metric.locator('.growth-metric__value').boundingBox()
    expect(buddy).not.toBeNull()
    expect(value).not.toBeNull()
    if (!buddy || !value) continue
    expect(buddy.y + buddy.height).toBeLessThanOrEqual(value.y)
  }
  await expect(page.getByRole('region', { name: '今天还差一次正确完成' })).toBeVisible()
  await page.getByRole('link', { name: '学习统计' }).first().click()

  await expect(page.getByRole('heading', { name: '学习统计' })).toBeVisible()
  for (const metric of ['stats-xp', 'stats-gems', 'stats-streak', 'stats-freezes', 'stats-completed', 'stats-first-try']) {
    await expect(page.getByTestId(metric)).toBeVisible()
  }
  await expect(page.getByTestId('calendar-cell')).toHaveCount(42)
  await expect(page.getByRole('heading', { name: /年\d+月/ })).toBeVisible()
  await expect(page.getByRole('button', { name: '下个月' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '宝石不足，无法兑换' })).toBeDisabled()
})
