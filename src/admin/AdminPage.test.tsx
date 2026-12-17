import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../auth/AuthProvider'
import type { AccountUser } from '../auth/types'
import { ApiError, NetworkError, type ApiTransport } from '../api/client'
import { ACCOUNT_CACHE_KEY } from '../auth/types'
import { AdminPage } from './AdminPage'
import { createAdminApi } from './api'
import type { AdminApi, AdminDetail, AdminUser } from './types'

const expiry = '2099-01-01T00:00:00.000Z'
const adminUser: AccountUser = {
  id: 'admin-1', username: '审核员', role: 'admin', status: 'approved', applicationReason: '管理', rejectionReason: null,
}
const pendingApplicant: AdminUser = {
  ...adminUser,
  id: 'learner-1',
  username: '待审核用户',
  role: 'learner',
  status: 'pending',
  applicationReason: '想系统学习查询优化',
  createdAt: '2026-09-28T08:00:00.000Z',
  applicationSubmittedAt: '2026-09-28T08:00:00.000Z',
  statusUpdatedAt: '2026-09-28T08:00:00.000Z',
}
const approvedApplicant: AdminUser = { ...pendingApplicant, status: 'approved', rejectionReason: null }
const suspendedApplicant: AdminUser = { ...approvedApplicant, status: 'suspended', rejectionReason: '暂停核查' }
const audit = [{
  id: 'audit-1', actorUserId: 'admin-1', targetUserId: 'learner-1', action: 'applied' as const, reason: null, createdAt: pendingApplicant.createdAt,
}]

const renderAdminPage = (api: AdminApi, user: AccountUser = adminUser) => render(
  <AuthProvider client={{
    session: vi.fn().mockResolvedValue({ user, expiresAt: expiry }),
    register: vi.fn(), login: vi.fn(), logout: vi.fn(), resubmit: vi.fn(),
  }}>
    <AdminPage api={api} />
  </AuthProvider>,
)

const fakeAdminApi = (overrides: Partial<AdminApi> = {}): AdminApi => ({
  list: vi.fn().mockResolvedValue([pendingApplicant]),
  detail: vi.fn().mockResolvedValue({ user: pendingApplicant, audit }),
  approve: vi.fn().mockResolvedValue({ ...pendingApplicant, status: 'approved', rejectionReason: null }),
  reject: vi.fn().mockResolvedValue({ ...pendingApplicant, status: 'rejected', rejectionReason: '资料不足' }),
  suspend: vi.fn().mockResolvedValue({ ...pendingApplicant, status: 'suspended', rejectionReason: '暂停核查' }),
  restore: vi.fn().mockResolvedValue({ ...pendingApplicant, status: 'approved', rejectionReason: null }),
  ...overrides,
})

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

