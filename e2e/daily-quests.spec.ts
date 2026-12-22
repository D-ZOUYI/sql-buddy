import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { addDays, beijingDate } from '../src/progress/growth/dates'
import { createInitialProgress, recordSubmission } from '../src/progress/rules'
import type { ProgressState } from '../src/progress/types'

const origin = 'http://127.0.0.1:5173'
const firstTokens = ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000']
const secondTokens = ['SELECT', 'order_id', 'FROM', 'orders', 'WHERE', 'status', '=', "'paid'", 'ORDER BY', 'created_at', 'DESC']
const thirdTokens = ['SELECT', 'product_name', 'FROM', 'products', 'WHERE', 'price', '<=', '100', 'ORDER BY', 'price', 'ASC', 'LIMIT', '3']
const card = (page: Page) => page.getByRole('region', { name: '每日任务', exact: true })
const snapshot = async (page: Page) => {
  const response = await page.request.get('/api/progress')
  expect(response.ok()).toBe(true)
  return await response.json() as { revision: number; state: ProgressState }
}
const solve = async (page: Page, labels: readonly string[]) => {
  for (const label of labels) await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect(page.getByText(/^完成！本次获得/)).toBeVisible()
  await page.getByRole('link', { name: '退出练习', exact: true }).click()
  await expect(card(page)).toBeVisible()
}
const seed = async (page: Page, review = false) => {
  await expect.poll(async () => (await snapshot(page)).state.lastRoute).toBe('#/learn')
  const current = await snapshot(page)
  const today = beijingDate(new Date())
  const yesterday = addDays(today, -1)
  let state = { ...createInitialProgress(review ? yesterday : today), revision: current.revision, lastRoute: '#/learn' }
  if (review) state = recordSubmission(state, { questionId: 'filter-1', correct: true, localDate: yesterday })
  else for (const questionId of ['filter-1', 'filter-2']) state = recordSubmission(state, { questionId, correct: true, localDate: today })
  const saved = await page.request.put('/api/progress', { headers: { origin }, data: { baseRevision: current.revision, state } })
  expect(saved.ok()).toBe(true)
  await page.reload()
  await expect(card(page)).toBeVisible()
}
const expectLayout = async (page: Page) => {
  const quests = card(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  for (const control of await quests.getByRole('link').or(quests.getByRole('button')).all()) {
    const bounds = await control.boundingBox()
    // Transform coordinates can report 43.99994 for a CSS 44px target.
    expect(Math.round(bounds!.height * 100) / 100).toBeGreaterThanOrEqual(44)
    expect(Math.round(bounds!.width * 100) / 100).toBeGreaterThanOrEqual(44)
  }
  const bonus = quests.locator('.daily-quests__reward')
  const icon = await bonus.locator('.growth-buddy').boundingBox()
  const text = await bonus.getByText('5 宝石', { exact: true }).boundingBox()
  expect(icon!.x + icon!.width).toBeLessThanOrEqual(text!.x)
}

test('two real click-composed questions unlock a manual bonus that persists exactly once', async ({ page }, testInfo) => {
  await expect(card(page).getByRole('button', { name: '完成任务后领取', exact: true })).toBeDisabled()
  await expect(card(page).getByRole('heading', { name: '完成 1 道新题', exact: true })).toBeVisible()
  await expectLayout(page)
  await card(page).screenshot({ path: testInfo.outputPath('daily-quests-pending.png') })
  await card(page).getByRole('link', { name: '开始练习', exact: true }).click()
  await solve(page, firstTokens)
  await expect(card(page).getByRole('progressbar', { name: '任务进度：正确完成 2 道不同题', exact: true })).toHaveAttribute('aria-valuenow', '1')
  await card(page).getByRole('link', { name: '开始练习', exact: true }).click()
  await solve(page, secondTokens)
  const button = card(page).getByRole('button', { name: '领取 5 宝石', exact: true })
  await expect(button).toBeEnabled()
  const before = (await snapshot(page)).state
  expect(before.gems).toBe(10)
  expect(before.xp).toBe(30)
  await expectLayout(page)
  await card(page).screenshot({ path: testInfo.outputPath('daily-quests-ready.png') })
  await button.click()
  await expect(card(page).getByRole('button', { name: '今日奖励已领取', exact: true })).toBeDisabled()
  await expect(card(page).getByRole('status')).toHaveText('已领取 5 宝石')
  const claimed = (await snapshot(page)).state
  expect(claimed.gems).toBe(before.gems + 5)
  expect(claimed.xp).toBe(before.xp)
  expect(claimed.activity).toEqual(before.activity)
  expect(Object.values(claimed.ledger).filter((entry) => entry.kind === 'quest')).toHaveLength(1)
  await card(page).screenshot({ path: testInfo.outputPath('daily-quests-claimed.png') })
  await page.reload()
  await expect(card(page).getByRole('button', { name: '今日奖励已领取', exact: true })).toBeDisabled()
  expect((await snapshot(page)).state.gems).toBe(15)
})

test('historical learning requires a review in addition to two new correct questions', async ({ page }) => {
  await seed(page, true)
  await expect(card(page).getByRole('heading', { name: '复习 1 道已学题或错题', exact: true })).toBeVisible()
  await card(page).getByRole('link', { name: '开始练习', exact: true }).click()
  await solve(page, secondTokens)
  await card(page).getByRole('link', { name: '开始练习', exact: true }).click()
  await solve(page, thirdTokens)
  await expect(card(page).getByRole('button', { name: '完成任务后领取', exact: true })).toBeDisabled()
  await expect(card(page).getByRole('progressbar', { name: '任务进度：正确完成 2 道不同题', exact: true })).toHaveAttribute('aria-valuenow', '2')
  await card(page).getByRole('link', { name: '开始复习', exact: true }).click()
  await solve(page, firstTokens)
  const before = (await snapshot(page)).state
  await card(page).getByRole('button', { name: '领取 5 宝石', exact: true }).click()
  await expect(card(page).getByRole('button', { name: '今日奖励已领取', exact: true })).toBeDisabled()
  expect((await snapshot(page)).state.gems).toBe(before.gems + 5)
})

test('wrong submissions and opening a reference answer never fill daily goals', async ({ page }) => {
  await card(page).getByRole('link', { name: '开始练习', exact: true }).click()
  for (const label of ['SELECT', 'salary', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000']) await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect(page.locator('[data-clause="select"]')).toHaveAttribute('data-clause-status', 'token')
  await page.getByRole('link', { name: '退出练习', exact: true }).click()
  await page.getByRole('link', { name: '挑选三件平价商品', exact: true }).click()
  await page.getByRole('button', { name: '查看答案', exact: true }).click()
  await page.getByRole('button', { name: '确认查看答案', exact: true }).click()
  await expect(page.getByRole('region', { name: '参考答案', exact: true })).toBeVisible()
  await page.getByRole('link', { name: '退出练习', exact: true }).click()
  for (const bar of await card(page).getByRole('progressbar').all()) await expect(bar).toHaveAttribute('aria-valuenow', '0')
  expect((await snapshot(page)).state.gems).toBe(0)
  await expect(card(page).getByRole('button', { name: '完成任务后领取', exact: true })).toBeDisabled()
})

test('a response lost after saving can be retried without paying twice', async ({ page }) => {
  await seed(page)
  await page.route('**/api/progress', async (route) => {
    const request = route.request()
    if (request.method() === 'PUT' && JSON.stringify(request.postDataJSON()).includes('quest:')) {
      await route.fetch()
      await route.abort('failed')
    } else await route.continue()
  })
  await card(page).getByRole('button', { name: '领取 5 宝石', exact: true }).click()
  // Real transport failures deliberately remount the existing read-only gate.
  // The cache must not announce the unconfirmed reward before reconnection.
  await expect(page.getByRole('status', { name: '离线只读', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '10 宝石，前往学习统计', exact: true })).toBeVisible()
  await expect(card(page).getByRole('button', { name: '领取 5 宝石', exact: true })).toBeDisabled()
  expect((await snapshot(page)).state.gems).toBe(15)
  await page.unroute('**/api/progress')
  await page.getByRole('button', { name: '重新连接', exact: true }).click()
  await expect(card(page).getByRole('button', { name: '今日奖励已领取', exact: true })).toBeDisabled()
  expect((await snapshot(page)).state.gems).toBe(15)
  await expect(page.getByRole('link', { name: '15 宝石，前往学习统计', exact: true })).toBeVisible()
})

test('two stale tabs claiming converge on one daily bonus', async ({ page }) => {
  await seed(page)
  const other = await page.context().newPage()
  try {
    await other.goto('/#/learn')
    await expect(card(other).getByRole('button', { name: '领取 5 宝石', exact: true })).toBeEnabled()
    await card(page).getByRole('button', { name: '领取 5 宝石', exact: true }).click()
    await expect(card(page).getByRole('button', { name: '今日奖励已领取', exact: true })).toBeDisabled()
    await card(other).getByRole('button', { name: '领取 5 宝石', exact: true }).click()
    await expect(card(other).getByRole('button', { name: '今日奖励已领取', exact: true })).toBeDisabled()
    expect((await snapshot(page)).state.gems).toBe(15)
  } finally { await other.close() }
})

test('offline cached goals are readable but cannot claim rewards', async ({ page }) => {
  await seed(page)
  await page.route('**/api/progress', (route) => route.abort())
  await page.reload()
  await expect(page.getByRole('status', { name: '离线只读', exact: true })).toBeVisible()
  await expect(card(page).getByRole('button', { name: '领取 5 宝石', exact: true })).toBeDisabled()
  await expect(card(page)).toContainText('离线只展示已同步进度')
  await page.unroute('**/api/progress')
  expect((await snapshot(page)).state.gems).toBe(10)
  await page.getByRole('button', { name: '重新连接', exact: true }).click()
  await expect(card(page).getByRole('button', { name: '领取 5 宝石', exact: true })).toBeEnabled()
})
