import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ProgressProvider } from '../progress/ProgressProvider'
import { createInitialProgress, submitProgress } from '../progress/rules'
import { PROGRESS_STORAGE_KEY } from '../progress/storage'
import type { ProgressState, StorageLike } from '../progress/types'
import { GrowthStatus } from './GrowthStatus'
import { TodayLearningCard } from './TodayLearningCard'

class SeedStorage implements StorageLike {
  constructor(private raw: string | null) {}
  getItem(key: string) { return key === PROGRESS_STORAGE_KEY ? this.raw : null }
  setItem(key: string, value: string) { if (key === PROGRESS_STORAGE_KEY) this.raw = value }
  removeItem(key: string) { if (key === PROGRESS_STORAGE_KEY) this.raw = null }
}

const learnedState = (): ProgressState => submitProgress(createInitialProgress('2026-09-01'), {
  questionId: 'filter-1', correct: true, localDate: '2026-09-01',
}).state

describe('growth UI', () => {
  it('shows XP, gems, streak and freeze inventory in the desktop status panel', () => {
    const state = learnedState()
    const { container } = render(<ProgressProvider storage={new SeedStorage(JSON.stringify(state))} clock={() => new Date('2026-09-01T04:00:00Z')}><GrowthStatus variant="desktop" /></ProgressProvider>)

    expect(screen.getByRole('heading', { name: '成长状态' })).toBeVisible()
    expect(screen.getByLabelText('累计 15 XP')).toBeInTheDocument()
    expect(screen.getByText('15 XP')).toBeVisible()
    expect(screen.getByText('经验')).toBeVisible()
    expect(screen.getByRole('link', { name: '10 宝石，前往学习统计' })).toHaveAttribute('href', '#/stats')
    expect(screen.getByText('宝石')).toBeVisible()
    expect(screen.getByLabelText('连续学习 1 天')).toBeInTheDocument()
    expect(screen.getByText('连续')).toBeVisible()
    expect(screen.getByText('1 天')).toBeVisible()
    expect(screen.getByRole('link', { name: '1 个连续保护，前往冻结兑换' })).toHaveAttribute('href', '#/stats')
    expect(screen.getByText('保护')).toBeVisible()
    expect(screen.getByText('1/2')).toBeVisible()
    expect(container.querySelectorAll('[data-growth-kind]')).toHaveLength(4)
    expect(container.querySelector('[data-growth-kind="xp"] img')).toHaveAttribute('src', '/images/growth/xp-buddy.png')
    expect(container.querySelector('[data-growth-kind="gems"] img')).toHaveAttribute('src', '/images/growth/gem-buddy.png')
    expect(container.querySelector('[data-growth-kind="streak"]')).toBeInTheDocument()
    expect(container.querySelector('[data-growth-kind="freeze"]')).toBeInTheDocument()
    const metrics = Array.from(container.querySelectorAll('.growth-metric'))
    expect(metrics).toHaveLength(4)
    expect(metrics.every((metric) => metric.querySelector('.growth-metric__buddy') !== null)).toBe(true)
    expect(metrics.every((metric) => metric.querySelector('.growth-metric__value') !== null)).toBe(true)
  })

  it('describes an unfinished day and progress toward the next seven-day milestone', () => {
    const state = { ...createInitialProgress('2026-09-06'), streak: 6, cycleId: 'cycle:2026-09-01', lastLearningDate: '2026-09-05' }
    render(<TodayLearningCard state={state} practiceHref="#/exercise/filtering/filter-1" />)

    expect(screen.getByRole('heading', { name: '今天还差一次正确完成' })).toBeInTheDocument()
    expect(screen.getByText('再坚持 1 天，到达 7 天里程碑')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: '连续里程碑进度' })).toHaveAttribute('aria-valuenow', '6')
    expect(screen.getByRole('link', { name: '开始今日练习' })).toHaveAttribute('href', '#/exercise/filtering/filter-1')
  })

  it('marks today complete and keeps a review action after the milestone is reached', () => {
    const state = {
      ...learnedState(), streak: 7, activity: { '2026-09-01': { kind: 'learned' as const, source: 'v2' as const } },
    }
    render(<TodayLearningCard state={state} practiceHref="#/exercise/filtering/filter-1" />)

    expect(screen.getByRole('heading', { name: '今天已打卡' })).toBeInTheDocument()
    expect(screen.getByText('7 天里程碑已达成 · 下一个是 14 天')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: '连续里程碑进度' })).toHaveAttribute('aria-valuenow', '7')
    expect(screen.getByRole('link', { name: '再练一道' })).toBeInTheDocument()
  })
})
