import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { PROGRESS_STORAGE_KEY } from '../progress/storage'
import { createInitialProgress, recordSubmission } from '../progress/rules'

describe('App', () => {
  it('renders the SQL learning product identity', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'SQL搭子' })).toBeInTheDocument()
    expect(screen.getByText('把查询一块块搭起来')).toBeInTheDocument()
  })

  it('replaces a syntactically valid route with an unknown course item', async () => {
    window.history.replaceState(null, '', '/#/exercise/filtering/not-real')
    render(<App />)
    await waitFor(() => expect(window.location.hash).toBe('#/learn'))
    expect(screen.getByRole('heading', { name: '学习路径' })).toBeInTheDocument()
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY) ?? '{}').lastRoute).toBe('#/learn'))
  })

  it.each(['#/exercise/%E0%A4%A/filter-1', '#/practice/extra', '#/not-a-route'])('replaces malformed or extra-segment hash %s', async (hash) => {
    window.history.replaceState(null, '', `/${hash}`)
    const { unmount } = render(<App />)
    await waitFor(() => expect(window.location.hash).toBe('#/learn'))
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY) ?? '{}').lastRoute).toBe('#/learn'))
    unmount()
  })

  it('rejects an encoded route delimiter and returns to the learning path', async () => {
    window.history.replaceState(null, '', '/#/exercise/filtering%2Fbad/filter-1')
    render(<App />)
    await waitFor(() => expect(window.location.hash).toBe('#/learn'))
    expect(screen.getByRole('heading', { name: '学习路径' })).toBeInTheDocument()
  })

  it('renders the exercise composer for an unlocked exercise route while locked routes remain gated', async () => {
    window.history.replaceState(null, '', '/#/exercise/filtering/filter-1')
    const { unmount } = render(<App />)
    expect(screen.getByRole('heading', { name: '找出高薪员工' })).toBeInTheDocument()
    expect(screen.getByLabelText('答案编辑区')).toBeInTheDocument()
    unmount()

    window.history.replaceState(null, '', '/#/exercise/grouping/group-1')
    render(<App />)
    expect(screen.getByRole('heading', { name: '这一关还未解锁' })).toBeInTheDocument()
  })

  it('resets an exercise editor when the route changes to another unlocked question', async () => {
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/#/exercise/filtering/filter-1')
    render(<App />)
    for (const label of ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000']) {
      await user.click(screen.getByRole('button', { name: `添加 ${label}` }))
    }
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    expect(await screen.findByText(/完成！本次获得 15 XP/)).toBeInTheDocument()

    window.location.hash = '#/exercise/filtering/filter-2'
    await waitFor(() => expect(screen.getByRole('heading', { name: '按最新顺序查看已付款订单' })).toBeInTheDocument())

    const exercise = document.querySelector('[data-page="exercise"]')!
    expect(exercise).toHaveAttribute('data-phase', 'building')
    expect(screen.queryAllByTestId('placed-token')).toHaveLength(0)
    expect(screen.queryByText(/完成！本次获得/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '添加 SELECT' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '检查答案' })).toBeEnabled()
  })

  it('keeps a direct challenge URL locked until all base questions are complete, then opens the challenge editor', async () => {
    window.history.replaceState(null, '', '/#/challenge/filtering')
    const first = render(<App />)
    expect(screen.getByRole('heading', { name: '挑战尚未解锁' })).toBeInTheDocument()
    first.unmount()

    let state = createInitialProgress()
    for (const questionId of ['filter-1', 'filter-2', 'filter-3']) state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-01' })
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state))
    render(<App />)

    expect(screen.getByRole('heading', { name: /章节挑战：挑选三件平价商品/ })).toBeInTheDocument()
    expect(document.querySelector('[data-page="exercise"]')).toHaveAttribute('data-mode', 'challenge')
  })

  it('reuses the chapter challenge seed across remounts in the same browser session', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(42)
    let state = createInitialProgress()
    for (const questionId of ['filter-1', 'filter-2', 'filter-3']) state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-01' })
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state))
    window.history.replaceState(null, '', '/#/challenge/filtering')

    const first = render(<App />)
    const firstOrder = [...document.querySelectorAll('[data-token-id]')].map((element) => element.getAttribute('data-token-id'))
    const storedSeed = window.sessionStorage.getItem('sql-buddy-challenge-seed-filtering')
    first.unmount()
    render(<App />)
    const secondOrder = [...document.querySelectorAll('[data-token-id]')].map((element) => element.getAttribute('data-token-id'))

    expect(storedSeed).not.toBeNull()
    expect(window.sessionStorage.getItem('sql-buddy-challenge-seed-filtering')).toBe(storedSeed)
    expect(secondOrder).toEqual(firstOrder)
    now.mockRestore()
  })
})
