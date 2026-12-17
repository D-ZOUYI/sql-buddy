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
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
const filterRoute = '#/exercise/filtering/filter-1'
const demoRegion = (page: Page) => page.getByRole('region', { name: '查询过程演示', exact: true })

const seedLessons = async (page: Page, chapters: number, challenges = true) => {
  await expect.poll(async () => (await snapshot(page)).state.lastRoute).toBe('#/learn')
  const current = await snapshot(page)
  const date = beijingDate(new Date())
  let state = { ...createInitialProgress(date), revision: current.revision, lastRoute: current.state.lastRoute }
  for (const chapter of course.chapters.slice(0, chapters)) {
    for (const question of chapter.questions) state = recordSubmission(state, { questionId: question.id, correct: true, localDate: date })
    if (challenges) state = completeChallenge(state, chapter.id, date)
  }
  const saved = await page.request.put('/api/progress', {
    headers: { origin: 'http://127.0.0.1:5173' }, data: { baseRevision: current.revision, state },
  })
  expect(saved.ok()).toBe(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: '学习路径', exact: true })).toBeVisible()
}

const fillFilter = async (page: Page) => {
  for (const label of ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000']) {
    await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  }
}

test('WHERE demo unlocks after real save and never writes progress during playback', async ({ page }, testInfo) => {
  await page.getByRole('link', { name: '找出高薪员工', exact: true }).click()
  await expect.poll(async () => (await snapshot(page)).state.lastRoute).toBe(filterRoute)
  await expect(demoRegion(page)).toHaveText(/答对并保存后解锁查询演示/)
  await expect(demoRegion(page).getByRole('table')).toHaveCount(0)
  let release!: () => void
  let writes = 0
  const gate = new Promise<void>(resolve => { release = resolve })
  page.on('request', request => { if (request.url().endsWith('/api/progress') && request.method() === 'PUT') writes += 1 })
  await page.route('**/api/progress', async route => {
    const request = route.request()
    if (request.method() === 'PUT' && request.postDataJSON().state?.questions['filter-1']?.completed) await gate
    await route.continue()
  })
  try {
    await fillFilter(page)
    await page.getByRole('button', { name: '检查答案', exact: true }).click()
    await expect(page.getByText('答案正确，正在保存奖励…', { exact: true })).toBeVisible()
    await expect(demoRegion(page).getByRole('button', { name: '查看查询过程' })).toHaveCount(0)
    release()
    await expect(demoRegion(page).getByRole('button', { name: '查看查询过程' })).toBeEnabled()
  } finally { release() }
  await page.unroute('**/api/progress')
  const before = await snapshot(page)
  const writesBefore = writes
  const trigger = demoRegion(page).getByRole('button', { name: '查看查询过程', exact: true })
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(demoRegion(page).getByRole('status')).toContainText('第 1 / 3 步')
  await expect(demoRegion(page).getByRole('button', { name: '上一步', exact: true })).toBeDisabled()
  const next = demoRegion(page).getByRole('button', { name: '下一步', exact: true })
  await next.focus()
  await page.keyboard.press('Enter')
  await expect(next).toBeFocused()
  await expect(demoRegion(page).getByRole('heading', { name: '筛选符合条件的员工', exact: true })).toBeVisible()
  await expect(demoRegion(page).getByRole('cell', { name: /7600.*排除/ })).toBeVisible()
  const scroller = demoRegion(page).getByRole('region', { name: '薪资筛选过程，可横向滚动', exact: true })
  expect(await scroller.evaluate(element => getComputedStyle(element).overflowX)).toBe('auto')
  if (testInfo.project.name === 'mobile-chromium') await expect(demoRegion(page).getByText('宽表可左右滑动', { exact: true })).toBeVisible()
  for (const button of await demoRegion(page).getByRole('button').all()) {
    const bounds = await button.boundingBox()
    expect(Math.round(bounds!.height * 100) / 100).toBeGreaterThanOrEqual(44)
  }
  await noOverflow(page)
  await demoRegion(page).evaluate(element => element.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await demoRegion(page).screenshot({ path: testInfo.outputPath('query-demo-where.png') })
  await next.click()
  await expect(next).toBeDisabled()
  expect(await demoRegion(page).getByRole('table', { name: '查询结果', exact: true }).getByRole('cell').allTextContents()).toEqual(['林墨', '许言'])
  await demoRegion(page).getByRole('button', { name: '重新演示', exact: true }).click()
  await expect(demoRegion(page).getByRole('status')).toContainText('第 1 / 3 步')
  await demoRegion(page).getByRole('button', { name: '收起查询过程', exact: true }).click()
  await expect(demoRegion(page).getByRole('table')).toHaveCount(0)
  expect(await snapshot(page)).toEqual(before)
  expect(writes).toBe(writesBefore)
  await page.reload()
  await expect(demoRegion(page).getByRole('button', { name: '查看查询过程', exact: true })).toHaveAttribute('aria-expanded', 'false')
})

test('GROUP BY and JOIN show members and matches with internal table scrolling', async ({ page }, testInfo) => {
  await seedLessons(page, 3)
  await page.goto('/#/exercise/grouping/group-1')
  await demoRegion(page).getByRole('button', { name: '查看查询过程', exact: true }).click()
  await demoRegion(page).getByRole('button', { name: '下一步', exact: true }).click()
  await expect(demoRegion(page).getByRole('table', { name: '部门 10 · 2 位员工', exact: true })).toContainText('沈月')
  await expect(demoRegion(page).getByRole('table', { name: '部门 20 · 1 位员工', exact: true })).toContainText('方可')
  await noOverflow(page)
  await demoRegion(page).evaluate(element => element.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await demoRegion(page).screenshot({ path: testInfo.outputPath('query-demo-grouping.png') })
  await demoRegion(page).getByRole('button', { name: '下一步', exact: true }).click()
  expect(await demoRegion(page).getByRole('table', { name: '查询结果', exact: true }).getByRole('cell').allTextContents()).toEqual(['10', '2', '20', '1'])
  await page.goto('/#/exercise/joins/join-1')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await demoRegion(page).getByRole('button', { name: '查看查询过程', exact: true }).click()
  await demoRegion(page).getByRole('button', { name: '下一步', exact: true }).click()
  const scroller = demoRegion(page).getByRole('region', { name: '客户与订单配对，可横向滚动', exact: true })
  await expect(scroller).toHaveAttribute('tabindex', '0')
  expect(await scroller.evaluate(element => getComputedStyle(element).overflowX)).toBe('auto')
  expect(await demoRegion(page).locator('.query-demo__stage').evaluate(element => getComputedStyle(element).animationName)).toBe('none')
  await noOverflow(page)
  if (testInfo.project.name === 'mobile-chromium') {
    expect(await scroller.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true)
    await scroller.focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => scroller.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
  }
  await demoRegion(page).evaluate(element => element.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await demoRegion(page).screenshot({ path: testInfo.outputPath('query-demo-join.png') })
  await demoRegion(page).getByRole('button', { name: '下一步', exact: true }).click()
  expect(await demoRegion(page).getByRole('table', { name: '查询结果', exact: true }).getByRole('cell').allTextContents()).toEqual(['安然', '88', '陆川', '120'])
})

test('a failed correct-answer save never exposes the demo', async ({ page }) => {
  await page.getByRole('link', { name: '找出高薪员工', exact: true }).click()
  await expect.poll(async () => (await snapshot(page)).state.lastRoute).toBe(filterRoute)
  await page.route('**/api/progress', async route => {
    if (route.request().method() === 'PUT') await route.abort('failed')
    else await route.continue()
  })
  await fillFilter(page)
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect(page.getByRole('button', { name: '检查答案', exact: true })).toBeDisabled()
  await expect(page.getByText(/离线只读/)).toBeVisible()
  await expect(demoRegion(page)).toContainText('答对并保存后解锁查询演示')
  await expect(demoRegion(page).getByRole('button', { name: '查看查询过程', exact: true })).toHaveCount(0)
  expect((await snapshot(page)).state.questions['filter-1']?.completed).not.toBe(true)
})

test('a previously saved completed demo stays readable in offline mode without rewards', async ({ page }) => {
  await seedLessons(page, 1)
  await page.goto(`/${filterRoute}`)
  await expect(demoRegion(page).getByRole('button', { name: '查看查询过程', exact: true })).toBeVisible()
  await expect.poll(async () => (await snapshot(page)).state.lastRoute).toBe(filterRoute)
  const before = await snapshot(page)
  await page.route('**/api/progress', route => route.abort('failed'))
  await page.reload()
  await expect(page.getByText(/离线只读/)).toBeVisible()
  await expect(page.getByRole('button', { name: '检查答案', exact: true })).toBeDisabled()
  await demoRegion(page).getByRole('button', { name: '查看查询过程', exact: true }).click()
  await demoRegion(page).getByRole('button', { name: '下一步', exact: true }).click()
  await demoRegion(page).getByRole('button', { name: '下一步', exact: true }).click()
  await expect(demoRegion(page).getByRole('table', { name: '查询结果', exact: true })).toContainText('许言')
  expect(await snapshot(page)).toEqual(before)
})

test('unsupported lessons and chapter challenges never show a demo card', async ({ page }) => {
  await seedLessons(page, 1, false)
  await page.goto('/#/exercise/filtering/filter-2')
  await expect(page.getByRole('heading', { name: '按最新顺序查看已付款订单', exact: true })).toBeVisible()
  await expect(demoRegion(page)).toHaveCount(0)
  await page.goto('/#/challenge/filtering')
  await expect(page.getByRole('heading', { name: '章节挑战：挑选三件平价商品', exact: true })).toBeVisible()
  await expect(demoRegion(page)).toHaveCount(0)
})
