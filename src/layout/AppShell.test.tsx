import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ProgressProvider } from '../progress/ProgressProvider'
import { AppShell } from './AppShell'

const unavailableStorage = {
  getItem: () => { throw new Error('unavailable') },
  setItem: () => { throw new Error('unavailable') },
  removeItem: () => { throw new Error('unavailable') },
}

describe('AppShell', () => {
  it('exposes the same four destinations in named desktop and mobile navigation landmarks', () => {
    render(<ProgressProvider><AppShell routeKind="learn"><p>内容</p></AppShell></ProgressProvider>)

    const desktop = screen.getByRole('navigation', { name: '桌面主导航' })
    const mobile = screen.getByRole('navigation', { name: '移动主导航' })
    const expected = ['学习路径', '自由练习', '错题本', '学习统计']
    expect(Array.from(desktop.querySelectorAll('a')).map((link) => link.textContent)).toEqual(expected)
    expect(Array.from(mobile.querySelectorAll('a')).map((link) => link.textContent)).toEqual(expected)
    expect(desktop.querySelectorAll('[data-icon]')).toHaveLength(4)
    expect(mobile.querySelectorAll('[data-icon]')).toHaveLength(4)
    expect(desktop.querySelector('a[href="#/stats"] [data-icon="stats"]')).toBeInTheDocument()
    expect(mobile.querySelector('a[href="#/stats"] [data-icon="stats"]')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: '学习路径' }).every((link) => link.getAttribute('aria-current') === 'page')).toBe(true)
    expect(screen.getByText('SQL搭子')).toBeInTheDocument()
    expect(screen.getAllByLabelText('累计 0 XP')).toHaveLength(2)
    expect(screen.getAllByRole('link', { name: '0 宝石，前往学习统计' })).toHaveLength(2)
    expect(document.querySelector('.growth-status--compact')).toBeInTheDocument()
  })

  it.each(['exercise', 'challenge'] as const)('keeps learning path current for %s routes', (routeKind) => {
    render(<ProgressProvider><AppShell routeKind={routeKind} ><p>内容</p></AppShell></ProgressProvider>)
    expect(screen.getAllByRole('link', { name: '学习路径' }).every((link) => link.getAttribute('aria-current') === 'page')).toBe(true)
    expect(document.querySelector('.growth-status--compact')).toBeInTheDocument()
  })

  it('shows the session-only warning when persistence is unavailable', () => {
    render(<ProgressProvider storage={unavailableStorage}><AppShell routeKind="learn"><p>内容</p></AppShell></ProgressProvider>)
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('仅本页有效，尚未保存')
  })
})
