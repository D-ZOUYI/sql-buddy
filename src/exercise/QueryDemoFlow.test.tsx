import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { NetworkError } from '../api/client'
import { course, type SqlQuestion } from '../course'
import { ExercisePage } from '../pages/ExercisePage'
import { ProgressProvider } from '../progress/ProgressProvider'
import { createInitialProgress, recordSubmission } from '../progress/rules'
import type { ProgressCoordinator } from '../progress/transactions'
import type { ProgressState } from '../progress/types'

const date = '2026-10-08'
const clock = () => new Date(`${date}T04:00:00Z`)
const filterOne = course.chapters[0].questions.find(question => question.id === 'filter-1')!
const completed = () => recordSubmission(createInitialProgress(date), { questionId: 'filter-1', correct: true, localDate: date })

const renderFlow = (options: {
  readonly initial?: ProgressState
  readonly writable?: boolean
  readonly persistent?: boolean
  readonly gate?: Promise<void>
  readonly fail?: boolean
  readonly question?: SqlQuestion
  readonly mode?: 'lesson' | 'challenge'
} = {}) => {
  let saved = options.initial ?? createInitialProgress(date)
  let calls = 0
  let saving = false
  const persistent = options.persistent ?? true
  const coordinator: ProgressCoordinator = {
    run: async (_today, reduce) => {
      calls += 1
      const next = reduce(saved)
      const correctSubmission = next.state.questions['filter-1']?.completed
        && next.state.questions['filter-1']?.attempts !== saved.questions['filter-1']?.attempts
      if (correctSubmission) {
        saving = true
        if (options.gate) await options.gate
        if (options.fail) throw new NetworkError()
      }
      saved = next.state
      saving = false
      return { state: saved, persistent, result: next.result }
    },
    reload: async () => ({ state: saved, persistent }),
    reset: async () => ({ state: createInitialProgress(date), persistent }),
  }
  const view = render(<ProgressProvider clock={clock} resources={{ initial: { state: saved, persistent }, coordinator, writable: options.writable ?? true }}>
    <ExercisePage question={options.question ?? filterOne} chapterId="filtering" mode={options.mode} />
  </ProgressProvider>)
  return { ...view, saved: () => saved, calls: () => calls, saving: () => saving }
}

const fillCorrect = async (user: ReturnType<typeof userEvent.setup>) => {
  for (const label of ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000']) {
    await user.click(screen.getByRole('button', { name: `添加 ${label}` }))
  }
}
const locked = () => expect(screen.getByRole('region', { name: '查询过程演示' })).toHaveTextContent('答对并保存后解锁查询演示')

