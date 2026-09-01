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
})
