import { expect, test } from './fixtures'
import type { Page } from '@playwright/test'

const addTokens = async (page: Page, labels: readonly string[]) => {
  for (const label of labels) await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
}

test('learner corrects one marked clause and keeps retry XP after reload', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.goto('/#/learn')

  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()
  await page.getByRole('link', { name: '找出高薪员工' }).click()

  await addTokens(page, ['SELECT', 'salary', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000'])
  await page.getByRole('button', { name: '检查答案' }).click()

  const selectClause = page.locator('[data-clause="select"]')
  await expect(selectClause).toHaveAttribute('data-clause-status', 'token')
  await expect(selectClause).toContainText('状态：令牌不匹配')
  await expect(page.locator('[data-clause="from"]')).toHaveAttribute('data-clause-status', 'correct')
  await expect(page.locator('[data-clause="where"]')).toHaveAttribute('data-clause-status', 'correct')

  await page.getByRole('button', { name: /^删除 salary，SELECT 子句/ }).click()
  await page.getByRole('button', { name: '添加 employee_name', exact: true }).click()
  const employeeName = page.getByRole('group', { name: /^employee_name，/ })
  for (let index = 0; index < 6; index += 1) await employeeName.press('Alt+ArrowLeft')
  await page.getByRole('button', { name: '检查答案' }).click()

  await expect(page.getByText('完成！本次获得 10 XP。')).toBeVisible()
  await page.reload()
  await expect(page.getByText('练习进度：2 次检查')).toBeVisible()
  await page.getByRole('link', { name: '退出练习' }).click()
  await expect(page.getByText('10 XP')).toBeVisible()
  await expect(page.getByText('1/3 题完成')).toBeVisible()
})
