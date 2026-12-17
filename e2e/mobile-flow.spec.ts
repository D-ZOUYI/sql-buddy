import { expect, test } from './fixtures'
import type { Page } from '@playwright/test'

const addTokens = async (page: Page, labels: readonly string[]) => {
  for (const label of labels) await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
}

const expectNoHorizontalOverflow = async (page: Page) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

const expectContrastAtLeast = async (page: Page, selector: string, minimum: number) => {
  const ratio = await page.locator(selector).first().evaluate((element) => {
    const rgb = (value: string) => value.match(/[\d.]+/g)!.slice(0, 3).map(Number)
    const luminance = (channels: number[]) => channels
      .map((channel) => channel / 255)
      .map((channel) => channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
      .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0)
    const foreground = rgb(getComputedStyle(element).color)
    let ancestor: Element | null = element
    let background = [255, 255, 255]
    while (ancestor) {
      const value = getComputedStyle(ancestor).backgroundColor
      const channels = rgb(value)
      if (!value.endsWith(', 0)') && value !== 'rgba(0, 0, 0, 0)') {
        background = channels
        break
      }
      ancestor = ancestor.parentElement
    }
    const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
    return (lighter + 0.05) / (darker + 0.05)
  })
  expect(ratio).toBeGreaterThanOrEqual(minimum)
}

test('mobile learner navigates from practice and completes a query by clicking', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.goto('/#/learn')

  const mobileNavigation = page.getByRole('navigation', { name: '移动主导航' })
  await expect(mobileNavigation).toBeVisible()
  await expect(page.getByRole('navigation', { name: '桌面主导航' })).toBeHidden()
  await mobileNavigation.getByRole('link', { name: '自由练习' }).click()

  await expect(page.getByRole('heading', { name: '自由练习' })).toBeVisible()
  const practiceLinkHeights = await page.locator('.practice-skill a').evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height))
  expect(Math.min(...practiceLinkHeights)).toBeGreaterThanOrEqual(44)
  await expectContrastAtLeast(page, '.page-kicker', 4.5)
  await page.getByRole('link', { name: '找出高薪员工' }).click()
  await expectNoHorizontalOverflow(page)

  await addTokens(page, ['SELECT', 'employee_name'])
  await page.getByRole('link', { name: '退出练习', exact: true }).click()
  await expect(page.getByRole('heading', { name: '自由练习' })).toBeVisible()
  await page.getByRole('link', { name: '找出高薪员工' }).click()
  await expect(page.getByTestId('placed-token')).toHaveCount(2)
  await addTokens(page, ['FROM', 'employees', 'WHERE', 'salary', '>', '8000'])
  await page.getByRole('button', { name: '检查答案' }).click()

  await expect(page.getByText('完成！本次获得 15 XP。')).toBeVisible()
  await expectContrastAtLeast(page, '.feedback-panel [data-clause-status="correct"]', 4.5)
  await expect(page.getByRole('navigation', { name: '移动主导航' })).toBeHidden()
  await expectNoHorizontalOverflow(page)
})

test('an incorrect check shows a summary in the viewport and opens detailed feedback', async ({ page }) => {
  await page.getByRole('link', { name: '找出高薪员工', exact: true }).click()
  await addTokens(page, ['SELECT'])
  await page.getByRole('button', { name: '检查答案' }).click()
  const jump = page.getByRole('button', { name: '查看详细反馈' })
  await expect(jump).toBeInViewport({ ratio: 1 })
  await expect(page.getByText('答错了。请检查 SELECT 子句。')).toBeInViewport({ ratio: 1 })
  await jump.click()
  await expect(page.getByRole('region', { name: '答案反馈' })).toBeFocused()
  await expect(page.getByRole('heading', { name: '继续调整查询' })).toBeInViewport()
  await page.getByRole('button', { name: '定位 SELECT 子句' }).click()
  await expect(page.getByRole('heading', { name: 'SELECT 子句', exact: true })).toBeInViewport()
  await addTokens(page, ['employee_name'])
  await expect(jump).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('adding clauses keeps the mobile token bank in place', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('link', { name: '找出高薪员工', exact: true }).click()
  const bank = page.getByRole('region', { name: 'SQL 令牌库' })
  const documentTop = () => bank.evaluate((element) => element.getBoundingClientRect().top + scrollY)
  await expect(bank).toBeVisible()
  const initialTop = await documentTop()
  await addTokens(page, ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>'])
  await expect.poll(async () => Math.abs(await documentTop() - initialTop)).toBeLessThan(2)
  await expect(page.getByRole('button', { name: '添加 8000' })).toBeVisible()
})
