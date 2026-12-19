import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { course } from '../src/course'
import { beijingDate } from '../src/progress/growth/dates'
import { completeChallenge, createInitialProgress, recordSubmission } from '../src/progress/rules'
import type { ProgressState } from '../src/progress/types'

const snapshot = async (page: Page) => {
  const response = await page.request.get('/api/progress')
  expect(response.ok()).toBe(true)
  return await response.json() as { readonly revision: number; readonly state: ProgressState }
}

const expectNoOverflow = async (page: Page) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
}

const seedThroughChapter = async (page: Page, count: number, finishChallenges = true) => {
  // These are freshly approved fixture accounts in the dedicated E2E database.
  await expect.poll(async () => (await snapshot(page)).state.lastRoute).toBe('#/learn')
  const current = await snapshot(page)
  const date = beijingDate(new Date())
  let state = { ...createInitialProgress(date), revision: current.revision, lastRoute: current.state.lastRoute }
  for (const chapter of course.chapters.slice(0, count)) {
    for (const question of chapter.questions) state = recordSubmission(state, { questionId: question.id, correct: true, localDate: date })
    if (finishChallenges) state = completeChallenge(state, chapter.id, date)
  }
  const saved = await page.request.put('/api/progress', {
    headers: { origin: new URL(page.url()).origin },
    data: { baseRevision: current.revision, state },
  })
  expect(saved.ok()).toBe(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: '学习路径', exact: true })).toBeVisible()
}

