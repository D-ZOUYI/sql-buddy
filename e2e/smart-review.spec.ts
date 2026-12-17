import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { addDays, beijingDate } from '../src/progress/growth/dates'
import { createInitialProgress, recordSubmission } from '../src/progress/rules'
import type { ProgressState } from '../src/progress/types'

const snapshot = async (page: Page) => {
  const response = await page.request.get('/api/progress')
  expect(response.ok()).toBe(true)
  return await response.json() as { revision: number; state: ProgressState }
}

const seedReviews = async (page: Page, includeCompleted = true) => {
  await expect.poll(async () => (await snapshot(page)).state.lastRoute).toBe('#/learn')
  const current = await snapshot(page)
  const yesterday = addDays(beijingDate(new Date()), -1)
  let state = { ...createInitialProgress(yesterday), revision: current.revision, lastRoute: '#/learn' }
  if (includeCompleted) {
    for (const questionId of ['filter-1', 'filter-2']) state = recordSubmission(state, { questionId, correct: true, localDate: yesterday })
  }
  state = recordSubmission(state, { questionId: 'filter-3', correct: false, localDate: yesterday })
  const saved = await page.request.put('/api/progress', {
    headers: { origin: new URL(page.url()).origin },
    data: { baseRevision: current.revision, state },
  })
  expect(saved.ok()).toBe(true)
  await page.reload()
  await expect(page.getByRole('region', { name: '今日复习', exact: true })).toBeVisible()
}

const expectNoOverflow = async (page: Page) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
}

test('a mistake from free practice can be retried and returns to the mistake book', async ({ page }) => {
  const title = '给导出列设置英文别名'
  const questionId = 'expression-1'
  await page.goto('/#/practice')
  await page.getByRole('link', { name: title, exact: true }).click()
  await page.getByRole('button', { name: '添加 SELECT', exact: true }).click()
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect.poll(async () => (await snapshot(page)).state.mistakes[questionId]?.status).toBe('pending')
  await page.getByRole('link', { name: '退出练习', exact: true }).click()
  await page.getByRole('link', { name: '错题本', exact: true }).click()

  const retry = page.getByRole('region', { name: '待复习', exact: true }).getByRole('link', { name: title, exact: true })
  await retry.click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('练习进度：1 次检查', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: '退出练习', exact: true }).click()
  await expect(retry).toBeVisible()

  await retry.click()
  for (const label of ['SELECT', 'title', 'AS', 'book_title', 'FROM', 'books']) {
    await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  }
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect(page.getByText('完成！本次获得 10 XP。', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: '返回错题本', exact: true }).click()
  await expect(page.getByRole('heading', { name: '错题本', exact: true })).toBeVisible()
  await expectNoOverflow(page)
  const { state } = await snapshot(page)
  expect(state.questions[questionId]).toMatchObject({ attempts: 2, completed: true, earnedXp: 10 })
  expect(state.mistakes[questionId]?.status).toBe('pending')
  expect(state.challenges).toEqual({})

  await page.goto(`/#/exercise/expressions/${questionId}`)
  await expect(page.getByRole('heading', { name: '这一关还未解锁', exact: true })).toBeVisible()
  await page.goto('/#/challenge/expressions')
  await expect(page.getByRole('heading', { name: '挑战尚未解锁', exact: true })).toBeVisible()
})

