import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { NetworkError } from '../api/client'
import { course } from '../course'
import { ProgressProvider } from '../progress/ProgressProvider'
import { createInitialProgress } from '../progress/rules'
import type { ProgressCoordinator } from '../progress/transactions'
import { ExercisePage } from './ExercisePage'
import { StatsPage } from './StatsPage'

const initial = createInitialProgress('2026-09-30')
const clock = () => new Date('2026-09-30T04:00:00Z')
const coordinator: ProgressCoordinator = {
  run: async (_today, reduce) => {
    const next = reduce(initial)
    if (next.state !== initial) throw new NetworkError()
    return { ...next, persistent: true }
  },
  reload: async () => ({ state: initial, persistent: true }),
  reset: async () => { throw new NetworkError() },
}
const renderRemote = (children: React.ReactNode, writable: boolean, resourceCoordinator = coordinator) => render(<ProgressProvider clock={clock} resources={{
  initial: { state: initial, persistent: true }, coordinator: resourceCoordinator, writable,
}}>{children}</ProgressProvider>)
const question = course.chapters[0].questions[0]

describe('remote learning controls', () => {
  it('disables answer and hint actions in read-only mode', () => {
    renderRemote(<ExercisePage question={question} chapterId="filtering" />, false)
    expect(screen.getByRole('button', { name: '检查答案' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '提示' })).toBeDisabled()
  })

  it('disables account reset in read-only mode', () => {
    renderRemote(<StatsPage />, false)
    expect(screen.getByRole('button', { name: '重置学习进度' })).toBeDisabled()
  })

  it('catches a failed answer write without showing a reward receipt', async () => {
    renderRemote(<ExercisePage question={question} chapterId="filtering" />, true)
    for (const label of ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000']) {
      await userEvent.click(screen.getByRole('button', { name: `添加 ${label}` }))
    }
    await userEvent.click(screen.getByRole('button', { name: '检查答案' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('网络')
    expect(screen.queryByText(/完成！本次获得/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '检查答案' })).toBeEnabled()
  })

  it('catches a failed hint write without revealing an unsaved hint', async () => {
    renderRemote(<ExercisePage question={question} chapterId="filtering" />, true)
    await userEvent.click(screen.getByRole('button', { name: '提示' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('网络')
    expect(screen.queryByText(question.hints[0])).not.toBeInTheDocument()
  })

  it('keeps account reset open and announces a failed remote reset', async () => {
    renderRemote(<StatsPage />, true)
    await userEvent.click(screen.getByRole('button', { name: '重置学习进度' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('账号')
    await userEvent.click(screen.getByRole('button', { name: '确认重置' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('网络')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('keeps keyboard focus inside the account reset confirmation', async () => {
    const user = userEvent.setup()
    renderRemote(<StatsPage />, true)
    await user.click(screen.getByRole('button', { name: '重置学习进度' }))
    const cancel = screen.getByRole('button', { name: '取消' })
    const confirm = screen.getByRole('button', { name: '确认重置' })
    expect(cancel).toHaveFocus()
    await user.tab({ shift: true })
    expect(confirm).toHaveFocus()
    await user.tab()
    expect(cancel).toHaveFocus()
    expect(document.body.style.overflow).toBe('hidden')
    await user.click(cancel)
    expect(document.body.style.overflow).not.toBe('hidden')
  })

  it('retains modal focus and prevents dismissal while a reset is being saved', async () => {
    const user = userEvent.setup()
    let finish: (() => void) | undefined
    renderRemote(<StatsPage />, true, {
      ...coordinator,
      reset: () => new Promise((resolve) => { finish = () => resolve({ state: initial, persistent: true }) }),
    })
    await user.click(screen.getByRole('button', { name: '重置学习进度' }))
    await user.click(screen.getByRole('button', { name: '确认重置' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveFocus()
    await user.tab()
    expect(dialog).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(dialog).toBeInTheDocument()
    await act(async () => { finish!() })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重置学习进度' })).toHaveFocus()
  })
})
