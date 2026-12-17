import { expect, test } from './fixtures'
import type { Page } from '@playwright/test'

const addTokens = async (page: Page, labels: readonly string[]) => {
  for (const label of labels) {
    await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  }
}

test('desktop learning flow exposes growth icons and celebrates completion', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.goto('/#/learn')

  await expect(page.getByRole('navigation', { name: '桌面主导航' }).locator('[data-icon]')).toHaveCount(4)
  await expect(page.locator('.growth-status--desktop [data-growth-kind]')).toHaveCount(4)

  await page.goto('/#/exercise/filtering/filter-1')
  await addTokens(page, ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000'])
  await page.getByRole('button', { name: '检查答案', exact: true }).click()

  await expect(page.locator('[data-reward-celebration]')).toHaveCount(1)
  await expect(page.locator('[data-reward-celebration] [data-growth-kind="xp"]')).toBeVisible()
  await expect(page.getByText('今日学习奖励：+10 宝石。', { exact: true })).toBeVisible()

  await page.goto('/#/stats')
  await expect(page.getByRole('heading', { name: '学习统计', exact: true })).toBeVisible()
  await expect(page.locator('.stats-grid [data-growth-kind]')).toHaveCount(4)
})
