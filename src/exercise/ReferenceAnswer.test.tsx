import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { NetworkError } from '../api/client'
import { questionById } from '../course/selectors'
import { ExercisePage } from '../pages/ExercisePage'
import { ProgressProvider, type ProgressProviderResources } from '../progress/ProgressProvider'
import { createInitialProgress, recordSubmission } from '../progress/rules'
import { PROGRESS_STORAGE_KEY } from '../progress/storage'
import type { ProgressCoordinator } from '../progress/transactions'
import type { ProgressState } from '../progress/types'

const clock = () => new Date('2026-10-08T04:00:00Z')
const initial = createInitialProgress('2026-10-08')
const medium = questionById('filter-3')!
const readState = (): ProgressState => JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY)!) as ProgressState
const renderLesson = async (id = medium.id, mode: 'lesson' | 'challenge' = 'lesson', resources?: ProgressProviderResources) => {
  if (!resources) window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(initial))
  await act(async () => { render(<ProgressProvider clock={clock} resources={resources}><ExercisePage question={questionById(id)!} chapterId="filtering" mode={mode} /></ProgressProvider>) })
}

const noWriteCoordinator = (state = initial): ProgressCoordinator => ({
  run: async () => { throw new NetworkError() },
  reload: async () => ({ state, persistent: true }),
  reset: async () => { throw new NetworkError() },
})

describe('reference answer interaction', () => {
  it('requires confirmation, supports keyboard cancellation, and keeps progress unchanged on cancel', async () => {
    const user = userEvent.setup()
    await renderLesson()
    expect(screen.getByText('中等')).toBeInTheDocument()
    const trigger = screen.getByRole('button', { name: '查看答案' })
    await user.click(trigger)
    expect(screen.getByRole('dialog', { name: '查看参考答案？' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '参考答案' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '继续自己尝试' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: '确认查看答案' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(readState().mistakes).toEqual({})
    expect(readState().xp).toBe(0)
  })

  it('reveals complete SQL and each explanation only after saving pending review, without filling or rewarding', async () => {
    const user = userEvent.setup()
    await renderLesson()
    await user.click(screen.getByRole('button', { name: '查看答案' }))
    await user.click(screen.getByRole('button', { name: '确认查看答案' }))
    const panel = await screen.findByRole('region', { name: '参考答案' })
    expect(within(panel).getByLabelText('参考 SQL')).toHaveTextContent('SELECT product_name')
    expect(within(panel).getByLabelText('参考 SQL')).toHaveTextContent('LIMIT 3;')
    for (const explanation of Object.values(medium.explanations)) expect(within(panel).getByText(explanation!)).toBeInTheDocument()
    expect(within(screen.getByLabelText('答案编辑区')).queryAllByTestId('placed-token')).toHaveLength(0)
    const state = readState()
    expect(state.mistakes[medium.id]?.status).toBe('pending')
    expect(state.questions[medium.id]).toBeUndefined()
    expect(state.xp).toBe(0)
    expect(state.gems).toBe(0)
    expect(state.activity).toEqual({})
    await user.click(screen.getByRole('button', { name: '收起答案' }))
    expect(screen.queryByRole('region', { name: '参考答案' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '检查答案' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: '添加 SELECT' }))
    expect(screen.getByRole('button', { name: '检查答案' })).toBeEnabled()
  })

  it('still requires a manual correct submission after viewing a solution', async () => {
    const user = userEvent.setup()
    await renderLesson()
    await user.click(screen.getByRole('button', { name: '查看答案' }))
    await user.click(screen.getByRole('button', { name: '确认查看答案' }))
    await screen.findByRole('region', { name: '参考答案' })
    for (const label of ['SELECT', 'product_name', 'FROM', 'products', 'WHERE', 'price', '<=', '100', 'ORDER BY', 'price', 'ASC', 'LIMIT', '3']) {
      await user.click(screen.getByRole('button', { name: `添加 ${label}` }))
    }
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    expect(await screen.findByText('完成！本次获得 15 XP。')).toBeInTheDocument()
    await waitFor(() => expect(readState().questions[medium.id]).toMatchObject({ completed: true, attempts: 1 }))
    expect(readState().mistakes[medium.id]?.status).toBe('pending')
  })

  it.each(['filter-1', 'filter-2'])('%s keeps hints but does not expose a complete answer', async (id) => {
    await renderLesson(id)
    expect(screen.getByRole('button', { name: '提示' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '查看答案' })).not.toBeInTheDocument()
  })

  it('does not expose hints or solutions inside chapter challenges', async () => {
    await renderLesson(medium.id, 'challenge')
    expect(screen.queryByRole('button', { name: '提示' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '查看答案' })).not.toBeInTheDocument()
  })

  it('disables incomplete answer viewing in offline read-only mode', async () => {
    await renderLesson(medium.id, 'lesson', { initial: { state: initial, persistent: true }, coordinator: noWriteCoordinator(), writable: false })
    expect(screen.getByRole('button', { name: '查看答案' })).toBeDisabled()
  })

  it('retains the confirmation and never leaks the answer when saving pending review fails', async () => {
    const user = userEvent.setup()
    await renderLesson(medium.id, 'lesson', { initial: { state: initial, persistent: true }, coordinator: noWriteCoordinator(), writable: true })
    await user.click(screen.getByRole('button', { name: '查看答案' }))
    await user.click(screen.getByRole('button', { name: '确认查看答案' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('网络')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '参考答案' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '确认查看答案' })).toBeEnabled()
  })

  it('allows completed answers to be read without writes, rewards or reopening mastered mistakes', async () => {
    const user = userEvent.setup()
    let state = recordSubmission(createInitialProgress('2026-10-07'), { questionId: medium.id, correct: false, localDate: '2026-10-07' })
    state = recordSubmission(state, { questionId: medium.id, correct: true, localDate: '2026-10-08' })
    expect(state.mistakes[medium.id]?.status).toBe('mastered')
    await renderLesson(medium.id, 'lesson', { initial: { state, persistent: true }, coordinator: noWriteCoordinator(state), writable: false })
    const trigger = screen.getByRole('button', { name: '查看答案' })
    expect(trigger).toBeEnabled()
    await user.click(trigger)
    expect(await screen.findByRole('region', { name: '参考答案' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(state.mistakes[medium.id]?.status).toBe('mastered')
  })

  it('preserves a mastered question completed on another device while confirmation was open', async () => {
    const user = userEvent.setup()
    let persisted = initial
    const coordinator: ProgressCoordinator = {
      run: async (_today, reduce) => {
        const result = reduce(persisted)
        persisted = result.state
        return { ...result, persistent: true }
      },
      reload: async () => ({ state: persisted, persistent: true }),
      reset: async () => { throw new Error('Reset is outside this flow') },
    }
    await renderLesson(medium.id, 'lesson', { initial: { state: initial, persistent: true }, coordinator, writable: true })
    await user.click(screen.getByRole('button', { name: '查看答案' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    let otherDevice = recordSubmission(createInitialProgress('2026-10-07'), { questionId: medium.id, correct: false, localDate: '2026-10-07' })
    otherDevice = recordSubmission(otherDevice, { questionId: medium.id, correct: true, localDate: '2026-10-08' })
    persisted = otherDevice
    await user.click(screen.getByRole('button', { name: '确认查看答案' }))
    expect(await screen.findByRole('region', { name: '参考答案' })).toBeInTheDocument()
    expect(persisted).toEqual(otherDevice)
    expect(persisted.mistakes[medium.id]?.status).toBe('mastered')
    expect(screen.getByText('练习进度：2 次检查')).toBeInTheDocument()
  })
})