describe('saved lesson query demo access', () => {
  it('opens only after a correct submission is durably published', async () => {
    const user = userEvent.setup()
    let finish!: () => void
    const gate = new Promise<void>(resolve => { finish = resolve })
    const harness = renderFlow({ gate })
    locked()
    await fillCorrect(user)
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    await waitFor(() => expect(harness.saving()).toBe(true))
    expect(screen.getByText('答案正确，正在保存奖励…')).toBeInTheDocument()
    locked()
    expect(screen.queryByRole('button', { name: '查看查询过程' })).not.toBeInTheDocument()
    await act(async () => { finish() })
    expect(await screen.findByRole('button', { name: '查看查询过程' })).toBeEnabled()
    expect(harness.saved().questions['filter-1']?.completed).toBe(true)
  })

  it('does not unlock if a correct answer fails to save', async () => {
    const user = userEvent.setup()
    const harness = renderFlow({ fail: true })
    await fillCorrect(user)
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('网络')
    locked()
    expect(harness.saved().questions['filter-1']).toBeUndefined()
    expect(screen.queryByRole('button', { name: '查看查询过程' })).not.toBeInTheDocument()
    expect(screen.queryByText(/完成！本次获得/)).not.toBeInTheDocument()
  })

  it('keeps a memory-only successful attempt locked', async () => {
    const user = userEvent.setup()
    renderFlow({ persistent: false })
    await fillCorrect(user)
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    expect(await screen.findByText(/完成！本次获得/)).toBeInTheDocument()
    locked()
    expect(screen.queryByRole('button', { name: '查看查询过程' })).not.toBeInTheDocument()
  })

  it('restores access to a previously saved completed lesson without another submission', () => {
    renderFlow({ initial: completed() })
    expect(screen.getByRole('button', { name: '查看查询过程' })).toBeEnabled()
    expect(screen.queryByText(/完成！本次获得/)).not.toBeInTheDocument()
  })

  it('keeps a prior saved completion readable while a repeat submission is saving', async () => {
    const user = userEvent.setup()
    let finish!: () => void
    const gate = new Promise<void>(resolve => { finish = resolve })
    const harness = renderFlow({ initial: completed(), gate })
    await fillCorrect(user)
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    await waitFor(() => expect(harness.saving()).toBe(true))
    const trigger = screen.getByRole('button', { name: '查看查询过程' })
    expect(trigger).toBeEnabled()
    await user.click(trigger)
    expect(within(screen.getByRole('region', { name: '查询过程演示' })).getByRole('table', { name: 'employees' })).toBeInTheDocument()
    await act(async () => { finish() })
  })

  it('allows a saved completed lesson to be read offline without any writes', async () => {
    const user = userEvent.setup()
    const harness = renderFlow({ initial: completed(), writable: false })
    expect(screen.getByRole('button', { name: '检查答案' })).toBeDisabled()
    const before = structuredClone(harness.saved())
    await user.click(screen.getByRole('button', { name: '查看查询过程' }))
    await user.click(screen.getByRole('button', { name: '下一步' }))
    await user.click(screen.getByRole('button', { name: '下一步' }))
    expect(within(screen.getByRole('region', { name: '查询过程演示' })).getByRole('table', { name: '查询结果' })).toHaveTextContent('林墨')
    expect(harness.saved()).toEqual(before)
    expect(harness.calls()).toBe(0)
  })

  it('keeps an unfinished read-only lesson locked', () => {
    renderFlow({ writable: false })
    locked()
    expect(screen.queryByRole('button', { name: '查看查询过程' })).not.toBeInTheDocument()
  })

  it('does not change progress or the composed answer through demo navigation', async () => {
    const user = userEvent.setup()
    const harness = renderFlow({ initial: completed() })
    await waitFor(() => expect(harness.calls()).toBeGreaterThan(0))
    await user.click(screen.getByRole('button', { name: '添加 SELECT' }))
    const answerBefore = screen.getByLabelText('答案编辑区').textContent
    const savedBefore = structuredClone(harness.saved())
    const callsBefore = harness.calls()
    await user.click(screen.getByRole('button', { name: '查看查询过程' }))
    await user.click(screen.getByRole('button', { name: '下一步' }))
    await user.click(screen.getByRole('button', { name: '重新演示' }))
    await user.click(screen.getByRole('button', { name: '收起查询过程' }))
    expect(harness.saved()).toEqual(savedBefore)
    expect(harness.calls()).toBe(callsBefore)
    expect(screen.getByLabelText('答案编辑区').textContent).toBe(answerBefore)
  })

  it('does not unlock through hints or wrong submissions', async () => {
    const user = userEvent.setup()
    const harness = renderFlow()
    await user.click(screen.getByRole('button', { name: '提示' }))
    expect(await screen.findByText(filterOne.hints[0])).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '添加 SELECT' }))
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    await waitFor(() => expect(harness.saved().questions['filter-1']?.attempts).toBe(1))
    locked()
    expect(screen.queryByRole('button', { name: '查看查询过程' })).not.toBeInTheDocument()
  })

  it('does not treat viewing a reference answer as completion', async () => {
    const user = userEvent.setup()
    const harness = renderFlow({ question: { ...filterOne, difficulty: 'medium' } })
    await user.click(screen.getByRole('button', { name: '查看答案' }))
    await user.click(screen.getByRole('button', { name: '确认查看答案' }))
    expect(await screen.findByRole('region', { name: /^参考答案$/ })).toBeInTheDocument()
    expect(harness.saved().mistakes['filter-1']?.status).toBe('pending')
    expect(harness.saved().questions['filter-1']?.completed).not.toBe(true)
    locked()
  })

  it('has no demo in challenge mode even when the ordinary lesson is complete', () => {
    renderFlow({ initial: completed(), mode: 'challenge' })
    expect(screen.queryByRole('region', { name: '查询过程演示' })).not.toBeInTheDocument()
  })

  it('has no empty demo card for questions without a preset', () => {
    renderFlow({ question: course.chapters[0].questions.find(question => question.id === 'filter-2')! })
    expect(screen.queryByRole('region', { name: '查询过程演示' })).not.toBeInTheDocument()
  })
})
