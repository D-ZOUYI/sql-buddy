import { render, screen, waitFor } from '@testing-library/react'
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

  it('uses the first Unicode code point and hides the admin link from learners', async () => {
    render(<AuthProvider client={clientFor(learner)}><AccountMenu variant="mobile" /></AuthProvider>)

    expect(await screen.findByRole('img', { name: '😀' })).toBeInTheDocument()
    expect(screen.getByText('😀学习员')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '审核后台' })).not.toBeInTheDocument()
    expect(screen.getByTestId('account-menu')).toHaveAttribute('data-variant', 'mobile')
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
    render(<AuthProvider client={clientFor(admin)}><AccountMenu variant="mobile" /></AuthProvider>)
    const button = await screen.findByRole('button', { name: '退出登录' })
    expect(button).toHaveTextContent(/^退出$/)
  })
})
