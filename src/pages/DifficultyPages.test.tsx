import { act, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { ProgressProvider } from '../progress/ProgressProvider'
import { createInitialProgress } from '../progress/rules'
import { PROGRESS_STORAGE_KEY } from '../progress/storage'
import type { ProgressState } from '../progress/types'
import { LearnPage } from './LearnPage'
import { MistakesPage } from './MistakesPage'
import { PracticePage } from './PracticePage'

const initial = createInitialProgress('2026-10-08')
const clock = () => new Date('2026-10-08T04:00:00Z')
const renderPage = async (page: ReactNode, state: ProgressState = initial) => {
  window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state))
  await act(async () => { render(<ProgressProvider clock={clock}>{page}</ProgressProvider>) })
}

const titles = ['找出高薪员工', '按最新顺序查看已付款订单', '挑选三件平价商品']
const descriptions = ['难度：入门', '难度：简单', '难度：中等']

describe('difficulty across lesson navigation', () => {
  it('shows increasing ratings without changing link names or chapter locks', async () => {
    await renderPage(<LearnPage />)
    const levels = screen.getByLabelText('筛选与排序关卡')
    const links = within(levels).getAllByRole('link')
    expect(links).toHaveLength(3)
    links.forEach((link, index) => {
      expect(link).toHaveAccessibleName(titles[index])
      expect(link).toHaveAccessibleDescription(descriptions[index])
    })
    expect(screen.queryByLabelText('分组与聚合关卡')).not.toBeInTheDocument()
  })

  it('shows the same ordered ratings in free practice', async () => {
    await renderPage(<PracticePage />)
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(3)
    links.forEach((link, index) => {
      expect(link).toHaveAccessibleName(titles[index])
      expect(link).toHaveAccessibleDescription(descriptions[index])
    })
  })

  it('labels pending, mastered and locked review entries without unlocking them', async () => {
    await renderPage(<MistakesPage />, { ...initial, mistakes: {
      'filter-3': { status: 'pending', firstErrorOn: '2026-10-08', lastErrorOn: '2026-10-08', masteredOn: null },
      'filter-2': { status: 'mastered', firstErrorOn: '2026-10-06', lastErrorOn: '2026-10-06', masteredOn: '2026-10-07' },
      'group-2': { status: 'pending', firstErrorOn: '2026-10-08', lastErrorOn: '2026-10-08', masteredOn: null },
    } })
    expect(screen.getByRole('link', { name: titles[2] })).toHaveAccessibleDescription('难度：中等')
    expect(screen.getByRole('link', { name: titles[1] })).toHaveAccessibleDescription('难度：简单')
    const locked = within(screen.getByRole('region', { name: '待复习' })).getByText(/章节尚未解锁/)
    expect(locked.parentElement).toHaveTextContent('难度：中等')
    expect(locked.closest('a')).toBeNull()
  })
})
