import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LearnPage } from '../pages/LearnPage'
import { ProgressProvider, useProgress } from '../progress/ProgressProvider'
import { createRemoteProgressCoordinator } from '../progress/remote/coordinator'
import type { ProgressApi, ProgressEnvelope } from '../progress/remote/api'
import { createInitialProgress, recordSubmission } from '../progress/rules'
import { claimDailyQuests } from '../progress/quests/daily-quests'
import type { ProgressState } from '../progress/types'
import { DailyQuests } from './DailyQuests'

const today = '2026-10-08'
const correct = (state: ProgressState, questionId: string, date = today) => recordSubmission(state, { questionId, correct: true, localDate: date })
const ready = () => correct(correct(createInitialProgress(today), 'filter-1'), 'filter-2')
const envelope = (state: ProgressState): ProgressEnvelope => ({ state, revision: state.revision, isInitial: state.revision === 0, importChoice: null })
const Probe = () => <output aria-label="gem balance">{useProgress().state.gems}</output>
const mount = (initial: ProgressState, writable = true, page = false, failOnce = false) => {
  let stored = initial
  let failure = failOnce
  const save = vi.fn(async (_revision: number, state: ProgressState) => {
    if (failure) { failure = false; throw new TypeError('Failed to fetch') }
    stored = state
    return envelope(state)
  })
  const api: ProgressApi = { save, load: async () => envelope(stored), reset: async () => envelope(stored), decideImport: async () => envelope(stored) }
  const coordinator = createRemoteProgressCoordinator(api, initial)
  return { ...render(<ProgressProvider resources={{ initial: { state: initial, persistent: true }, coordinator, writable }}>{page ? <LearnPage /> : <DailyQuests />}<Probe /></ProgressProvider>), save, stored: () => stored }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${today}T04:00:00Z`))
})
afterEach(() => vi.useRealTimers())

describe('daily quests card', () => {
  it('adds two readable goals and secondary task links without replacing the daily primary action', () => {
    mount(createInitialProgress(today), false, true)
    const card = screen.getByRole('region', { name: '每日任务' })
    expect(within(card).getByRole('heading', { name: '正确完成 2 道不同题' })).toBeInTheDocument()
    expect(within(card).getByRole('heading', { name: '完成 1 道新题' })).toBeInTheDocument()
    expect(within(card).getByRole('progressbar', { name: '任务进度：正确完成 2 道不同题' })).toHaveAttribute('aria-valuenow', '0')
    expect(within(card).getByRole('link', { name: '开始练习' })).toHaveAttribute('href', '#/exercise/filtering/filter-1')
    expect(within(card).getByRole('link', { name: '开始练习' })).toHaveAttribute('data-tone', 'secondary')
    expect(within(card).getByRole('button', { name: '完成任务后领取' })).toBeDisabled()
    expect(card).toHaveTextContent('暂无历史复习内容，今天先做新题')
    expect(document.querySelectorAll('[data-tone="primary"]')).toHaveLength(1)
  })

  it('shows a partial goal, one completed task, and the next distinct question', () => {
    mount(correct(createInitialProgress(today), 'filter-1'), false)
    const card = screen.getByRole('region', { name: '每日任务' })
    expect(within(card).getByRole('progressbar', { name: '任务进度：正确完成 2 道不同题' })).toHaveAttribute('aria-valuenow', '1')
    expect(within(card).getByRole('link', { name: '开始练习' })).toHaveAttribute('href', '#/exercise/filtering/filter-2')
    expect(within(card).getByText('已完成')).toBeInTheDocument()
    expect(within(card).queryByRole('link', { name: '开始新题' })).not.toBeInTheDocument()
  })

  it('offers an explicit review entry when historical content is available', () => {
    mount(correct(createInitialProgress('2026-10-07'), 'filter-1', '2026-10-07'), false)
    const card = screen.getByRole('region', { name: '每日任务' })
    expect(within(card).getByRole('heading', { name: '复习 1 道已学题或错题' })).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: '开始复习' })).toHaveAttribute('href', '#/exercise/filtering/filter-1')
    expect(card).toHaveTextContent('复习题也计入上面的两道题')
  })

  it('requires a click to claim, then shows the persisted five-gem reward once', async () => {
    const fixture = mount(ready())
    const user = userEvent.setup()
    await waitFor(() => expect(screen.getByRole('button', { name: '领取 5 宝石' })).toBeEnabled())
    expect(screen.getByLabelText('gem balance')).toHaveTextContent('10')
    expect(fixture.save).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '领取 5 宝石' }))
    expect(await screen.findByRole('button', { name: '今日奖励已领取' })).toBeDisabled()
    expect(within(screen.getByRole('region', { name: '每日任务' })).getByRole('status')).toHaveTextContent('已领取 5 宝石')
    expect(screen.getByLabelText('gem balance')).toHaveTextContent('15')
    expect(fixture.stored().ledger[`quest:${today}`].gems).toBe(5)
    expect(fixture.save).toHaveBeenCalledTimes(1)
  })

  it('restores a claimed state without awarding again on render', () => {
    const fixture = mount(claimDailyQuests(ready(), today).state, false)
    expect(screen.getByRole('button', { name: '今日奖励已领取' })).toBeDisabled()
    expect(screen.getByRole('region', { name: '每日任务' })).toHaveAttribute('data-quest-state', 'claimed')
    expect(fixture.save).not.toHaveBeenCalled()
    expect(screen.getByLabelText('gem balance')).toHaveTextContent('15')
  })

  it('explains a failed save and permits an idempotent retry without announcing unconfirmed gems', async () => {
    const fixture = mount(ready(), true, false, true)
    const user = userEvent.setup()
    await waitFor(() => expect(screen.getByRole('button', { name: '领取 5 宝石' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: '领取 5 宝石' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('奖励未确认，请重试')
    expect(screen.getByLabelText('gem balance')).toHaveTextContent('10')
    expect(screen.queryByText('已领取 5 宝石')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '领取 5 宝石' }))
    expect(await screen.findByRole('button', { name: '今日奖励已领取' })).toBeDisabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(fixture.stored().gems).toBe(15)
  })

  it('disables reward writes on an offline account with otherwise complete goals', () => {
    const before = ready()
    const snapshot = structuredClone(before)
    const fixture = mount(before, false)
    expect(screen.getByRole('button', { name: '领取 5 宝石' })).toBeDisabled()
    expect(screen.getByRole('region', { name: '每日任务' })).toHaveTextContent('离线只展示已同步进度，连接后才能领取')
    expect(before).toEqual(snapshot)
    expect(fixture.save).not.toHaveBeenCalled()
  })

  it('resets the displayed tasks and claim state at Beijing midnight without writing offline', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-08T15:59:59.500Z'))
    const fixture = mount(claimDailyQuests(ready(), today).state, false)
    expect(screen.getByRole('button', { name: '今日奖励已领取' })).toBeDisabled()
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    const card = screen.getByRole('region', { name: '每日任务' })
    expect(card).toHaveTextContent('2026-10-09')
    expect(within(card).getByRole('progressbar', { name: '任务进度：正确完成 2 道不同题' })).toHaveAttribute('aria-valuenow', '0')
    expect(within(card).getByRole('heading', { name: '复习 1 道已学题或错题' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '今日奖励已领取' })).not.toBeInTheDocument()
    expect(fixture.save).not.toHaveBeenCalled()
  })
})
