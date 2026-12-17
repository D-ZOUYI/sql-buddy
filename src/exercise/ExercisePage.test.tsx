import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { course } from '../course'
import { addToken, emptyAnswer } from '../composer/composer'
import { ProgressProvider } from '../progress/ProgressProvider'
import { createInitialProgress } from '../progress/rules'
import { PROGRESS_STORAGE_KEY } from '../progress/storage'
import type { StorageLike } from '../progress/types'
import { ExercisePage } from '../pages/ExercisePage'
import { ClauseBoard } from './ClauseBoard'
import { validateAnswer } from '../validation/validate-answer'

const filterOne = course.chapters[0].questions.find((question) => question.id === 'filter-1')!
const filterTwo = course.chapters[0].questions.find((question) => question.id === 'filter-2')!
const groupOne = course.chapters[1].questions.find((question) => question.id === 'group-1')!
const joinThree = course.chapters[2].questions.find((question) => question.id === 'join-3')!

const day = (value: number) => new Date(`2026-09-${String(value).padStart(2, '0')}T04:00:00.000Z`)
const renderExercise = (question = filterOne, clock: () => Date = () => day(1)) => render(<ProgressProvider clock={clock}><ExercisePage question={question} chapterId={question === groupOne ? 'grouping' : 'filtering'} /></ProgressProvider>)
const add = async (user: ReturnType<typeof userEvent.setup>, labels: readonly string[]) => {
  for (const label of labels) await user.click(screen.getByRole('button', { name: `添加 ${label}` }))
}

class SeedStorage implements StorageLike {
  constructor(private raw: string | null) {}
  getItem(key: string) { return key === PROGRESS_STORAGE_KEY ? this.raw : null }
  setItem(key: string, value: string) { if (key === PROGRESS_STORAGE_KEY) this.raw = value }
  removeItem(key: string) { if (key === PROGRESS_STORAGE_KEY) this.raw = null }
}

