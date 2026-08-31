import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from './App'

describe('App', () => {
  it('renders the SQL learning product identity', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'SQL搭子' })).toBeInTheDocument()
    expect(screen.getByText('把查询一块块搭起来')).toBeInTheDocument()
  })
})