describe('AdminPage', () => {
  it('renders a semantic review table and reloads when a status filter changes', async () => {
    const api = fakeAdminApi()
    const user = userEvent.setup()
    renderAdminPage(api)

    expect(await screen.findByRole('heading', { name: '审核后台' })).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: '账号审核列表' })
    expect(within(table).getByRole('columnheader', { name: '用户名' })).toBeInTheDocument()
    expect(within(table).getByRole('button', { name: '查看待审核用户详情' })).toBeInTheDocument()
    expect(api.list).toHaveBeenCalledWith('pending')

    await user.click(screen.getByRole('button', { name: '已通过' }))
    await waitFor(() => expect(api.list).toHaveBeenLastCalledWith('approved'))
  })

  it('opens full application details and audit history from the username', async () => {
    const api = fakeAdminApi()
    const user = userEvent.setup()
    renderAdminPage(api)

    await user.click(await screen.findByRole('button', { name: '查看待审核用户详情' }))
    expect(await screen.findByRole('dialog', { name: '待审核用户详情' })).toBeInTheDocument()
    const dialog = screen.getByRole('dialog', { name: '待审核用户详情' })
    expect(within(dialog).getByText('想系统学习查询优化')).toBeInTheDocument()
    expect(within(dialog).getByText('applied')).toBeInTheDocument()
    expect(api.detail).toHaveBeenCalledWith('learner-1')
  })

  it('requires a reason before rejecting an applicant', async () => {
    const api = fakeAdminApi()
    const user = userEvent.setup()
    renderAdminPage(api)

    await user.click(await screen.findByRole('button', { name: '驳回 待审核用户' }))
    await user.click(screen.getByRole('button', { name: '确认驳回' }))
    expect(screen.getByText('请填写驳回理由')).toBeInTheDocument()
    expect(api.reject).not.toHaveBeenCalled()
  })

  it('confirms approval and replaces the row with the server response', async () => {
    const approved = { ...pendingApplicant, status: 'approved' as const, rejectionReason: null }
    const api = fakeAdminApi({ approve: vi.fn().mockResolvedValue(approved) })
    const user = userEvent.setup()
    renderAdminPage(api)

    await user.click(await screen.findByRole('button', { name: '通过 待审核用户' }))
    await user.click(screen.getByRole('button', { name: '确认通过' }))
    await waitFor(() => expect(api.approve).toHaveBeenCalledWith('learner-1'))
    expect(await screen.findByText('已通过待审核用户')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '通过 待审核用户' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '审核后台' })).toHaveFocus()
  })

  it('shows retry after a list failure and never fetches for a learner', async () => {
    const failure = new Error('network')
    const list = vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce([pendingApplicant])
    const api = fakeAdminApi({ list })
    const user = userEvent.setup()
    const firstView = renderAdminPage(api)

    expect(await screen.findByRole('alert')).toHaveTextContent('审核列表暂时无法加载')
    await user.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByRole('button', { name: '查看待审核用户详情' })).toBeInTheDocument()

    firstView.unmount()
    const learnerApi = fakeAdminApi()
    renderAdminPage(learnerApi, { ...adminUser, id: 'learner-admin-view', username: '普通用户', role: 'learner' })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(learnerApi.list).not.toHaveBeenCalled()
    expect(screen.queryByRole('heading', { name: '审核后台' })).not.toBeInTheDocument()
  })

  it('ignores stale detail results and duplicate action clicks', async () => {
    let resolveFirst!: (value: AdminDetail) => void
    let resolveSecond!: (value: AdminDetail) => void
    const first = new Promise<AdminDetail>((resolve) => { resolveFirst = resolve })
    const second = new Promise<AdminDetail>((resolve) => { resolveSecond = resolve })
    const detail = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second)
    const api = fakeAdminApi({ detail })
    const user = userEvent.setup()
    const firstView = renderAdminPage(api)

    const username = await screen.findByRole('button', { name: '查看待审核用户详情' })
    await user.click(username)
    await user.click(screen.getByRole('button', { name: '关闭详情' }))
    await user.click(username)
    resolveFirst({ user: { ...pendingApplicant, applicationReason: '过期详情' }, audit })
    resolveSecond({ user: pendingApplicant, audit })
    expect(await screen.findByRole('dialog', { name: '待审核用户详情' })).toBeInTheDocument()
    expect(within(screen.getByRole('dialog', { name: '待审核用户详情' })).getByText('想系统学习查询优化')).toBeInTheDocument()
    expect(screen.queryByText('过期详情')).not.toBeInTheDocument()

    firstView.unmount()
    const approve = vi.fn().mockReturnValue(new Promise<AdminUser>(() => undefined))
    const duplicateApi = fakeAdminApi({ approve })
    renderAdminPage(duplicateApi)
    const approveButton = await screen.findByRole('button', { name: '通过 待审核用户' })
    await user.click(approveButton)
    const confirm = screen.getByRole('button', { name: '确认通过' })
    await user.click(confirm)
    await user.click(confirm)
    expect(approve).toHaveBeenCalledTimes(1)
  })

  it('shows an empty state for a valid empty list', async () => {
    const api = fakeAdminApi({ list: vi.fn().mockResolvedValue([]) })
    renderAdminPage(api)

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('当前筛选没有账号'))
    expect(screen.queryByRole('table', { name: '账号审核列表' })).not.toBeInTheDocument()
  })

  it('requires suspend and restore confirmations and replaces the row with authoritative responses', async () => {
    const list = vi.fn().mockResolvedValue([approvedApplicant])
    const suspend = vi.fn().mockResolvedValue(suspendedApplicant)
    const restore = vi.fn().mockResolvedValue(approvedApplicant)
    const api = fakeAdminApi({ list, suspend, restore })
    const user = userEvent.setup()
    renderAdminPage(api)
    await user.click(await screen.findByRole('button', { name: '全部' }))
    await user.click(await screen.findByRole('button', { name: '停用 待审核用户' }))
    await user.type(screen.getByLabelText('停用理由'), '暂停核查')
    await user.click(screen.getByRole('button', { name: '确认停用' }))
    await waitFor(() => expect(suspend).toHaveBeenCalledWith('learner-1', '暂停核查'))
    expect(await screen.findByRole('button', { name: '恢复 待审核用户' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '恢复 待审核用户' }))
    await user.click(screen.getByRole('button', { name: '确认恢复' }))
    await waitFor(() => expect(restore).toHaveBeenCalledWith('learner-1'))
    expect(await screen.findByRole('button', { name: '停用 待审核用户' })).toBeInTheDocument()
  })

  it('shows detail errors, retries them, traps focus and returns focus after Escape', async () => {
    const detail = vi.fn().mockRejectedValueOnce(new Error('temporary')).mockResolvedValueOnce({ user: pendingApplicant, audit })
    const api = fakeAdminApi({ detail })
    const user = userEvent.setup()
    renderAdminPage(api)
    const trigger = await screen.findByRole('button', { name: '查看待审核用户详情' })
    await user.click(trigger)
    expect(await screen.findByRole('alert')).toHaveTextContent('详情暂时无法加载')
    await user.click(screen.getByRole('button', { name: '重试' }))
    const dialog = await screen.findByRole('dialog', { name: '待审核用户详情' })
    const close = within(dialog).getByRole('button', { name: '关闭详情' })
    expect(close).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Tab' })
    expect(close).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })
    expect(close).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(trigger).toHaveFocus()
    expect(detail).toHaveBeenCalledTimes(2)
  })

  it('keeps a mismatched detail open as a retryable error without showing the wrong user', async () => {
    const transport = {
      request: vi.fn()
        .mockResolvedValueOnce({ users: [pendingApplicant] })
        .mockResolvedValueOnce({ user: { ...pendingApplicant, id: 'wrong-user' }, audit })
        .mockResolvedValueOnce({ user: pendingApplicant, audit }),
      onAuthInvalidated: vi.fn(() => () => undefined),
    } as unknown as ApiTransport
    const api = createAdminApi(transport)
    const user = userEvent.setup()
    renderAdminPage(api)

    const trigger = await screen.findByRole('button', { name: '查看待审核用户详情' })
    await user.click(trigger)
    expect(await screen.findByRole('alert')).toHaveTextContent('详情暂时无法加载')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByText('wrong-user')).not.toBeInTheDocument()
    expect(screen.queryByText(/已加载/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '重试' }))
    const dialog = await screen.findByRole('dialog', { name: '待审核用户详情' })
    expect(within(dialog).getByText('想系统学习查询优化')).toBeInTheDocument()
    expect(transport.request).toHaveBeenCalledTimes(3)
  })

  it('keeps a mismatched mutation in the review dialog without updating or announcing a wrong row', async () => {
    const transport = {
      request: vi.fn()
        .mockResolvedValueOnce({ users: [pendingApplicant] })
        .mockResolvedValueOnce({ user: { ...pendingApplicant, id: 'wrong-user', status: 'approved', rejectionReason: null } }),
      onAuthInvalidated: vi.fn(() => () => undefined),
    } as unknown as ApiTransport
    const api = createAdminApi(transport)
    const user = userEvent.setup()
    renderAdminPage(api)

    await user.click(await screen.findByRole('button', { name: '通过 待审核用户' }))
    await user.click(screen.getByRole('button', { name: '确认通过' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('服务器返回的数据无效')
    expect(screen.getByRole('dialog', { name: '通过申请' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '通过 待审核用户' })).toBeInTheDocument()
    expect(screen.queryByText('已通过待审核用户')).not.toBeInTheDocument()
    expect(screen.queryByRole('status', { name: '已通过待审核用户' })).not.toBeInTheDocument()
  })

  it('shows offline read-only state, disables mutations, and reloads when the session is online again', async () => {
    window.localStorage.setItem(ACCOUNT_CACHE_KEY, JSON.stringify({ user: adminUser, expiresAt: expiry }))
    const session = vi.fn()
      .mockRejectedValueOnce(new NetworkError())
      .mockResolvedValueOnce({ user: adminUser, expiresAt: expiry })
    const authClient = {
      session,
      register: vi.fn(), login: vi.fn(), logout: vi.fn(), resubmit: vi.fn(),
    }
    const list = vi.fn().mockResolvedValue([pendingApplicant])
    const api = fakeAdminApi({ list })
    render(<AuthProvider client={authClient as never}><AdminPage api={api} /></AuthProvider>)

    expect(await screen.findByRole('status', { name: '离线只读' })).toHaveTextContent('离线只读')
    expect(await screen.findByRole('button', { name: '通过 待审核用户' })).toBeDisabled()
    act(() => window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(session).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('status', { name: '离线只读' })).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: '通过 待审核用户' })).toBeEnabled())
  })

  it('enters page-local read-only mode after an action network error and recovers only after a successful list reload', async () => {
    const recovery = deferred<readonly AdminUser[]>()
    const list = vi.fn()
      .mockResolvedValueOnce([pendingApplicant])
      .mockReturnValueOnce(recovery.promise)
    const approve = vi.fn().mockRejectedValueOnce(new NetworkError())
    const api = fakeAdminApi({ list, approve })
    const user = userEvent.setup()
    renderAdminPage(api)

    await user.click(await screen.findByRole('button', { name: '通过 待审核用户' }))
    await user.click(screen.getByRole('button', { name: '确认通过' }))
    await waitFor(() => expect(approve).toHaveBeenCalledWith('learner-1'))
    expect(await screen.findByRole('status', { name: '离线只读' })).toHaveTextContent('离线只读')
    expect(screen.getByRole('button', { name: '通过 待审核用户' })).toBeDisabled()

    act(() => window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('status', { name: '离线只读' })).toBeInTheDocument()
    recovery.resolve([pendingApplicant])
    await waitFor(() => expect(screen.queryByRole('status', { name: '离线只读' })).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('button', { name: '通过 待审核用户' })).toBeEnabled())
  })

  it('enters page-local read-only mode after a list network error and clears it after online verification', async () => {
    const recovery = deferred<readonly AdminUser[]>()
    const list = vi.fn()
      .mockRejectedValueOnce(new NetworkError())
      .mockReturnValueOnce(recovery.promise)
    const api = fakeAdminApi({ list })
    renderAdminPage(api)

    expect(await screen.findByRole('status', { name: '离线只读' })).toBeInTheDocument()
    act(() => window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('status', { name: '离线只读' })).toBeInTheDocument()
    recovery.resolve([pendingApplicant])
    await waitFor(() => expect(screen.queryByRole('status', { name: '离线只读' })).not.toBeInTheDocument())
    expect(await screen.findByRole('button', { name: '通过 待审核用户' })).toBeEnabled()
  })

  it('keeps detail recovery read-only until the failed detail request succeeds', async () => {
    const recovery = deferred<AdminDetail>()
    const detail = vi.fn().mockRejectedValueOnce(new NetworkError()).mockReturnValueOnce(recovery.promise)
    const api = fakeAdminApi({ detail })
    const user = userEvent.setup()
    renderAdminPage(api)

    await user.click(await screen.findByRole('button', { name: '查看待审核用户详情' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('详情暂时无法加载')
    expect(screen.getByRole('status', { name: '离线只读' })).toBeInTheDocument()
    act(() => window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('status', { name: '离线只读' })).toBeInTheDocument()
    recovery.resolve({ user: pendingApplicant, audit })
    await waitFor(() => expect(screen.queryByRole('status', { name: '离线只读' })).not.toBeInTheDocument())
    const dialog = await screen.findByRole('dialog', { name: '待审核用户详情' })
    expect(within(dialog).getByText('想系统学习查询优化')).toBeInTheDocument()
  })

  it('reloads list and open detail after an invalid status transition without announcing success', async () => {
    const updatedDetail: AdminDetail = { user: approvedApplicant, audit }
    const list = vi.fn().mockResolvedValueOnce([pendingApplicant]).mockResolvedValueOnce([approvedApplicant])
    const detail = vi.fn().mockResolvedValueOnce({ user: pendingApplicant, audit }).mockResolvedValueOnce(updatedDetail)
    const approve = vi.fn().mockRejectedValue(new ApiError(409, 'invalid_status_transition', '账号状态已变化'))
    const api = fakeAdminApi({ list, detail, approve })
    const user = userEvent.setup()
    renderAdminPage(api)

    await user.click(await screen.findByRole('button', { name: '查看待审核用户详情' }))
    const detailDialog = await screen.findByRole('dialog', { name: '待审核用户详情' })
    await user.click(screen.getByRole('button', { name: '通过 待审核用户' }))
    await user.click(screen.getByRole('button', { name: '确认通过' }))
    expect(await screen.findByRole('status')).toHaveTextContent('账号状态已变化')
    expect(screen.queryByRole('dialog', { name: '通过申请' })).not.toBeInTheDocument()
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('button', { name: '停用 待审核用户' })).toBeInTheDocument()
    expect(within(detailDialog).getByText('已通过')).toBeInTheDocument()
    expect(screen.queryByText('已通过待审核用户')).not.toBeInTheDocument()
  })

  it('keeps a pending review trapped on an enabled cancel fallback and restores nested scroll state', async () => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'scroll'
    const action = deferred<AdminUser>()
    const api = fakeAdminApi({ approve: vi.fn().mockReturnValue(action.promise) })
    const user = userEvent.setup()
    const view = renderAdminPage(api)

    try {
      await user.click(await screen.findByRole('button', { name: '查看待审核用户详情' }))
      expect(document.body.style.overflow).toBe('hidden')
      await user.click(screen.getByRole('button', { name: '通过 待审核用户' }))
      await user.click(screen.getByRole('button', { name: '确认通过' }))
      const dialog = screen.getByRole('dialog', { name: '通过申请' })
      const cancel = screen.getByRole('button', { name: '取消' })
      expect(cancel).toBeEnabled()
      fireEvent.keyDown(dialog, { key: 'Tab' })
      expect(cancel).toHaveFocus()
      fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })
      expect(cancel).toHaveFocus()
      expect(document.body.style.overflow).toBe('hidden')
      action.resolve(approvedApplicant)
      await waitFor(() => expect(screen.queryByRole('dialog', { name: '通过申请' })).not.toBeInTheDocument())
    } finally {
      view.unmount()
      document.body.style.overflow = previousOverflow
    }
    expect(document.body.style.overflow).toBe(previousOverflow)
  })
})
