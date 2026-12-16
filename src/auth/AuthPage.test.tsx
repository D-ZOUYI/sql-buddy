import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, NetworkError } from '../api/client'
import { AuthProvider } from './AuthProvider'
import type { AuthApi } from './api'
import { AccountStatusPanel } from './AccountStatusPanel'
import { AuthPage } from './AuthPage'
import type { AccountUser } from './types'

const future = '2099-01-01T00:00:00.000Z'
const learner: AccountUser = {
  id: 'learner-1',
  username: 'SQL学员',
  role: 'learner',
  status: 'approved',
  applicationReason: '系统学习 SQL',
  rejectionReason: null,
}

const clientFor = (session: unknown, overrides: Partial<AuthApi> = {}): AuthApi => ({
  session: vi.fn().mockResolvedValue(session),
  register: vi.fn().mockResolvedValue({ user: { ...learner, status: 'pending' }, expiresAt: future }),
  login: vi.fn().mockResolvedValue({ user: learner, expiresAt: future }),
  logout: vi.fn().mockResolvedValue(undefined),
  resubmit: vi.fn().mockResolvedValue({ ...learner, status: 'pending' }),
  ...overrides,
})

const renderAuthPage = (session: unknown, overrides: Partial<AuthApi> = {}) => {
  const client = clientFor(session, overrides)
  render(<AuthProvider client={client}><AuthPage /></AuthProvider>)
  return client
}

