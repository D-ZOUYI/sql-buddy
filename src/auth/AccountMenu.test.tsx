import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from './AuthProvider'
import { AccountMenu } from './AccountMenu'
import type { AccountUser } from './types'

const expiry = '2099-01-01T00:00:00.000Z'
const learner: AccountUser = {
  id: 'learner-1',
  username: '😀学习员',
  role: 'learner',
  status: 'approved',
  applicationReason: '学习 SQL',
  rejectionReason: null,
}
const admin: AccountUser = { ...learner, id: 'admin-1', username: '审核员', role: 'admin' }

const clientFor = (user: AccountUser, logout: () => Promise<void> = async () => undefined) => ({
  session: vi.fn().mockResolvedValue({ user, expiresAt: expiry }),
  register: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(logout),
  resubmit: vi.fn(),
})

describe('AccountMenu', () => {
  it('shows the Unicode-safe avatar, username, admin link and logout for an administrator', async () => {
    render(<AuthProvider client={clientFor(admin)}><AccountMenu variant="desktop" /></AuthProvider>)

    expect(await screen.findByText('审核员')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '审' })).toBeInTheDocument()
    expect(screen.getByText('账号状态：已通过')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '审核后台' })).toHaveAttribute('href', '#/admin')
    expect(screen.getByRole('button', { name: '退出登录' })).toBeInTheDocument()
  })

  it('uses a compact avatar button that expands learner account details without an admin link', async () => {
    const user = userEvent.setup()
    render(<AuthProvider client={clientFor(learner)}><AccountMenu variant="mobile" /></AuthProvider>)

    const toggle = await screen.findByRole('button', { name: '打开账号菜单' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(toggle).getByRole('img', { name: '😀' })).toBeInTheDocument()
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('😀学习员')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '审核后台' })).not.toBeInTheDocument()
    expect(screen.getByTestId('account-menu')).toHaveAttribute('data-variant', 'mobile')
  })

  it('closes the mobile panel with Escape or outside interaction and returns focus to its avatar button', async () => {
    const user = userEvent.setup()
    render(<AuthProvider client={clientFor(admin)}><AccountMenu variant="mobile" /></AuthProvider>)

    const toggle = await screen.findByRole('button', { name: '打开账号菜单' })
    await user.click(toggle)
    expect(screen.getByRole('button', { name: '关闭账号菜单' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(toggle).toHaveFocus()
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await user.click(toggle)
    fireEvent.pointerDown(document.body)
    expect(toggle).toHaveFocus()
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('closes the mobile panel when keyboard focus tabs beyond its last action', async () => {
    const user = userEvent.setup()
    render(<AuthProvider client={clientFor(admin)}><AccountMenu variant="mobile" /></AuthProvider>)

    const toggle = await screen.findByRole('button', { name: '打开账号菜单' })
    await user.click(toggle)
    await user.tab()
    expect(screen.getByRole('button', { name: '退出登录' })).toHaveFocus()
    await user.tab()
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('prevents duplicate logout requests and exposes the pending state accessibly', async () => {
    let resolveLogout!: () => void
    const logout = vi.fn(() => new Promise<void>((resolve) => { resolveLogout = resolve }))
    const client = clientFor(admin, logout)
    const user = userEvent.setup()
    render(<AuthProvider client={client}><AccountMenu variant="desktop" /></AuthProvider>)

    const button = await screen.findByRole('button', { name: '退出登录' })
    await user.click(button)
    await user.click(button)
    expect(logout).toHaveBeenCalledTimes(1)
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    resolveLogout()
    await waitFor(() => expect(screen.queryByRole('button', { name: '退出登录' })).not.toBeInTheDocument())
  })

  it('keeps the signed-in account visible and exposes a logout failure for retry', async () => {
    const client = clientFor(admin)
    client.logout.mockRejectedValueOnce(new Error('logout offline')).mockResolvedValueOnce(undefined)
    const user = userEvent.setup()
    render(<AuthProvider client={client}><AccountMenu variant="desktop" /></AuthProvider>)

    const button = await screen.findByRole('button', { name: '退出登录' })
    await user.click(button)
    expect(await screen.findByText('账号状态暂时无法确认，请检查网络后重试')).toBeInTheDocument()
    expect(screen.getByText('审核员')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '退出登录' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: '退出登录' }))
    await waitFor(() => expect(screen.queryByText('审核员')).not.toBeInTheDocument())
  })

  it('uses a visible compact logout label on the mobile account entry', async () => {
    const user = userEvent.setup()
    render(<AuthProvider client={clientFor(admin)}><AccountMenu variant="mobile" /></AuthProvider>)
    await user.click(await screen.findByRole('button', { name: '打开账号菜单' }))
    const button = screen.getByRole('button', { name: '退出登录' })
    expect(button).toHaveTextContent(/^退出$/)
  })

  it('keeps a mobile popup logout action clickable inside the account boundary', async () => {
    const logout = vi.fn().mockResolvedValue(undefined)
    const user = userEvent.setup()
    render(<AuthProvider client={clientFor(admin, logout)}><AccountMenu variant="mobile" /></AuthProvider>)

    await user.click(await screen.findByRole('button', { name: '打开账号菜单' }))
    await user.click(screen.getByRole('button', { name: '退出登录' }))
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('keeps a mobile popup admin link clickable inside the account boundary', async () => {
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/#/learn')
    try {
      render(<AuthProvider client={clientFor(admin)}><AccountMenu variant="mobile" /></AuthProvider>)
      await user.click(await screen.findByRole('button', { name: '打开账号菜单' }))
      await user.click(screen.getByRole('link', { name: '审核后台' }))
      expect(window.location.hash).toBe('#/admin')
    } finally {
      window.history.replaceState(null, '', '/#/learn')
    }
  })
})
