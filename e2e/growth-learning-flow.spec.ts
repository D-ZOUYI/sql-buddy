import { expect, test } from './fixtures'

test('desktop learner can inspect daily growth, calendar and streak protection', async ({ page }) => {
  await page.setViewportSize({ width: 1015, height: 686 })
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.goto('/#/learn')

  const growth = page.getByRole('region', { name: '成长状态' }).filter({ visible: true })
  await expect(growth.getByRole('heading', { name: '成长状态' })).toBeVisible()
  const metrics = growth.locator('.growth-metric')
  await expect(metrics).toHaveCount(4)
  let previousBottom = 0
  for (const metric of await metrics.all()) {
    const row = await metric.boundingBox()
    const buddy = await metric.locator('.growth-buddy').boundingBox()
    const label = await metric.locator('.growth-metric__label').boundingBox()
    const value = metric.locator('.growth-metric__value')
    const valueBox = await value.boundingBox()
    if (!row || !buddy || !label || !valueBox) throw new Error('成长指标应完整显示')
    expect(row.y).toBeGreaterThanOrEqual(previousBottom)
    expect(buddy.x + buddy.width).toBeLessThan(label.x)
    expect(label.x + label.width).toBeLessThan(valueBox.x)
    expect(await value.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    previousBottom = row.y + row.height
  }
  await expect(page.getByRole('region', { name: '今天还差一次正确完成' })).toBeVisible()
  await growth.getByRole('link', { name: /宝石，前往学习统计/ }).click()

  await expect(page.getByRole('heading', { name: '学习统计' })).toBeVisible()
  for (const metric of ['stats-xp', 'stats-gems', 'stats-streak', 'stats-freezes', 'stats-completed', 'stats-first-try']) {
    await expect(page.getByTestId(metric)).toBeVisible()
  }
  await expect(page.getByTestId('calendar-cell')).toHaveCount(42)
  await expect(page.getByRole('heading', { name: /年\d+月/ })).toBeVisible()
  await expect(page.getByRole('button', { name: '下个月' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '宝石不足，无法兑换' })).toBeDisabled()
})
