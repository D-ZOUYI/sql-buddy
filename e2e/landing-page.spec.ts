import { expect, test } from '@playwright/test'

test('the public landing shows the token wall and opens the exercise and learning path for an approved learner', async ({ page }) => {
  await page.goto('/')
  const landingTitle = page.getByRole('heading', { level: 1, name: '学 SQL 点着拼就会' })
  await expect(landingTitle).toBeVisible()
  const wall = page.getByTestId('token-wall')
  await expect(wall).toBeVisible()
  await expect(wall).toHaveAttribute('data-phase', /scroll|clicking|answer|correct/)
  await expect(wall).toContainText('SELECT')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth))

  await page.getByRole('link', { name: '开始练 SQL' }).click()
  await expect(page).toHaveURL(/#\/exercise\/filtering\/filter-1$/)
  await expect(page.getByRole('heading', { level: 1, name: '找出高薪员工' })).toBeVisible()

  await page.goBack()
  await expect(landingTitle).toBeVisible()
  await page.getByRole('link', { name: '进入学习' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '学习路径' })).toBeVisible()
})

test('reduced motion rests the token wall on the correct query', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const wall = page.getByTestId('token-wall')
  await expect(wall).toHaveAttribute('data-phase', 'static')
  await expect(wall.locator('.token-wall__answer')).toContainText('students')
  await expect(wall.locator('.token-wall__check')).toHaveCSS('opacity', '1')
})

test.describe('signed-out users', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('the landing is public and entering the exercise opens sign-in', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: '学 SQL 点着拼就会' })).toBeVisible()
    await page.getByRole('link', { name: '开始练 SQL' }).click()
    await expect(page).toHaveURL(/#\/auth$/)
    await expect(page.getByRole('heading', { level: 1, name: '登录 SQL 搭子' })).toBeVisible()
  })
})
