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
    expect(screen.getAllByRole('link', { name: '学习路径' }).every((link) => link.getAttribute('aria-current') === 'page')).toBe(true)
    expect(screen.getByText('SQL搭子')).toBeInTheDocument()
    expect(screen.getByText('0 XP')).toBeInTheDocument()
  })

  it.each(['exercise', 'challenge'] as const)('keeps learning path current for %s routes', (routeKind) => {
    render(<ProgressProvider><AppShell routeKind={routeKind} ><p>内容</p></AppShell></ProgressProvider>)
    expect(screen.getAllByRole('link', { name: '学习路径' }).every((link) => link.getAttribute('aria-current') === 'page')).toBe(true)
  })

  it('shows the session-only warning when persistence is unavailable', () => {
    render(<ProgressProvider storage={unavailableStorage}><AppShell routeKind="learn"><p>内容</p></AppShell></ProgressProvider>)
    expect(screen.getByRole('status')).toHaveTextContent('进度仅保存在当前会话')
  })
})