test('due reviews prioritize mistakes and a correct review updates the plan with existing rewards', async ({ page }, testInfo) => {
  await seedReviews(page)
  const summary = page.getByRole('region', { name: '今日复习', exact: true })
  await expect(summary).toContainText('3 道题到期')
  await expect(summary.getByRole('link', { name: '查看复习安排', exact: true })).toHaveAttribute('data-tone', 'secondary')
  await expect(page.locator('[data-action="daily-practice"][data-tone="primary"]')).toHaveCount(1)
  await expectNoOverflow(page)
  const before = (await snapshot(page)).state
  await summary.getByRole('link', { name: '查看复习安排', exact: true }).click()
  const schedule = page.getByRole('region', { name: '智能复习', exact: true })
  const links = schedule.getByRole('link')
  await expect(links).toHaveCount(3)
  await expect(links.nth(0)).toHaveAccessibleName('复习 挑选三件平价商品')
  await expect(links.nth(1)).toHaveAccessibleName('复习 找出高薪员工')
  await expect(links.nth(0)).toHaveAccessibleDescription(/错题巩固.*中等/)
  await expectNoOverflow(page)
  await schedule.screenshot({ path: testInfo.outputPath('smart-review-schedule.png') })
  const browsed = (await snapshot(page)).state
  expect(browsed.questions).toEqual(before.questions)
  expect(browsed.mistakes).toEqual(before.mistakes)
  expect(browsed.xp).toBe(before.xp)
  expect(browsed.gems).toBe(before.gems)

  await schedule.getByRole('link', { name: '复习 找出高薪员工', exact: true }).click()
  await expect(page.getByRole('heading', { name: '找出高薪员工', exact: true })).toBeVisible()
  for (const label of ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000']) {
    await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  }
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect(page.getByText('完成！本次获得 5 XP。', { exact: true })).toBeVisible()
  await expect.poll(async () => (await snapshot(page)).state.xp).toBe(before.xp + 5)
  const completed = (await snapshot(page)).state
  expect(completed.mistakes['filter-3']).toEqual(before.mistakes['filter-3'])
  expect(completed.questions['filter-1'].attempts).toBe(2)
  expect(completed.questions['filter-1'].earnedXp).toBe(15)
  await page.getByRole('link', { name: '返回错题本', exact: true }).click()
  await expect(schedule).toBeVisible()
  await expect(schedule.getByRole('link')).toHaveCount(2)
  await expect(schedule.getByRole('link', { name: '复习 找出高薪员工', exact: true })).toHaveCount(0)
  const upcoming = page.getByRole('region', { name: '接下来的复习', exact: true })
  await expect(upcoming).toContainText('找出高薪员工')
  await expect(upcoming).toContainText(addDays(beijingDate(new Date()), 3))
  await page.reload()
  await expect(schedule.getByRole('link')).toHaveCount(2)
  await expect(upcoming).toContainText(addDays(beijingDate(new Date()), 3))
  await expectNoOverflow(page)
})

test('viewing a due answer keeps the mistake pending and does not count as a completed review', async ({ page }, testInfo) => {
  await seedReviews(page, false)
  await page.getByRole('link', { name: '查看复习安排', exact: true }).click()
  await page.getByRole('link', { name: '复习 挑选三件平价商品', exact: true }).click()
  const before = (await snapshot(page)).state
  await page.getByRole('button', { name: '查看答案', exact: true }).click()
  await page.getByRole('button', { name: '确认查看答案', exact: true }).click()
  await expect(page.getByRole('region', { name: '参考答案', exact: true })).toBeVisible()
  await page.getByRole('link', { name: '退出练习', exact: true }).click()
  const schedule = page.getByRole('region', { name: '智能复习', exact: true })
  await expect(schedule).toContainText('今天没有到期题目')
  await expect(schedule.getByRole('link', { name: /^复习 / })).toHaveCount(0)
  await expect(page.getByRole('region', { name: '待复习', exact: true })).toContainText('挑选三件平价商品')
  await expect(page.getByRole('region', { name: '接下来的复习', exact: true })).toContainText(addDays(beijingDate(new Date()), 1))
  await expect(page.getByText('今天的复习已完成', { exact: true })).toHaveCount(0)
  const after = (await snapshot(page)).state
  expect(after.xp).toBe(before.xp)
  expect(after.gems).toBe(before.gems)
  expect(after.activity).toEqual(before.activity)
  expect(after.questions['filter-3'].completed).toBe(false)
  expect(after.mistakes['filter-3']?.status).toBe('pending')
  await expectNoOverflow(page)
  await schedule.screenshot({ path: testInfo.outputPath('upcoming-review.png') })
})
