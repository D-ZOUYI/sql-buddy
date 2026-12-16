import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import userEvent from '@testing-library/user-event'
import { ProgressProvider } from '../progress/ProgressProvider'
import { AppShell } from './AppShell'
import { AuthProvider } from '../auth/AuthProvider'
const expiry = '2099-01-01T00:00:00.000Z'
const adminAuthClient = {
  session: async () => ({ user: { id: 'admin-1', username: '审核员', role: 'admin' as const, status: 'approved' as const, applicationReason: '管理', rejectionReason: null }, expiresAt: expiry }),
  register: async () => ({ user: { id: 'admin-1', username: '审核员', role: 'admin' as const, status: 'approved' as const, applicationReason: '管理', rejectionReason: null }, expiresAt: expiry }),
  login: async () => ({ user: { id: 'admin-1', username: '审核员', role: 'admin' as const, status: 'approved' as const, applicationReason: '管理', rejectionReason: null }, expiresAt: expiry }),
  logout: async () => undefined,
  resubmit: async () => ({ id: 'admin-1', username: '审核员', role: 'admin' as const, status: 'approved' as const, applicationReason: '管理', rejectionReason: null }),
}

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

  it.each(['exercise', 'challenge'] as const)('uses a compact growth header for %s routes', (routeKind) => {
    render(<ProgressProvider><AppShell routeKind={routeKind} ><p>内容</p></AppShell></ProgressProvider>)
    const header = screen.getByRole('banner')
    expect(within(header).getByText('SQL搭子')).toBeInTheDocument()
    expect(within(header).getByRole('region', { name: '成长状态' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: '移动主导航' })).not.toBeInTheDocument()
  })

  it('shows the session-only warning when persistence is unavailable', () => {
    render(<ProgressProvider storage={unavailableStorage}><AppShell routeKind="learn"><p>内容</p></AppShell></ProgressProvider>)
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('仅本页有效，尚未保存')
  })

  it('keeps one compact account entry alongside growth status in the focus header', async () => {
    const user = userEvent.setup()
    render(<AuthProvider client={adminAuthClient}><ProgressProvider><AppShell routeKind="exercise"><p>内容</p></AppShell></ProgressProvider></AuthProvider>)

    const shell = document.querySelector('.app-shell[data-focus-mode]')
    expect(shell).toBeInTheDocument()
    expect(await screen.findByTestId('account-menu')).toHaveAttribute('data-variant', 'mobile')
    expect(shell?.querySelectorAll('[data-testid="account-menu"]')).toHaveLength(1)
    expect(shell?.querySelector('.growth-status--compact')).toBeInTheDocument()
    const accountToggle = await screen.findByRole('button', { name: '打开账号菜单' })
    expect(screen.getByRole('banner')).toContainElement(accountToggle)
    await user.click(accountToggle)
    expect(screen.getByRole('button', { name: '退出登录' })).toHaveTextContent('退出')
  })
})
