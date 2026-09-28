import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { ProgressProvider } from '../progress/ProgressProvider'
import { createInitialProgress, recordSubmission } from '../progress/rules'
import { PROGRESS_STORAGE_KEY } from '../progress/storage'
import type { ProgressState } from '../progress/types'
import { StatsPage } from './StatsPage'

const clock = () => new Date('2026-09-05T04:00:00.000Z')

const renderStats = (state: ProgressState) => {
  window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state))
  return render(<ProgressProvider storage={window.localStorage} clock={clock}><StatsPage /></ProgressProvider>)
}

const fiveDayState = () => {
  let state = createInitialProgress('2026-09-01')
  for (const [index, date] of ['2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04', '2026-09-05'].entries()) {
    state = recordSubmission(state, { questionId: `filter-${(index % 3) + 1}`, correct: true, localDate: date })
  }
  return state
}

describe('growth statistics page', () => {
  it('shows all six growth metrics and a six-week learning calendar', () => {
    renderStats(createInitialProgress('2026-09-05'))

    expect(screen.getByTestId('stats-xp')).toHaveTextContent('0')
    expect(screen.getByTestId('stats-gems')).toHaveTextContent('0')
    expect(screen.getByTestId('stats-streak')).toHaveTextContent('0')
    expect(screen.getByTestId('stats-freezes')).toHaveTextContent('1')
    expect(screen.getByTestId('stats-completed')).toHaveTextContent('0')
    expect(screen.getByTestId('stats-first-try')).toHaveTextContent('0')

    const metrics = document.querySelector('.stats-grid')
    expect(metrics?.querySelector('[data-metric="xp"] [data-growth-kind="xp"]')).toBeInTheDocument()
    expect(metrics?.querySelector('[data-metric="gems"] [data-growth-kind="gems"]')).toBeInTheDocument()
    expect(metrics?.querySelector('[data-metric="streak"] [data-growth-kind="streak"]')).toBeInTheDocument()
    expect(metrics?.querySelector('[data-metric="freezes"] [data-growth-kind="freeze"]')).toBeInTheDocument()
    expect(metrics?.querySelector('[data-metric="completed"] [data-icon="complete"]')).toBeInTheDocument()
    expect(metrics?.querySelector('[data-metric="first-try"] [data-icon="challenge"]')).toBeInTheDocument()

    const calendar = screen.getByRole('region', { name: '本月学习记录' })
    expect(within(calendar).getAllByTestId('calendar-cell')).toHaveLength(42)
    expect(within(calendar).getByText('今天待学习')).toBeInTheDocument()
    expect(within(calendar).getByText('连续保护')).toBeInTheDocument()
  })

  it('navigates only within the trustworthy calendar range', async () => {
    const user = userEvent.setup()
    const base = createInitialProgress('2026-09-05')
    renderStats({
      ...base,
      activatedOn: '2026-07-28',
      activity: { '2026-07-28': { kind: 'learned', source: 'legacy' } },
    })

    expect(screen.getByRole('heading', { name: '2026年9月' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '下个月' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: '上个月' }))
    expect(screen.getByRole('heading', { name: '2026年8月' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '上个月' }))
    expect(screen.getByRole('heading', { name: '2026年7月' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '上个月' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '下个月' })).toBeEnabled()
  })

  it('exchanges 50 gems for one freeze and immediately shows the full inventory', async () => {
    const user = userEvent.setup()
    renderStats(fiveDayState())

    const shop = screen.getByRole('region', { name: '连续保护' })
    expect(screen.getByRole('img', { name: '连续保护搭子' })).toBeInTheDocument()
    expect(shop.querySelector('.freeze-shop__icon')).not.toHaveAttribute('aria-hidden', 'true')
    expect(shop.querySelector('[data-growth-kind="freeze"]')).toHaveAttribute('data-growth-motion', 'idle')

    expect(screen.getByTestId('stats-gems')).toHaveTextContent('50')
    expect(screen.getByTestId('stats-freezes')).toHaveTextContent('1')
    await user.click(screen.getByRole('button', { name: '兑换 1 个连续保护' }))

    expect(await screen.findByText('兑换成功，关键时刻会自动保护连续记录。')).toBeInTheDocument()
    expect(screen.getByTestId('stats-gems')).toHaveTextContent('0')
    expect(screen.getByTestId('stats-freezes')).toHaveTextContent('2')
    expect(screen.getByRole('button', { name: '连续保护库存已满' })).toBeDisabled()
    expect(shop.querySelector('[data-growth-kind="freeze"]')).toHaveAttribute('data-growth-motion', 'shield')
  })

  it('explains why a freeze cannot yet be purchased without advancing the celebration', async () => {
    const user = userEvent.setup()
    renderStats(createInitialProgress('2026-09-05'))

    const shop = screen.getByRole('region', { name: '连续保护' })
    const initialBuddy = shop.querySelector('[data-growth-kind="freeze"]')
    expect(screen.getByText('还差 50 宝石')).toBeInTheDocument()
    const button = screen.getByRole('button', { name: '宝石不足，无法兑换' })
    expect(button).toBeDisabled()
    await user.click(button)
    expect(shop.querySelector('[data-growth-kind="freeze"]')).toBe(initialBuddy)
    expect(initialBuddy).toHaveAttribute('data-growth-motion', 'idle')
  })

  it('states every local reward that reset will clear', async () => {
    const user = userEvent.setup()
    renderStats(fiveDayState())

    await user.click(screen.getByRole('button', { name: '重置本地进度' }))
    const dialog = screen.getByRole('dialog', { name: '确认重置本地进度' })
    expect(dialog).toHaveTextContent('题目进度、XP、宝石、连续天数、连续保护和学习日历')
    await user.click(within(dialog).getByRole('button', { name: '确认重置' }))

    expect(await screen.findByTestId('stats-gems')).toHaveTextContent('0')
    expect(screen.getByTestId('stats-freezes')).toHaveTextContent('1')
  })
})
