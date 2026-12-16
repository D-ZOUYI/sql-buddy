import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { App } from '../app/App'
import { createApprovedAuthClient } from '../app/test-auth'
import { createTestProgressApi, readTestProgressSeed } from '../app/test-progress'
import { recordSubmission, createInitialProgress, completeChallenge } from '../progress/rules'
import { PROGRESS_STORAGE_KEY } from '../progress/storage'
import type { ProgressState } from '../progress/types'
import { ActivityCalendar } from '../ui/ActivityCalendar'

const seed = (state = createInitialProgress()) => window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state))
const at = (hash: string) => { window.history.replaceState(null, '', `/${hash}`) }
const renderApp = async (focusMode = false) => {
  const result = render(<App authClient={createApprovedAuthClient()} progressApi={createTestProgressApi(readTestProgressSeed())} />)
  if (focusMode) await screen.findByRole('region', { name: '答案编辑区' })
  else await screen.findByRole('navigation', { name: '桌面主导航' })
  return result
}

describe('application pages', () => {
  it('shows exactly one primary daily action on the learning path', async () => {
    at('#/learn')
    await renderApp()
    expect(screen.getAllByRole('link', { name: '开始今日练习' })).toHaveLength(1)
    const dailyAction = document.querySelector('[data-tone="primary"][data-action="daily-practice"]')
    expect(document.querySelectorAll('[data-tone="primary"][data-action="daily-practice"]')).toHaveLength(1)
    expect(dailyAction?.querySelector('[data-icon="practice"]')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '今天还差一次正确完成' }).querySelector('[data-icon="calendar"]')).toBeInTheDocument()
  })

  it('moves the sole continue action to the next incomplete unlocked question', async () => {
    const state = recordSubmission(createInitialProgress(), { questionId: 'filter-1', correct: true, localDate: '2026-09-01' })
    seed(state)
    at('#/learn')
    await renderApp()
    expect(await screen.findByRole('link', { name: '开始今日练习' })).toHaveAttribute('href', '#/exercise/filtering/filter-2')
  })

  it('does not open locked chapters and explains locked exercise and challenge routes', async () => {
    at('#/learn')
    await renderApp()
    expect(screen.queryByRole('link', { name: /聚合/ })).not.toBeInTheDocument()
    expect(screen.getAllByText(/尚未解锁/)).not.toHaveLength(0)
    const lockedHeading = screen.getByRole('heading', { name: '聚合与分组' })
    expect(lockedHeading).toHaveClass('heading-with-icon')
    expect(lockedHeading.querySelector('[data-icon="lock"]')).toBeInTheDocument()

    await act(async () => {
      at('#/exercise/grouping/group-1')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(await screen.findByRole('heading', { name: '这一关还未解锁' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '返回学习路径' })).toHaveAttribute('href', '#/learn')

    await act(async () => {
      at('#/challenge/filtering')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(await screen.findByRole('heading', { name: '挑战尚未解锁' })).toBeInTheDocument()
  })

  it('lists only unlocked skills in free practice', async () => {
    at('#/practice')
    await renderApp()
    expect(screen.getByText('筛选与排序')).toBeInTheDocument()
    expect(screen.queryByText('聚合与分组')).not.toBeInTheDocument()
    expect(screen.queryByText('多表关联')).not.toBeInTheDocument()
  })

  it('separates pending and mastered mistakes and directs an empty state to learning', async () => {
    at('#/mistakes')
    await renderApp()
    expect(screen.getByText('还没有待复习的错题')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '待复习' }).querySelector('[data-icon="mistakes"]')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '已掌握' }).querySelector('[data-icon="complete"]')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '去学习路径' })).toHaveAttribute('href', '#/learn')
  })

  it('shows populated pending and mastered mistakes in separate sections', async () => {
    let state = recordSubmission(createInitialProgress(), { questionId: 'filter-1', correct: false, localDate: '2026-09-01' })
    state = recordSubmission(state, { questionId: 'filter-2', correct: false, localDate: '2026-09-01' })
    state = recordSubmission(state, { questionId: 'filter-2', correct: true, localDate: '2026-09-02' })
    seed(state)
    at('#/mistakes')
    await renderApp()
    const pending = screen.getByRole('region', { name: '待复习' })
    const mastered = screen.getByRole('region', { name: '已掌握' })
    expect(pending).toHaveTextContent('找出高薪员工')
    expect(mastered).toHaveTextContent('按最新顺序查看已付款订单')
    expect(screen.getByRole('link', { name: '找出高薪员工' }).querySelector('[data-icon="review"]')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '按最新顺序查看已付款订单' }).querySelector('[data-icon="review"]')).toBeInTheDocument()
  })

  it('explains a pending mistake in a locked chapter without exposing an exercise link', async () => {
    const state = { ...createInitialProgress(), mistakes: { 'group-1': { status: 'pending' as const, firstErrorOn: '2026-09-01', lastErrorOn: '2026-09-01', masteredOn: null } } }
    seed(state)
    at('#/mistakes')
    await renderApp()
    const pending = screen.getByRole('region', { name: '待复习' })
    expect(pending).toHaveTextContent('统计各部门人数（章节尚未解锁）')
    expect(screen.queryByRole('link', { name: '统计各部门人数' })).not.toBeInTheDocument()
  })

  it('shows stats and requires confirmation before resetting progress', async () => {
    const user = userEvent.setup()
    let state = recordSubmission(createInitialProgress(), { questionId: 'filter-1', correct: true, localDate: '2026-09-01' })
    state = recordSubmission(state, { questionId: 'filter-2', correct: false, localDate: '2026-09-01' })
    state = recordSubmission(state, { questionId: 'filter-2', correct: true, localDate: '2026-09-01' })
    seed(state)
    at('#/stats')
    await renderApp()
    expect(screen.getByTestId('stats-xp')).toHaveTextContent('25')
    expect(screen.getByTestId('stats-streak')).toHaveTextContent('1')
    expect(screen.getByTestId('stats-completed')).toHaveTextContent('2')
    expect(screen.getByTestId('stats-first-try')).toHaveTextContent('1')
    expect(screen.getByText('筛选与排序 · 2/3')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '重置学习进度' }))
    expect(screen.getByRole('dialog', { name: '确认重置学习进度' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByTestId('stats-xp')).toHaveTextContent('25')

    await user.click(screen.getByRole('button', { name: '重置学习进度' }))
    await user.click(screen.getByRole('button', { name: '确认重置' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByTestId('stats-xp')).toHaveTextContent('0')
    expect(screen.getByTestId('stats-streak')).toHaveTextContent('0')
    expect(screen.getByTestId('stats-completed')).toHaveTextContent('0')
    expect(screen.getByTestId('stats-first-try')).toHaveTextContent('0')
  })

  it('renders an unlocked exercise composer only for a valid available question', async () => {
    at('#/exercise/filtering/filter-1')
    await renderApp(true)
    expect(screen.getByRole('heading', { name: '找出高薪员工' })).toBeInTheDocument()
    expect(screen.getByLabelText('答案编辑区')).toBeInTheDocument()
  })

  it('renders the chapter challenge editor once every chapter question is complete', async () => {
    let state = createInitialProgress()
    for (const questionId of ['filter-1', 'filter-2', 'filter-3']) state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-01' })
    state = completeChallenge(state, 'filtering', '2026-09-02')
    for (const questionId of ['group-1', 'group-2', 'group-3']) state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-03' })
    seed(state)
    at('#/challenge/grouping')
    await renderApp(true)
    expect(screen.getByRole('heading', { name: /章节挑战：按月汇总销售额/ })).toBeInTheDocument()
    expect(document.querySelector('[data-page="exercise"]')).toHaveAttribute('data-mode', 'challenge')
  })

  it('shows a completed challenge as replayable and unlocks the next chapter', async () => {
    let state = createInitialProgress()
    for (const questionId of ['filter-1', 'filter-2', 'filter-3']) state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-01' })
    state = completeChallenge(state, 'filtering', '2026-09-02')
    seed(state)
    at('#/learn')
    await renderApp()

    expect(screen.getByRole('link', { name: '再次挑战' })).toHaveAttribute('href', '#/challenge/filtering')
    expect(screen.getByRole('link', { name: '再次挑战' }).querySelector('[data-icon="challenge"]')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: '开始今日练习' })).toHaveAttribute('href', '#/exercise/grouping/group-1')
    expect(screen.getByRole('link', { name: '聚合与分组' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '找出高薪员工' }).querySelector('[data-icon="complete"]')).toBeInTheDocument()
  })

  it('uses semantic icons for calendar status cells and month navigation', () => {
    const state: ProgressState = {
      ...createInitialProgress('2026-09-05'),
      activatedOn: '2026-09-01',
      settledThrough: '2026-09-04',
      activity: {
        '2026-09-01': { kind: 'learned', source: 'v2' },
        '2026-09-02': { kind: 'frozen', source: 'v2' },
      },
    }
    render(<ActivityCalendar state={state} />)

    const calendar = screen.getByRole('region', { name: '本月学习记录' })
    expect(screen.getByRole('button', { name: '上个月' }).querySelector('[data-icon="arrow-left"]')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '下个月' }).querySelector('[data-icon="arrow-right"]')).toBeInTheDocument()
    expect(within(calendar).getByRole('gridcell', { name: '2026-09-01，已学习' }).querySelector('[data-icon="complete"]')).toBeInTheDocument()
    expect(within(calendar).getByRole('gridcell', { name: '2026-09-02，连续保护' }).querySelector('[data-icon="shield"]')).toBeInTheDocument()
    const missed = within(calendar).getByRole('gridcell', { name: '2026-09-03，未学习' })
    expect(missed.querySelector('[data-icon]')).toBeInTheDocument()
    expect(missed.textContent).not.toContain('·')
    expect(within(calendar).getByRole('gridcell', { name: '2026-09-05，今天待学习' }).querySelector('[data-icon="calendar"]')).toBeInTheDocument()
  })
})