describe('AuthPage', () => {
  it('refreshes a pending application in place and reflects an approval', async () => {
    const pendingSession = { user: { ...learner, status: 'pending' }, expiresAt: future }
    const session = vi.fn().mockResolvedValue(pendingSession)
    renderAuthPage(pendingSession, { session })
    await screen.findByRole('heading', { name: '账号正在审核' })
    await userEvent.click(screen.getByRole('button', { name: '刷新审核状态' }))
    expect(await screen.findByText('申请仍在审核中。')).toBeInTheDocument()

    session.mockResolvedValue({ user: learner, expiresAt: future })
    await userEvent.click(screen.getByRole('button', { name: '刷新审核状态' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: '账号正在审核' })).not.toBeInTheDocument())
    expect(session).toHaveBeenCalledTimes(3)
  })

  it('keeps learning content unmounted while the initial account state is loading', () => {
    const session = new Promise<unknown>(() => undefined)
    renderAuthPage(undefined, { session: vi.fn().mockReturnValue(session) })
    expect(screen.getByRole('main')).toHaveTextContent('正在恢复账号')
    expect(document.querySelector('.auth-card')).not.toBeInTheDocument()
    expect(screen.queryByText('学习路径')).not.toBeInTheDocument()
  })

  it('shows one card with the primary login action and a bottom registration switch when signed out', async () => {
    renderAuthPage({ user: null, expiresAt: null })

    expect(await screen.findByRole('heading', { name: '登录 SQL 搭子' })).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(screen.getByText('没有账号？')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '注册账号' }))
    expect(screen.getByRole('heading', { name: '注册 SQL 搭子' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '返回登录' })).toBeInTheDocument()
    expect(screen.getByLabelText('用户名')).toBeInTheDocument()
    expect(screen.getByLabelText('密码')).toBeInTheDocument()
    expect(screen.getByLabelText('确认密码')).toBeInTheDocument()
    expect(screen.getByLabelText('申请理由')).toBeInTheDocument()
    expect(document.querySelectorAll('.auth-card')).toHaveLength(1)
  })

  it('validates confirmation before calling the register action', async () => {
    const client = renderAuthPage({ user: null, expiresAt: null })
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: '登录 SQL 搭子' })
    await user.click(screen.getByRole('button', { name: '注册账号' }))
    await user.type(screen.getByLabelText('用户名'), 'new-user')
    await user.type(screen.getByLabelText('密码'), 'secret')
    await user.type(screen.getByLabelText('确认密码'), 'different')
    await user.type(screen.getByLabelText('申请理由'), '希望学习 SQL')
    await user.click(screen.getByRole('button', { name: '提交注册申请' }))

    expect(client.register).not.toHaveBeenCalled()
    expect(screen.getByText('两次输入的密码不一致')).toBeInTheDocument()
    expect(screen.getByLabelText('确认密码')).toHaveAttribute('aria-describedby', expect.stringContaining('error'))
  })

  it('returns to login after signing out of a newly registered pending account', async () => {
    const client = renderAuthPage({ user: null, expiresAt: null })
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: '登录 SQL 搭子' })
    await user.click(screen.getByRole('button', { name: '注册账号' }))
    await user.type(screen.getByLabelText('用户名'), 'SQL学员')
    await user.type(screen.getByLabelText('密码', { exact: true }), '12345678')
    await user.type(screen.getByLabelText('确认密码'), '12345678')
    await user.type(screen.getByLabelText('申请理由'), '希望学习 SQL')
    await user.click(screen.getByRole('button', { name: '提交注册申请' }))
    expect(await screen.findByRole('heading', { name: '账号正在审核' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '退出登录' }))
    expect(await screen.findByRole('heading', { name: '登录 SQL 搭子' })).toBeInTheDocument()
    expect(screen.queryByLabelText('确认密码')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '注册账号' })).toBeInTheDocument()
    expect(client.logout).toHaveBeenCalledTimes(1)
  })

  it('clears a field error when the corresponding value changes', async () => {
    renderAuthPage({ user: null, expiresAt: null })
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: '登录 SQL 搭子' })
    await user.click(screen.getByRole('button', { name: '注册账号' }))
    await user.type(screen.getByLabelText('密码'), 'secret')
    await user.type(screen.getByLabelText('确认密码'), 'different')
    await user.click(screen.getByRole('button', { name: '提交注册申请' }))

    const confirmation = screen.getByLabelText('确认密码')
    expect(confirmation).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('两次输入的密码不一致')).toBeInTheDocument()
    await user.clear(confirmation)
    await user.type(confirmation, 'secret')
    expect(confirmation).toHaveAttribute('aria-invalid', 'false')
    expect(screen.queryByText('两次输入的密码不一致')).not.toBeInTheDocument()
  })

  it('clears register validation state when switching modes and back', async () => {
    renderAuthPage({ user: null, expiresAt: null })
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: '登录 SQL 搭子' })
    await user.click(screen.getByRole('button', { name: '注册账号' }))
    await user.click(screen.getByRole('button', { name: '提交注册申请' }))

    const confirmation = screen.getByLabelText('确认密码')
    expect(confirmation).toHaveAttribute('aria-invalid', 'true')
    expect(confirmation).toHaveAttribute('aria-describedby', expect.stringContaining('error'))
    expect(screen.getByText('请再次输入密码')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '返回登录' }))
    await user.click(screen.getByRole('button', { name: '注册账号' }))
    const freshConfirmation = screen.getByLabelText('确认密码')
    expect(freshConfirmation).toHaveAttribute('aria-invalid', 'false')
    expect(freshConfirmation).not.toHaveAttribute('aria-describedby')
    expect(screen.queryByText('请再次输入密码')).not.toBeInTheDocument()
  })

  it('clears a server error when switching between login and registration', async () => {
    const failure = new ApiError(401, 'invalid_credentials', '用户名或密码不正确')
    const client = renderAuthPage({ user: null, expiresAt: null }, { login: vi.fn().mockRejectedValue(failure) })
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: '登录 SQL 搭子' })
    await user.type(screen.getByLabelText('用户名'), 'new-user')
    await user.type(screen.getByLabelText('密码'), 'wrong')
    await user.click(screen.getByRole('button', { name: '登录' }))
    await waitFor(() => expect(client.login).toHaveBeenCalled())
    expect(await screen.findByRole('status')).toHaveTextContent('用户名或密码不正确')

    await user.click(screen.getByRole('button', { name: '注册账号' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows and hides password values with an accessible toggle', async () => {
    renderAuthPage({ user: null, expiresAt: null })
    await screen.findByRole('heading', { name: '登录 SQL 搭子' })
    const user = userEvent.setup()
    const password = screen.getByLabelText('密码')
    await user.type(password, 'secret')
    const toggle = screen.getByRole('button', { name: '显示密码' })
    await user.click(toggle)
    expect(password).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: '隐藏密码' })).toBeInTheDocument()
  })

  it('shows pending accounts in the card without resubmission or learning content', async () => {
    const pending = { ...learner, status: 'pending' as const }
    renderAuthPage({ user: pending, expiresAt: future })
    expect(await screen.findByRole('heading', { name: '账号正在审核' })).toBeInTheDocument()
    expect(screen.getByText(/提交的申请正在等待管理员审核/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '重新提交申请' })).not.toBeInTheDocument()
    expect(screen.queryByText('学习路径')).not.toBeInTheDocument()
  })

  it('shows a rejection reason and allows only the rejected application to be resubmitted', async () => {
    const rejected = { ...learner, status: 'rejected' as const, rejectionReason: '请补充学习目标' }
    const resubmit = vi.fn().mockResolvedValue({ ...rejected, status: 'pending', rejectionReason: null })
    const client = renderAuthPage({ user: rejected, expiresAt: future }, { resubmit })
    expect(await screen.findByRole('heading', { name: '申请需要补充信息' })).toBeInTheDocument()
    expect(screen.getByText('请补充学习目标')).toBeInTheDocument()
    const reason = screen.getByLabelText('申请理由')
    await userEvent.clear(reason)
    await userEvent.type(reason, '补充后的学习目标')
    await userEvent.click(screen.getByRole('button', { name: '重新提交申请' }))
    await waitFor(() => expect(resubmit).toHaveBeenCalledWith('补充后的学习目标', 'learner-1'))
    expect(client.logout).not.toHaveBeenCalled()
    expect(screen.queryByText('学习路径')).not.toBeInTheDocument()
  })

  it('clears a rejected reason error when the replacement reason is edited', async () => {
    const rejected = { ...learner, status: 'rejected' as const, rejectionReason: '请补充学习目标' }
    renderAuthPage({ user: rejected, expiresAt: future })
    expect(await screen.findByRole('heading', { name: '申请需要补充信息' })).toBeInTheDocument()
    const reason = screen.getByLabelText('申请理由')
    await userEvent.clear(reason)
    await userEvent.click(screen.getByRole('button', { name: '重新提交申请' }))

    expect(reason).toHaveAttribute('aria-invalid', 'true')
    expect(reason).toHaveAttribute('aria-describedby', 'auth-resubmit-reason-error')
    expect(screen.getByRole('alert')).toHaveTextContent('请填写申请理由')

    await userEvent.type(reason, '补充后的学习目标')
    expect(reason).toHaveAttribute('aria-invalid', 'false')
    expect(reason).not.toHaveAttribute('aria-describedby')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('resets the rejected reason when the authenticated identity changes', async () => {
    const first = { ...learner, id: 'learner-a', applicationReason: '用户 A 的申请', status: 'rejected' as const, rejectionReason: '需要补充 A 的目标' }
    const second = { ...learner, id: 'learner-b', applicationReason: '用户 B 的申请', status: 'rejected' as const, rejectionReason: '需要补充 B 的目标' }
    const resubmit = vi.fn().mockResolvedValue({ ...second, status: 'pending', rejectionReason: null })
    const client = clientFor({ user: first, expiresAt: future }, { resubmit })
    const view = render(<AuthProvider client={client}><AccountStatusPanel user={first} /></AuthProvider>)
    expect(await screen.findByRole('heading', { name: '申请需要补充信息' })).toBeInTheDocument()
    expect(screen.getByLabelText('申请理由')).toHaveValue('用户 A 的申请')

    view.rerender(<AuthProvider client={client}><AccountStatusPanel user={second} /></AuthProvider>)
    expect(await screen.findByLabelText('申请理由')).toHaveValue('用户 B 的申请')
    await userEvent.click(screen.getByRole('button', { name: '重新提交申请' }))
    await waitFor(() => expect(resubmit).toHaveBeenCalledWith('用户 B 的申请', 'learner-a'))
  })

  it('shows suspended accounts without exposing a resubmit form', async () => {
    const suspended = { ...learner, status: 'suspended' as const }
    renderAuthPage({ user: suspended, expiresAt: future })
    expect(await screen.findByRole('heading', { name: '账号已停用' })).toBeInTheDocument()
    expect(screen.queryByLabelText('申请理由')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '重新提交申请' })).not.toBeInTheDocument()
    expect(screen.queryByText('学习路径')).not.toBeInTheDocument()
  })

  it('reports auth mutation failures in a live status region', async () => {
    const failure = new ApiError(401, 'invalid_credentials', '用户名或密码不正确')
    const client = renderAuthPage({ user: null, expiresAt: null }, { login: vi.fn().mockRejectedValue(failure) })
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: '登录 SQL 搭子' })
    await user.type(screen.getByLabelText('用户名'), 'new-user')
    await user.type(screen.getByLabelText('密码'), 'wrong')
    await user.click(screen.getByRole('button', { name: '登录' }))
    await waitFor(() => expect(client.login).toHaveBeenCalled())
    expect(await screen.findByRole('status')).toHaveTextContent('用户名或密码不正确')
  })

  it('prevents duplicate submit while an auth mutation is pending', async () => {
    let resolveLogin!: (value: { user: AccountUser; expiresAt: string }) => void
    const login = vi.fn().mockReturnValue(new Promise((resolve) => { resolveLogin = resolve }))
    const client = renderAuthPage({ user: null, expiresAt: null }, { login })
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: '登录 SQL 搭子' })
    await user.type(screen.getByLabelText('用户名'), 'new-user')
    await user.type(screen.getByLabelText('密码'), 'secret')
    const submit = screen.getByRole('button', { name: '登录' })
    await user.click(submit)
    await user.click(submit)
    expect(login).toHaveBeenCalledTimes(1)
    expect(submit).toBeDisabled()
    resolveLogin({ user: learner, expiresAt: future })
    await waitFor(() => expect(screen.queryByRole('button', { name: '登录' })).not.toBeInTheDocument())
  })

  it('offers a retry action when the account status cannot be confirmed', async () => {
    const session = vi.fn().mockRejectedValue(new NetworkError())
    const client = renderAuthPage(undefined, { session })
    expect(await screen.findByRole('heading', { name: '暂时无法确认账号状态' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '重新检查' }))
    expect(session).toHaveBeenCalledTimes(2)
    expect(client.logout).not.toHaveBeenCalled()
  })
})
