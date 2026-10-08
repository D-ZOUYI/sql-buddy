import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { course } from '../src/course'
import { beijingDate } from '../src/progress/growth/dates'
import { completeChallenge, createInitialProgress, recordSubmission } from '../src/progress/rules'
import type { ProgressState } from '../src/progress/types'

interface SemanticStep {
  readonly template: string
  readonly slots: ReadonlyArray<{ readonly id: string; readonly value: string }>
}

interface LessonCase {
  readonly id: string
  readonly title: string
  readonly chapter: string
  readonly steps: ReadonlyArray<string | SemanticStep>
}

// Specify browser actions independently of the answer-pattern data.
const lessons: LessonCase[] = [
  {
    id: 'filter-5', title: '筛选北京和上海的用户', chapter: 'filtering-advanced',
    steps: ['SELECT', 'user_name', 'FROM', 'profiles', 'WHERE', 'city', {
      template: 'IN (□, □)', slots: [{ id: '城市一', value: "'北京'" }, { id: '城市二', value: "'上海'" }],
    }],
  },
  {
    id: 'group-9', title: '按类别统计付款成功的订单数', chapter: 'grouping-advanced',
    steps: ['SELECT', 'category', ',', {
      template: 'SUM(CASE WHEN □ = □ THEN 1 ELSE 0 END)',
      slots: [{ id: '比较字段', value: 'status' }, { id: '成功状态', value: "'paid'" }],
    }, 'FROM', 'orders', 'GROUP BY', 'category'],
  },
  {
    id: 'join-5', title: '查询成绩达标的学生及课程', chapter: 'joins-advanced',
    steps: ['SELECT', 'students.name', ',', 'courses.title', 'FROM', 'students',
      'JOIN', 'enrollments', 'ON', 'students.id', '=', 'enrollments.student_id',
      'JOIN', 'courses', 'ON', 'enrollments.course_id', '=', 'courses.id',
      'WHERE', 'enrollments.score', '>=', '80'],
  },
  {
    id: 'subquery-9', title: '从汇总结果中筛出高消费客户', chapter: 'subqueries-advanced',
    steps: ['SELECT', 'totals.customer_id', ',', 'totals.total_amount', 'FROM', {
      template: '(SELECT customer_id, SUM(□) AS total_amount FROM orders GROUP BY customer_id) totals',
      slots: [{ id: '汇总金额字段', value: 'amount' }],
    }, 'WHERE', 'totals.total_amount', '>', '200', 'ORDER BY', 'totals.total_amount', 'DESC'],
  },
]

const unlockPrecedingChapters = async (page: Page, chapterId: string) => {
  // Only the isolated, freshly approved learner from fixtures is modified.
  await expect.poll(async () => {
    const response = await page.request.get('/api/progress')
    expect(response.ok()).toBe(true)
    return (await response.json() as { state: ProgressState }).state.lastRoute
  }).toBe('#/learn')
  const response = await page.request.get('/api/progress')
  expect(response.ok()).toBe(true)
  const current = await response.json() as { revision: number; state: ProgressState }
  const date = beijingDate(new Date())
  let state = { ...createInitialProgress(date), revision: current.revision, lastRoute: current.state.lastRoute }
  const index = course.chapters.findIndex((chapter) => chapter.id === chapterId)
  expect(index).toBeGreaterThanOrEqual(4)
  for (const chapter of course.chapters.slice(0, index)) {
    for (const question of chapter.questions) state = recordSubmission(state, { questionId: question.id, correct: true, localDate: date })
    state = completeChallenge(state, chapter.id, date)
  }
  const saved = await page.request.put('/api/progress', {
    headers: { origin: 'http://127.0.0.1:5173' },
    data: { baseRevision: current.revision, state },
  })
  expect(saved.ok()).toBe(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()
}

const compose = async (page: Page, steps: LessonCase['steps']) => {
  const add = async (label: string) => page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  for (const step of steps) {
    if (typeof step === 'string') {
      await add(step)
    } else {
      await add(step.template)
      for (const slot of step.slots) {
        await page.getByRole('button', { name: new RegExp(`槽位 ${slot.id}，未填充$`) }).click()
        await add(slot.value)
        await page.getByRole('button', { name: '取消填充槽位', exact: true }).click()
      }
    }
  }
}

for (const lesson of lessons) {
  test(`${lesson.id} can be clicked, rewarded and restored after reload`, async ({ page }) => {
    await unlockPrecedingChapters(page, lesson.chapter)
    await page.getByRole('link', { name: lesson.title, exact: true }).click()
    await expect(page.getByRole('heading', { name: lesson.title, exact: true })).toBeVisible()
    await compose(page, lesson.steps)
    // Long CASE/derived-table templates must not widen a mobile document.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
    await page.getByRole('button', { name: '检查答案', exact: true }).click()
    await expect(page.getByText('完成！本次获得 15 XP。', { exact: true })).toBeVisible()
    await expect.poll(async () => {
      const response = await page.request.get('/api/progress')
      expect(response.ok()).toBe(true)
      return (await response.json() as { state: ProgressState }).state.questions[lesson.id]?.earnedXp
    }).toBe(15)
    await page.reload()
    await expect(page.getByText('练习进度：1 次检查', { exact: true })).toBeVisible()
    await page.getByRole('link', { name: '退出练习', exact: true }).click()
    await expect(page.getByText('1/6 题完成', { exact: true })).toBeVisible()
  })
}
