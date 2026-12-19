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

const totalsQuery: LessonCase['steps'] = ['开始子查询', 'SELECT', 'customer_id', ',', {
  template: 'SUM(□)', slots: [{ id: '汇总金额字段', value: 'amount' }],
}, 'AS', 'total_amount', 'FROM', 'orders', 'GROUP BY', 'customer_id', '结束子查询']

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
    steps: ['SELECT', 'totals.customer_id', ',', 'totals.total_amount', 'FROM', ...totalsQuery, 'totals',
      'WHERE', 'totals.total_amount', '>', '200', 'ORDER BY', 'totals.total_amount', 'DESC'],
  },
  {
    id: 'expression-2', title: '给缺失的昵称补上默认值', chapter: 'expressions',
    steps: ['SELECT', {
      template: 'COALESCE(□, □)', slots: [{ id: '昵称字段', value: 'nickname' }, { id: '默认文本', value: "'新同学'" }],
    }, 'FROM', 'profiles'],
  },
  {
    id: 'report-2', title: '筛出整个一月的付款记录', chapter: 'reporting',
    steps: ['SELECT', 'payment_id', 'FROM', 'payments', 'WHERE', 'paid_at', '>=', "'2026-01-01 00:00:00'",
      'AND', 'paid_at', '<', "'2026-02-01 00:00:00'"],
  },
  {
    id: 'window-6', title: '找出每个部门成绩最高的两人', chapter: 'window-functions',
    steps: ['SELECT', 'department', ',', 'student_id', ',', 'score', 'FROM', '开始子查询', 'SELECT', 'department', ',', 'student_id', ',', 'score', ',', {
      template: 'ROW_NUMBER() OVER (PARTITION BY □ ORDER BY □ □, □)',
      slots: [{ id: '部门字段', value: 'department' }, { id: '成绩字段', value: 'score' },
        { id: '成绩排序方向', value: 'DESC' }, { id: '同分排序字段', value: 'student_id' }],
    }, 'AS', 'position', 'FROM', 'assessments', '结束子查询', 'AS', 'ranked', 'WHERE', 'position', '<=', '2'],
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
    headers: { origin: new URL(page.url()).origin },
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

test('builds and runs a WITH alternative with separate inner and outer clauses', async ({ page }) => {
  await page.goto('/#/practice/subqueries-advanced/subquery-9')
  const bank = page.getByRole('region', { name: 'SQL 令牌库' })
  await expect(bank.getByRole('button', { name: /添加 \(SELECT/ })).toHaveCount(0)
  await compose(page, ['WITH', 'totals', 'AS', ...totalsQuery, 'SELECT', 'customer_id', ',', 'total_amount',
    'FROM', 'totals', 'WHERE', 'total_amount', '>', '200', 'ORDER BY', 'total_amount', 'DESC'])
  const board = page.getByRole('region', { name: '答案编辑区' })
  await expect(board.locator('[data-clause="select"][data-query-depth="1"]')).toHaveCount(1)
  await expect(board.locator('[data-clause="select"]:not([data-query-depth])')).toHaveCount(1)

  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  const result = page.getByRole('table', { name: '实际运行结果', exact: true })
  await expect(result.getByRole('row', { name: /^3\s+300$/ })).toBeVisible()
  await expect(result.getByRole('row', { name: /^1\s+220$/ })).toBeVisible()
  await expect(page.getByText(/完成！本次获得/)).toBeVisible()
})

const feedbackCases: Array<LessonCase & { readonly expectedRow: RegExp; readonly actualRow: RegExp }> = [
  {
    id: 'report-2', title: '筛出整个一月的付款记录', chapter: 'reporting',
    steps: ['SELECT', 'payment_id', 'FROM', 'payments', 'WHERE', 'paid_at', '>=', "'2026-01-01 00:00:00'",
      'AND', 'paid_at', '<=', "'2026-02-01 00:00:00'"],
    expectedRow: /^P1$/, actualRow: /^P3$/,
  },
  {
    id: 'join-2', title: '保留没有员工的部门', chapter: 'joins',
    steps: ['SELECT', 'departments.name', {
      template: 'COUNT(□)', slots: [{ id: 'count-target', value: 'employees.id' }],
    }, 'FROM', 'departments', 'JOIN', 'employees', 'ON', 'departments.id', '=', 'employees.department_id', 'GROUP BY', 'departments.name'],
    expectedRow: /法务.*0/, actualRow: /研发.*2/,
  },
  {
    id: 'window-2', title: '计算并列后跳名次的排名', chapter: 'window-functions',
    steps: ['SELECT', 'student_id', ',', 'DENSE_RANK() OVER (ORDER BY score DESC)', 'FROM', 'scores',
      'ORDER BY', 'score', 'DESC', ',', 'student_id'],
    expectedRow: /^1\s+3$/, actualRow: /^1\s+2$/,
  },
]

for (const lesson of feedbackCases) {
  test(`${lesson.id} displays a mismatch heading and both SQL outputs`, async ({ page }) => {
    await page.goto(`/#/practice/${lesson.chapter}/${lesson.id}`)
    await expect(page.getByRole('heading', { name: lesson.title, exact: true })).toBeVisible()
    const expected = page.getByRole('table', { name: '预期运行结果', exact: true })
    await expect(expected).toHaveCount(0)
    await compose(page, lesson.steps)
    await page.getByRole('button', { name: '检查答案', exact: true }).click()
    await page.getByRole('button', { name: '查看运行结果', exact: true }).click()

    const feedback = page.getByRole('region', { name: '答案反馈', exact: true })
    await expect(feedback.getByRole('heading', { name: '查询结果不正确' })).toBeVisible()
    await expect(expected.getByRole('row', { name: lesson.expectedRow })).toBeVisible()
    await expect(feedback.getByRole('table', { name: '实际运行结果', exact: true }).getByRole('row', { name: lesson.actualRow })).toBeVisible()
    await expect(feedback.locator('caption')).toHaveText(['实际运行结果', '预期运行结果'])
    await expect(feedback.getByRole('columnheader', { name: '差异', exact: true })).toHaveCount(0)
    await expect(feedback.locator('[data-result-difference], p')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  })
}

test('ordinary exercises show SQL errors, discard stale results, and display zero rows', async ({ page }) => {
  await page.goto('/#/practice/filtering/filter-1')
  const run = page.getByRole('region', { name: '实际运行结果', exact: true })
  await compose(page, ['SELECT'])
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect(run.getByText('incomplete input', { exact: true })).toBeVisible()
  await expect(page.getByRole('table', { name: '预期运行结果', exact: true })).toHaveCount(0)

  await compose(page, ['employee_name', 'FROM', 'employees', 'WHERE', 'department_id', '>', '8000'])
  await expect(run).toHaveCount(0)
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect(run.getByRole('columnheader', { name: 'employee_name' })).toBeVisible()
  await expect(run).toContainText('0 行')
  await expect(run.getByRole('row')).toHaveCount(1)
})

test('payment results display both outputs until the required order matches', async ({ page }) => {
  await page.goto('/#/practice/filtering/filter-2')
  const check = page.getByRole('button', { name: '检查答案', exact: true })
  const expected = page.getByRole('table', { name: '预期运行结果', exact: true })
  const actual = page.getByRole('table', { name: '实际运行结果', exact: true })

  await compose(page, ['SELECT', 'order_id', 'FROM', 'orders'])
  await check.click()
  await expect(page.getByRole('heading', { name: '查询结果不正确', exact: true })).toBeVisible()
  await expect(expected.locator('tbody tr td:first-child')).toHaveText(['A104', 'A102'])
  await expect(actual.locator('tbody tr td:first-child')).toHaveText(['A102', 'A103', 'A104'])
  await expect(actual.getByRole('row', { name: 'A103', exact: true })).toBeVisible()
  await expect(actual.locator('caption')).toHaveCSS('background-color', 'rgb(233, 242, 254)')
  await expect(expected.locator('caption')).toHaveCSS('background-color', 'rgb(240, 241, 242)')
  const [actualPosition, expectedPosition] = await Promise.all([actual.boundingBox(), expected.boundingBox()])
  expect(actualPosition).not.toBeNull()
  expect(expectedPosition).not.toBeNull()
  if (page.viewportSize()!.width <= 767) {
    expect(expectedPosition!.x).toBeCloseTo(actualPosition!.x)
    expect(expectedPosition!.y).toBeGreaterThanOrEqual(actualPosition!.y + actualPosition!.height)
  } else {
    expect(expectedPosition!.y).toBeCloseTo(actualPosition!.y)
    expect(expectedPosition!.x).toBeGreaterThanOrEqual(actualPosition!.x + actualPosition!.width)
  }

  await compose(page, ['WHERE', 'status', '=', "'paid'", 'ORDER BY', 'created_at', 'ASC'])
  await check.click()
  await expect(page.getByRole('heading', { name: '查询结果不正确', exact: true })).toBeVisible()
  await expect(actual.locator('tbody tr td:first-child')).toHaveText(['A102', 'A104'])
  await expect(expected.locator('tbody tr td:first-child')).toHaveText(['A104', 'A102'])
  await expect(actual.getByRole('columnheader')).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)

  await page.getByRole('button', { name: /^ASC，ORDER BY 子句/ }).click()
  await page.getByRole('button', { name: /^删除 ASC，ORDER BY 子句/ }).click()
  await compose(page, ['DESC'])
  await check.click()
  await expect(page.getByRole('heading', { name: '查询正确', exact: true })).toBeVisible()
  await expect(actual.locator('tbody tr td:first-child')).toHaveText(['A104', 'A102'])
  await expect(expected).toHaveCount(0)
})

test('chapter challenge shows the actual rows on an incorrect and a correct submission', async ({ page }) => {
  await unlockPrecedingChapters(page, 'filtering-advanced')
  await page.goto('/#/challenge/filtering')
  await expect(page.getByRole('heading', { name: '章节挑战：挑选三件平价商品', exact: true })).toBeVisible()
  const run = page.getByRole('table', { name: '实际运行结果', exact: true })
  await compose(page, ['SELECT', 'product_name', 'FROM', 'products', 'WHERE', 'price', '>=', '100', 'ORDER BY', 'price', 'ASC', 'LIMIT', '3'])
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect(run.getByRole('cell', { name: '耳机', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '查询结果不正确' })).toBeVisible()

  await page.reload()
  await compose(page, ['SELECT', 'product_name', 'FROM', 'products', 'WHERE', 'price', '<=', '100', 'ORDER BY', 'price', 'ASC', 'LIMIT', '3'])
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect(run.getByRole('cell', { name: '便签', exact: true })).toBeVisible()
  await expect(run.getByRole('cell', { name: '耳机', exact: true })).toHaveCount(0)
  await expect(page.getByText(/章节挑战完成！/)).toBeVisible()
})

test('free practice filters and completes a question while its learning chapter stays locked', async ({ page }) => {
  const lesson = lessons.find((item) => item.id === 'window-6')!
  const path = page.getByRole('region', { name: '学习路径' })
  await expect(path.getByRole('link', { name: lesson.title, exact: true })).toHaveCount(0)

  await page.goto('/#/practice')
  const catalog = page.getByRole('region', { name: '自由练习' })
  await expect(catalog.getByRole('link')).toHaveCount(course.chapters.flatMap((chapter) => chapter.questions).length)
  await catalog.getByRole('combobox', { name: '知识点' }).selectOption(lesson.chapter)
  await catalog.getByRole('combobox', { name: '难度' }).selectOption('expert')
  await expect(catalog.getByRole('link')).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)

  await catalog.getByRole('link', { name: lesson.title, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`#/practice/${lesson.chapter}/${lesson.id}$`))
  await expect(page.getByRole('heading', { name: lesson.title, exact: true })).toBeVisible()
  await compose(page, lesson.steps)
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect(page.getByText('完成！本次获得 15 XP。', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: '返回自由练习', exact: true }).click()
  await expect(catalog.getByRole('combobox', { name: '知识点' })).toHaveValue(lesson.chapter)
  await expect(catalog.getByRole('combobox', { name: '难度' })).toHaveValue('expert')
  await expect(catalog.getByText('1/1 题完成', { exact: true })).toBeVisible()

  await page.goto(`/#/practice/${lesson.chapter}/${lesson.id}`)
  await expect(page.getByText('练习进度：1 次检查', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '退出练习', exact: true })).toHaveAttribute('href', '#/practice')
  await page.goto(`/#/exercise/${lesson.chapter}/${lesson.id}`)
  await expect(page.getByRole('heading', { name: '这一关还未解锁' })).toBeVisible()
  await page.goto(`/#/challenge/${lesson.chapter}`)
  await expect(page.getByRole('heading', { name: '挑战尚未解锁' })).toBeVisible()
})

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
