import { expect, test } from '@playwright/test'

test('the public landing opens the exercise and learning path for an approved learner', async ({ page }) => {
  await page.goto('/')
  const landingTitle = page.getByRole('heading', { level: 1, name: /从点一下开始/ })
  await expect(landingTitle).toBeVisible()
  await expect(page.getByRole('figure', { name: '筛选查询示例' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth))

  await page.getByRole('link', { name: '去网站练 SQL' }).click()
  await expect(page).toHaveURL(/#\/exercise\/filtering\/filter-1$/)
  await expect(page.getByRole('heading', { level: 1, name: '找出高薪员工' })).toBeVisible()

  await page.goBack()
  await expect(landingTitle).toBeVisible()
  await page.getByRole('link', { name: '进入学习路径' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '学习路径' })).toBeVisible()
})

test.describe('signed-out users', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('the landing is public and entering the exercise opens sign-in', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: /从点一下开始/ })).toBeVisible()
    await page.getByRole('link', { name: '去网站练 SQL' }).click()
    await expect(page).toHaveURL(/#\/auth$/)
    await expect(page.getByRole('heading', { level: 1, name: '登录 SQL 搭子' })).toBeVisible()
  })
})
