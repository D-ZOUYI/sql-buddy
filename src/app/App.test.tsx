import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from './App'
import { PROGRESS_STORAGE_KEY } from '../progress/storage'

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
})
