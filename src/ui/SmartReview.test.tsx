import { act, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { course } from '../course'
import { settleStreak } from '../progress/growth/streak'
import { LearnPage } from '../pages/LearnPage'
import { MistakesPage } from '../pages/MistakesPage'
import { ProgressProvider, type ProgressProviderResources } from '../progress/ProgressProvider'
import { completeChallenge, createInitialProgress, recordSubmission } from '../progress/rules'
import type { ProgressState } from '../progress/types'
import { SmartReviewSchedule, SmartReviewSummary } from './SmartReview'

const start = () => createInitialProgress('2026-10-01')
const correct = (state: ProgressState, id: string, date = '2026-10-01') => recordSubmission(state, { questionId: id, correct: true, localDate: date })
const wrong = (state: ProgressState, id: string, date = '2026-10-01') => recordSubmission(state, { questionId: id, correct: false, localDate: date })
const resources = (state: ProgressState): ProgressProviderResources => ({
  initial: { state, persistent: true }, writable: false,
  coordinator: {
    run: async () => { throw new Error('review-display-must-not-write') },
    reset: async () => { throw new Error('review-display-must-not-reset') },
    reload: async () => ({ state, persistent: true }),
  },
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-08T04:00:00+00:00'))
})
afterEach(() => vi.useRealTimers())

describe('smart review presentation', () => {
  it('offers a secondary summary without changing the existing daily primary action', () => {
    const learned = correct(start(), 'filter-1')
    const observedToday = { ...learned, ...settleStreak(learned, '2026-10-08') }
    render(<ProgressProvider resources={resources(observedToday)}><LearnPage /></ProgressProvider>)
    const summary = screen.getByRole('region', { name: '今日复习' })
    expect(summary).toHaveTextContent('1 道题到期')
    expect(within(summary).getByRole('link', { name: '查看复习安排' })).toHaveAttribute('href', '#/mistakes')
    expect(within(summary).getByRole('link')).toHaveAttribute('data-tone', 'secondary')
    expect(document.querySelectorAll('[data-tone="primary"][data-action="daily-practice"]')).toHaveLength(1)
  })

  it('prioritizes a due mistake and distinguishes its link from the old pending list', () => {
    const state = wrong(correct(start(), 'filter-1'), 'filter-3', '2026-10-07')
    render(<ProgressProvider resources={resources(state)}><MistakesPage /></ProgressProvider>)
    const reviews = screen.getByRole('region', { name: '智能复习' })
    const links = within(reviews).getAllByRole('link')
    expect(links[0]).toHaveAccessibleName('复习 挑选三件平价商品')
    expect(links[0]).toHaveAttribute('href', '#/mistakes/filtering/filter-3')
    expect(links[0]).toHaveAccessibleDescription(/错题巩固.*中等/)
    expect(links[1]).toHaveAccessibleName('复习 找出高薪员工')
    expect(screen.getByRole('link', { name: '挑选三件平价商品' })).toBeInTheDocument()
    expect(within(reviews).getByText('今天到期')).toBeInTheDocument()
  })

  it('recommends only five items and explains automatic replenishment', () => {
    let state = start()
    for (const chapter of course.chapters.slice(0, 2)) {
      for (const question of chapter.questions) state = correct(state, question.id)
      state = completeChallenge(state, chapter.id, '2026-10-01')
    }
    const saved = structuredClone(state)
    render(<ProgressProvider resources={resources(state)}><SmartReviewSchedule /></ProgressProvider>)
    const schedule = screen.getByRole('region', { name: '智能复习' })
    expect(within(schedule).getAllByRole('link')).toHaveLength(5)
    expect(schedule).toHaveTextContent('另有 1 道题到期')
    expect(schedule).toHaveTextContent('完成后自动补充')
    expect(state).toEqual(saved)
  })

  it('shows an upcoming date without claiming that any review was completed today', () => {
    const state = correct(start(), 'filter-1', '2026-10-08')
    render(<ProgressProvider resources={resources(state)}><SmartReviewSummary /><SmartReviewSchedule /></ProgressProvider>)
    const summary = screen.getByRole('region', { name: '今日复习' })
    expect(summary).toHaveTextContent('今天没有到期题目')
    expect(summary).toHaveTextContent('2026-10-09')
    const upcoming = screen.getByRole('region', { name: '接下来的复习' })
    expect(upcoming).toHaveTextContent('找出高薪员工')
    expect(upcoming).toHaveTextContent('2026-10-09')
    expect(screen.queryByText('今天的复习已完成')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^复习 / })).not.toBeInTheDocument()
  })

  it('guides a new account while retaining the old learning empty-state action', () => {
    render(<ProgressProvider resources={resources(createInitialProgress('2026-10-08'))}><MistakesPage /></ProgressProvider>)
    expect(screen.getByRole('region', { name: '智能复习' })).toHaveTextContent('先完成一道题')
    expect(screen.getByText('还没有待复习的错题')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '去学习路径' })).toHaveAttribute('href', '#/learn')
  })

  it('uses the current Beijing date even when the cached progress is older and read-only', () => {
    const state = correct(start(), 'filter-1')
    render(<ProgressProvider resources={resources(state)}><SmartReviewSchedule /></ProgressProvider>)
    expect(screen.getByRole('link', { name: '复习 找出高薪员工' })).toBeInTheDocument()
    expect(screen.getByText('离线可浏览复习安排，恢复连接后才能提交。')).toBeInTheDocument()
    expect(state.lastObservedDate).toBe('2026-10-01')
  })

  it('allows manual retry of a locked chapter mistake while keeping it out of recommendations', () => {
    const state = wrong(start(), 'group-1')
    render(<ProgressProvider resources={resources(state)}><MistakesPage /></ProgressProvider>)
    expect(screen.queryByRole('link', { name: '复习 统计各部门人数' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: '待复习' })).getByRole('link', { name: '统计各部门人数' })).toHaveAttribute('href', '#/mistakes/grouping/group-1')
  })

  it('reflects newly submitted progress without changing rewards itself', () => {
    const before = correct(start(), 'filter-1')
    const after = correct(before, 'filter-1', '2026-10-08')
    const { rerender } = render(<ProgressProvider key="before" resources={resources(before)}><SmartReviewSchedule /></ProgressProvider>)
    expect(screen.getByRole('link', { name: '复习 找出高薪员工' })).toBeInTheDocument()
    act(() => { rerender(<ProgressProvider key="after" resources={resources(after)}><SmartReviewSchedule /></ProgressProvider>) })
    expect(screen.queryByRole('link', { name: '复习 找出高薪员工' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: '接下来的复习' })).toHaveTextContent('2026-10-11')
    expect(after.xp - before.xp).toBe(5)
  })
})