describe('ExercisePage', () => {
  it('highlights a selected clause and adds the next field, operator and value there', async () => {
    const user = userEvent.setup()
    renderExercise(filterTwo)
    await add(user, ['SELECT', 'WHERE', 'ORDER BY', 'created_at'])
    const whereButton = screen.getByRole('button', { name: 'WHERE 子句' })
    whereButton.focus()
    await user.keyboard('{Enter}')
    expect(whereButton).toHaveAttribute('aria-pressed', 'true')
    const where = screen.getByRole('heading', { name: 'WHERE 子句' }).parentElement!
    expect(where).toHaveAttribute('data-clause-selected', 'true')
    expect(within(where).getByText('添加到这里')).toBeVisible()
    expect(screen.getByText('字段将加入 WHERE')).toBeVisible()
    await add(user, ['status', '=', "'paid'"])
    expect(within(where).getAllByTestId('sql-token').map((token) => token.textContent)).toEqual(['WHERE', 'status', '=', "'paid'"])
    expect(where.querySelector('[data-recent="true"]')).toHaveTextContent("'paid'")
    const orderBy = screen.getByRole('heading', { name: 'ORDER BY 子句' }).parentElement!
    expect(within(orderBy).getAllByTestId('sql-token').map((token) => token.textContent)).toEqual(['ORDER BY', 'created_at'])
    await user.click(orderBy)
    expect(whereButton).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('字段将加入 ORDER BY')).toBeVisible()
    await add(user, ['FROM', 'orders'])
    expect(screen.queryByText('字段将加入 ORDER BY')).not.toBeInTheDocument()
    expect(within(screen.getByRole('heading', { name: 'FROM 子句' }).parentElement!).getByText('orders')).toBeVisible()
  })

  it('exposes the token bank by category and keeps the data table available independently', async () => {
    const user = userEvent.setup()
    renderExercise()
    const bank = screen.getByRole('region', { name: 'SQL 令牌库' })
    expect(within(bank).getByRole('heading', { name: '令牌库' })).toBeVisible()
    expect(within(bank).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['关键字', '字段', '运算符', '值'])
    const schema = screen.getByText('数据表', { exact: true })
    expect(schema.closest('details')).toHaveAttribute('open')
    await user.click(schema)
    expect(schema.closest('details')).not.toHaveAttribute('open')
    await user.click(within(bank).getByRole('button', { name: '添加 WHERE' }))
    expect(within(screen.getByRole('region', { name: '答案编辑区' })).getByRole('heading', { name: 'WHERE 子句' })).toBeInTheDocument()
  })

  it('ignores an empty check and still awards first-try XP for the first real submission', async () => {
    const user = userEvent.setup()
    renderExercise()
    const check = screen.getByRole('button', { name: '检查答案' })
    expect(check).toBeDisabled()
    await user.click(check)
    expect(screen.getByText('练习进度：0 次检查')).toBeInTheDocument()
    await add(user, ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000'])
    await user.click(check)
    expect(await screen.findByText('完成！本次获得 15 XP。')).toBeInTheDocument()
    const saved = JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY) ?? '{}')
    expect(saved.questions['filter-1'].attempts).toBe(1)
    expect(saved.mistakes['filter-1']).toBeUndefined()
  })

  it('summarizes an incorrect check beside the button and focuses its detailed feedback on request', async () => {
    const user = userEvent.setup()
    renderExercise()
    await add(user, ['SELECT'])
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    const detail = screen.getByRole('region', { name: '答案反馈' })
    const jump = screen.getByRole('button', { name: '查看详细反馈' })
    expect(jump.parentElement).toHaveTextContent(/SELECT/)
    await user.click(jump)
    expect(detail).toHaveFocus()

    await user.click(within(detail).getByRole('button', { name: '前往 FROM 令牌' }))
    expect(screen.getByRole('button', { name: '添加 FROM' })).toHaveFocus()
    await user.click(within(detail).getByRole('button', { name: '定位 SELECT 子句' }))
    expect(screen.getByRole('heading', { name: 'SELECT 子句' }).parentElement).toHaveFocus()
    await add(user, ['employee_name'])
    expect(screen.queryByText('答错了。请检查 SELECT 子句。')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '查看详细反馈' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'SELECT 子句' }).parentElement).toHaveAttribute('data-clause-status', 'building')
  })

  it('adds filter tokens in click order and groups them by their clicked clauses', async () => {
    const user = userEvent.setup()
    renderExercise()

    await add(user, ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000'])

    const board = screen.getByLabelText('答案编辑区')
    expect(within(board).getByRole('heading', { name: 'SELECT 子句' })).toBeInTheDocument()
    expect(within(board).getByRole('heading', { name: 'FROM 子句' })).toBeInTheDocument()
    expect(within(board).getByRole('heading', { name: 'WHERE 子句' })).toBeInTheDocument()
    expect(within(board).getAllByTestId('placed-token').map((element) => within(element).getByTestId('sql-token').textContent)).toEqual([
      'SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000',
    ])
  }, 10_000)

  it('preserves a wrong SELECT field, marks it, and succeeds after replacement', async () => {
    const user = userEvent.setup()
    renderExercise()
    await add(user, ['SELECT', 'department_id', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000'])
    await user.click(screen.getByRole('button', { name: '检查答案' }))

    const selectGroup = screen.getByRole('heading', { name: 'SELECT 子句' }).parentElement!
    expect(selectGroup).toHaveAttribute('data-clause-status', 'token')
    expect(selectGroup).toHaveAttribute('data-error-motion', 'clause')
    expect(selectGroup.querySelector('[data-icon="error"]')).toBeInTheDocument()
    expect(selectGroup).toHaveTextContent('状态：令牌不匹配')
    expect(screen.getByText(/SELECT 子句的内容或必填项不正确/)).toBeInTheDocument()
    expect(screen.getAllByTestId('placed-token')[0]).toHaveTextContent('SELECT')

    await user.click(screen.getByRole('button', { name: /^department_id，SELECT 子句/ }))
    await user.click(screen.getByRole('button', { name: /^删除 department_id，/ }))
    while (screen.queryAllByTestId('placed-token').length > 0) {
      const remaining = within(screen.getAllByTestId('placed-token')[0])
      await user.click(remaining.getByTestId('sql-token'))
      await user.click(remaining.getByRole('button', { name: /^删除 / }))
    }
    await add(user, ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000'])
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    expect(await screen.findByText('完成！本次获得 10 XP。')).toBeInTheDocument()
    expect(screen.getByText('今日学习奖励：+10 宝石。')).toBeInTheDocument()
  }, 10_000)

  it('does not silently fix reversed FROM and SELECT clauses', async () => {
    const user = userEvent.setup()
    renderExercise()
    await add(user, ['FROM', 'employees', 'SELECT', 'employee_name', 'WHERE', 'salary', '>', '8000'])
    await user.click(screen.getByRole('button', { name: '检查答案' }))

    const board = screen.getByLabelText('答案编辑区')
    expect(within(board).getAllByTestId('placed-token').map((element) => within(element).getByTestId('sql-token').textContent)).toEqual(['FROM', 'employees', 'SELECT', 'employee_name', 'WHERE', 'salary', '>', '8000'])
    expect(within(board).getByRole('heading', { name: 'FROM 子句' }).parentElement).toHaveAttribute('data-clause-status', 'order')
    expect(screen.getByText('FROM 子句的位置不正确。')).toBeInTheDocument()
  })

  it('reveals one hint per click and records it as a mistake', async () => {
    const user = userEvent.setup()
    renderExercise()
    await user.click(screen.getByRole('button', { name: '提示' }))
    expect(screen.getByText(filterOne.hints[0])).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '提示' })).toBeDisabled()
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem('sql-buddy-progress') ?? '{}').mistakes['filter-1'].status).toBe('pending'))
  })

  it('prevents duplicate checks while one action is saving and reveals one configured hint per click', async () => {
    const user = userEvent.setup()
    const twoHints = { ...filterOne, hints: ['先从 SELECT 开始。', '再确认 WHERE 的比较条件。'] }
    render(<ProgressProvider clock={() => day(1)}><ExercisePage question={twoHints} chapterId="filtering" /></ProgressProvider>)

    await add(user, ['SELECT'])
    const check = screen.getByRole('button', { name: '检查答案' })
    fireEvent.click(check)
    expect(check).toBeDisabled()
    fireEvent.click(check)
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem('sql-buddy-progress') ?? '{}').questions['filter-1'].attempts).toBe(1))

    await user.click(screen.getByRole('button', { name: '提示' }))
    expect(screen.getByText(twoHints.hints[0])).toBeInTheDocument()
    expect(screen.queryByText(twoHints.hints[1])).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '提示' }))
    expect(screen.getByText(twoHints.hints[1])).toBeInTheDocument()
  })

  it('reveals the integrated delete control for only the selected token', async () => {
    const user = userEvent.setup()
    renderExercise()
    await add(user, ['SELECT', 'employee_name', 'FROM'])
    const board = screen.getByRole('region', { name: '答案编辑区' })
    expect(within(board).queryByText(/拖动/)).not.toBeInTheDocument()
    expect(within(board).queryByRole('button', { name: /^删除 / })).not.toBeInTheDocument()
    const [select, employeeName] = within(board).getAllByTestId('sql-token')
    await user.click(select)
    expect(select).toHaveAttribute('aria-pressed', 'true')
    expect(within(board).getByRole('button', { name: /^删除 SELECT，/ }).parentElement).toBe(select.parentElement)
    await user.click(employeeName)
    expect(select).toHaveAttribute('aria-pressed', 'false')
    expect(within(board).queryByRole('button', { name: /^删除 SELECT，/ })).not.toBeInTheDocument()
    const remove = within(board).getByRole('button', { name: /^删除 employee_name，/ })
    expect(remove.parentElement).toBe(employeeName.parentElement)
    await user.click(remove)
    expect(within(board).getAllByTestId('sql-token').map((token) => token.textContent)).toEqual(['SELECT', 'FROM'])
    expect(within(board).queryByRole('button', { name: /^删除 / })).not.toBeInTheDocument()
    expect(board).toHaveFocus()
  })

  it('maps repeated JOIN feedback to the actual displayed JOIN group', () => {
    const pick = (id: string) => joinThree.tokens.find((token) => token.id === id)!
    const answer = [
      'select-keyword', 'customers-name', 'payments-amount', 'from-keyword', 'customers-table',
      'join-payments-keyword', 'join-payments-table', 'join-payments-on', 'join-payments-orders-id', 'join-payments-equals', 'join-payments-order-id',
      'join-orders-keyword', 'left-join-payments', 'join-orders-on', 'join-orders-customers-id', 'join-orders-equals', 'join-orders-customer-id',
      'where-keyword', 'payments-status', 'equals', 'paid-value',
    ].reduce((current, id) => addToken(current, pick(id)), emptyAnswer())
    render(<ClauseBoard answer={answer} feedback={validateAnswer(answer, joinThree)} selectedSlot={null} onReorder={() => undefined} onRemove={() => undefined} onSelectSlot={() => undefined} />)

    const joins = screen.getAllByRole('heading', { name: 'JOIN 子句' }).map((heading) => heading.parentElement!)
    expect(joins[0]).toHaveTextContent('payments')
    expect(joins[0]).toHaveAttribute('data-clause-status', 'correct')
    expect(joins[1]).toHaveTextContent('LEFT JOIN payments')
    expect(joins[1]).toHaveAttribute('data-clause-status', 'token')
  })

  it('gives duplicate placed tokens and semantic slots distinct accessible control names', async () => {
    const user = userEvent.setup()
    const duplicate = [
      filterOne.tokens.find((token) => token.id === 'select-keyword')!,
      filterOne.tokens.find((token) => token.id === 'employee-name')!,
      filterOne.tokens.find((token) => token.id === 'employee-name')!,
    ].reduce(addToken, emptyAnswer())
    const semantic = [
      groupOne.tokens.find((token) => token.id === 'select-keyword')!,
      groupOne.tokens.find((token) => token.id === 'count-slot')!,
    ].reduce(addToken, emptyAnswer())
    render(<><ClauseBoard answer={duplicate} feedback={null} selectedSlot={null} onReorder={() => undefined} onRemove={() => undefined} onSelectSlot={() => undefined} /><ClauseBoard answer={semantic} feedback={null} selectedSlot={null} onReorder={() => undefined} onRemove={() => undefined} onSelectSlot={() => undefined} /></>)

    await user.click(screen.getByRole('button', { name: 'employee_name，SELECT 子句，第 2 个' }))
    expect(screen.getByRole('button', { name: '删除 employee_name，SELECT 子句，第 2 个' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'employee_name，SELECT 子句，第 3 个' }))
    expect(screen.getByRole('button', { name: '删除 employee_name，SELECT 子句，第 3 个' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /COUNT\(□\)，SELECT 子句，第 2 个，槽位 count-target，未填充/ })).toBeInTheDocument()
  })

  it('filters semantic slot choices, supports refilling, and clears its selection after deletion', async () => {
    const user = userEvent.setup()
    renderExercise(groupOne)
    await add(user, ['SELECT', 'department_id', 'COUNT(□)'])
    await user.click(screen.getByRole('button', { name: 'SELECT 子句' }))
    expect(screen.getByText('字段将加入 SELECT')).toBeVisible()
    await user.click(screen.getByRole('button', { name: /COUNT\(□\).*槽位 count-target，未填充/ }))
    expect(screen.queryByText('字段将加入 SELECT')).not.toBeInTheDocument()
    expect(screen.queryByText('添加到这里')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '添加 *' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '添加 department_id' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '添加 *' }))
    expect(screen.getByRole('button', { name: /COUNT\(□\).*槽位 count-target，已填入 \*/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^COUNT\(□\)，SELECT 子句，第 3 个$/ }))
    await user.click(screen.getByRole('button', { name: /^删除 COUNT\(□\)，/ }))
    expect(screen.getByRole('button', { name: '添加 department_id' })).toBeInTheDocument()
    expect(screen.getByText('字段将加入 SELECT')).toBeVisible()
  })

  it('freezes a correct answer, shows first-completion XP, and exposes one next action', async () => {
    const user = userEvent.setup()
    renderExercise()
    await add(user, ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000'])
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    expect(await screen.findByText('完成！本次获得 15 XP。')).toBeInTheDocument()
    expect(screen.getByText('今日学习奖励：+10 宝石。')).toBeInTheDocument()
    expect(screen.getAllByTestId('reward-celebration')).toHaveLength(1)
    expect(screen.getByRole('button', { name: '添加 SELECT' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^SELECT，SELECT 子句/ })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /^删除 SELECT，/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '检查答案' })).toBeDisabled()
    expect(screen.getAllByRole('link', { name: '下一步' })).toHaveLength(1)
    expect(screen.getByRole('link', { name: '下一步' })).toHaveAttribute('href', '#/exercise/filtering/filter-2')
  })

  it('explains that a same-day replay has already received its reward', async () => {
    const user = userEvent.setup()
    const first = renderExercise()
    await add(user, ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000'])
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem('sql-buddy-progress') ?? '{}').questions['filter-1'].completed).toBe(true))
    first.unmount()

    renderExercise()
    await add(user, ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000'])
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    expect(await screen.findByText(/今日奖励已获得/)).toBeInTheDocument()
    expect(screen.queryByTestId('reward-celebration')).not.toBeInTheDocument()
  })

  it('shows the five XP review receipt on a later day', async () => {
    const user = userEvent.setup()
    const first = renderExercise()
    await add(user, ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000'])
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    await screen.findByText(/本次获得 15 XP/)
    first.unmount()

    renderExercise(filterOne, () => day(2))
    await add(user, ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000'])
    await user.click(screen.getByRole('button', { name: '检查答案' }))

    expect(await screen.findByText(/本次获得 5 XP/)).toBeInTheDocument()
  })

  it('restores the editor and shows a date warning when reward settlement rejects a backwards clock', async () => {
    const user = userEvent.setup()
    const storage = new SeedStorage(JSON.stringify(createInitialProgress('2026-09-02')))
    render(<ProgressProvider storage={storage} clock={() => day(1)}><ExercisePage question={filterOne} chapterId="filtering" /></ProgressProvider>)
    await add(user, ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000'])

    await user.click(screen.getByRole('button', { name: '检查答案' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('请校准日期后重试')
    expect(screen.getByRole('button', { name: '检查答案' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '添加 SELECT' })).toBeEnabled()
    expect(document.querySelector('[data-page="exercise"]')).toHaveAttribute('data-phase', 'building')
    expect(screen.queryByText(/完成！本次获得/)).not.toBeInTheDocument()
  })

  it('submits exactly once for one check click and exposes accessible tables and feedback', async () => {
    const user = userEvent.setup()
    renderExercise()
    expect(screen.getByRole('table', { name: 'employees' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '添加 SELECT' })).toBeInTheDocument()
    expect(screen.getByLabelText('答案反馈')).toHaveAttribute('aria-live', 'polite')
    await add(user, ['SELECT'])
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem('sql-buddy-progress') ?? '{}').questions['filter-1'].attempts).toBe(1))
  })

  it('shows a diagnostic instead of a broken editor for an invalid question configuration', () => {
    const invalidQuestion = { ...filterOne, acceptedAnswers: [[{ kind: 'select' as const, tokenIds: ['missing-token'] }]] }
    render(<ProgressProvider><ExercisePage question={invalidQuestion} chapterId="filtering" /></ProgressProvider>)
    expect(screen.getByText('练习配置无法加载')).toBeInTheDocument()
    expect(screen.getByText(`题目 ID：${filterOne.id}`)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '返回学习路径' })).toBeInTheDocument()
  })

  it('rejects an accepted semantic pattern that omits its required slot value', () => {
    const invalidQuestion = {
      ...groupOne,
      acceptedAnswers: [[
        { kind: 'select' as const, tokenIds: ['select-keyword', 'department-id', 'count-slot'] },
        { kind: 'from' as const, tokenIds: ['from-keyword', 'employees-table'] },
        { kind: 'groupBy' as const, tokenIds: ['group-by-keyword', 'department-id'] },
      ]],
    }
    render(<ProgressProvider><ExercisePage question={invalidQuestion} chapterId="grouping" /></ProgressProvider>)
    expect(screen.getByText('练习配置无法加载')).toBeInTheDocument()
    expect(screen.getByText(`题目 ID：${groupOne.id}`)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '返回学习路径' })).toBeInTheDocument()
  })

  it('rejects an accepted semantic pattern with an incompatible slot token kind', () => {
    const invalidQuestion = {
      ...groupOne,
      acceptedAnswers: [[
        { kind: 'select' as const, tokenIds: ['select-keyword', 'department-id', 'count-slot', 'department-id'] },
        { kind: 'from' as const, tokenIds: ['from-keyword', 'employees-table'] },
        { kind: 'groupBy' as const, tokenIds: ['group-by-keyword', 'department-id'] },
      ]],
    }
    render(<ProgressProvider><ExercisePage question={invalidQuestion} chapterId="grouping" /></ProgressProvider>)
    expect(screen.getByText('练习配置无法加载')).toBeInTheDocument()
    expect(screen.getByText(`题目 ID：${groupOne.id}`)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '返回学习路径' })).toBeInTheDocument()
  })
})