test('graded lesson reveals SQL without rewards, then requires manual completion', async ({ page }, testInfo) => {
  const levels = page.getByLabel('筛选与排序关卡')
  const titles = ['找出高薪员工', '按最新顺序查看已付款订单', '挑选三件平价商品']
  // Browser accessibility trees separate visually hidden and visible text.
  const ratings = [/^难度：\s*入门$/, /^难度：\s*简单$/, /^难度：\s*中等$/]
  for (let index = 0; index < titles.length; index += 1) {
    await expect(levels.getByRole('link').nth(index)).toHaveAccessibleName(titles[index])
    await expect(levels.getByRole('link').nth(index)).toHaveAccessibleDescription(ratings[index])
  }
  await expectNoOverflow(page)
  await page.getByRole('link', { name: titles[0], exact: true }).click()
  await expect(page.getByRole('button', { name: '提示', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '查看答案', exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: '退出练习', exact: true }).click()
  await page.getByRole('link', { name: titles[2], exact: true }).click()
  await expect(page.locator('.question-panel .difficulty-badge')).toHaveText('难度：中等')
  await expect.poll(async () => (await snapshot(page)).state.lastRoute).toBe('#/exercise/filtering/filter-3')
  const before = (await snapshot(page)).state
  const trigger = page.getByRole('button', { name: '查看答案', exact: true })
  await trigger.click()
  await expect(page.getByRole('dialog', { name: '查看参考答案？' })).toBeVisible()
  await expect(page.getByRole('button', { name: '继续自己尝试', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(trigger).toBeFocused()
  expect((await snapshot(page)).state.mistakes).toEqual(before.mistakes)
  await trigger.click()
  await page.getByRole('button', { name: '确认查看答案', exact: true }).click()
  const panel = page.getByRole('region', { name: '参考答案', exact: true })
  await expect(panel).toBeVisible()
  await expect(panel.getByLabel('参考 SQL')).toHaveText('SELECT product_name\nFROM products\nWHERE price <= 100\nORDER BY price ASC\nLIMIT 3;')
  await expect(panel.getByLabel('参考 SQL').locator('code')).toHaveCSS('font-variant-ligatures', 'none')
  await expect(page.getByRole('button', { name: '添加 <=', exact: true })).toHaveCSS('font-variant-ligatures', 'none')
  await expect(panel.getByRole('heading', { level: 3 })).toHaveCount(5)
  await expect(page.getByTestId('placed-token')).toHaveCount(0)
  await expect(page.getByText('练习进度：0 次检查', { exact: true })).toBeVisible()
  const revealed = (await snapshot(page)).state
  expect(revealed.mistakes['filter-3']?.status).toBe('pending')
  expect(revealed.questions['filter-3']).toBeUndefined()
  expect(revealed.xp).toBe(before.xp)
  expect(revealed.gems).toBe(before.gems)
  expect(revealed.activity).toEqual(before.activity)
  expect(revealed.ledger).toEqual(before.ledger)
  await expectNoOverflow(page)
  await panel.screenshot({ path: testInfo.outputPath('reference-answer.png') })
  await page.getByRole('button', { name: '收起答案', exact: true }).click()
  await expect(panel).toHaveCount(0)
  for (const label of ['SELECT', 'product_name', 'FROM', 'products', 'WHERE', 'price', '<=', '100', 'ORDER BY', 'price', 'ASC', 'LIMIT', '3']) {
    await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  }
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect(page.getByText('完成！本次获得 15 XP。', { exact: true })).toBeVisible()
  await expect.poll(async () => (await snapshot(page)).state.questions['filter-3']?.completed).toBe(true)
  await page.reload()
  await expect(page.getByText('练习进度：1 次检查', { exact: true })).toBeVisible()
  const completed = (await snapshot(page)).state
  await page.getByRole('button', { name: '查看答案', exact: true }).click()
  await expect(panel).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const reviewed = (await snapshot(page)).state
  expect(reviewed.questions).toEqual(completed.questions)
  expect(reviewed.mistakes).toEqual(completed.mistakes)
  expect(reviewed.xp).toBe(completed.xp)
  expect(reviewed.gems).toBe(completed.gems)
  await page.goto('/#/mistakes')
  const pending = page.getByRole('region', { name: '待复习', exact: true })
  await expect(pending.getByRole('link', { name: titles[2], exact: true })).toHaveAccessibleDescription(/^难度：\s*中等$/)
})

test('advanced navigation stays graded and derived-table SQL scrolls inside its panel', async ({ page }, testInfo) => {
  await seedThroughChapter(page, 7)
  const joinLevels = page.getByLabel('关联进阶关卡')
  const orderedIds = ['join-4', 'join-5', 'join-7', 'join-6', 'join-8', 'join-9']
  for (let index = 0; index < orderedIds.length; index += 1) {
    await expect(joinLevels.getByRole('link').nth(index)).toHaveAttribute('href', `#/exercise/joins-advanced/${orderedIds[index]}`)
  }
  await page.screenshot({ path: testInfo.outputPath('graded-learning-path.png'), fullPage: true })
  await page.goto('/#/practice')
  const title = '从汇总结果中筛出高消费客户'
  await expect(page.getByRole('link', { name: title, exact: true })).toHaveAccessibleDescription(/^难度：\s*困难$/)
  await page.getByRole('link', { name: title, exact: true }).click()
  await expect(page.getByRole('button', { name: '查看答案', exact: true })).toBeEnabled()
  const before = (await snapshot(page)).state
  await page.getByRole('button', { name: '查看答案', exact: true }).click()
  await expectNoOverflow(page)
  await page.getByRole('button', { name: '确认查看答案', exact: true }).click()
  const panel = page.getByRole('region', { name: '参考答案', exact: true })
  await expect(panel.getByLabel('参考 SQL')).toContainText(/FROM \(\s+SELECT customer_id, SUM\(amount\) AS total_amount\s+FROM orders\s+GROUP BY customer_id\s*\) totals/)
  await expect(panel.getByLabel('参考 SQL')).not.toContainText('□')
  await expectNoOverflow(page)
  const bounds = await panel.getByLabel('参考 SQL').boundingBox()
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual((page.viewportSize()?.width ?? 0) + 1)
  const revealed = (await snapshot(page)).state
  expect(revealed.xp).toBe(before.xp)
  expect(revealed.gems).toBe(before.gems)
  expect(revealed.questions['subquery-9']).toBeUndefined()
  expect(revealed.mistakes['subquery-9']?.status).toBe('pending')
  await panel.screenshot({ path: testInfo.outputPath('derived-table-answer.png') })
  await page.reload()
  await expect(page.getByRole('button', { name: '查看答案', exact: true })).toBeEnabled()
  await expect(page.getByRole('region', { name: '参考答案', exact: true })).toHaveCount(0)
  expect((await snapshot(page)).state.mistakes['subquery-9']?.status).toBe('pending')
})

test('chapter challenges hide help and link directly to the newly unlocked chapter', async ({ page }) => {
  await seedThroughChapter(page, 1, false)
  await page.getByRole('link', { name: '开启章节挑战', exact: true }).click()
  await expect(page.getByRole('heading', { name: '章节挑战：挑选三件平价商品', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '提示', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '查看答案', exact: true })).toHaveCount(0)
  await expect(page.getByRole('region', { name: '参考答案', exact: true })).toHaveCount(0)
  for (const label of ['SELECT', 'product_name', 'FROM', 'products', 'WHERE', 'price', '<=', '100', 'ORDER BY', 'price', 'ASC', 'LIMIT', '3']) {
    await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  }
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await page.getByRole('link', { name: '开始聚合与分组', exact: true }).click()
  await expect(page.getByRole('heading', { name: '统计各部门人数', exact: true })).toBeVisible()
})
