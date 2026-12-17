import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { approvedTestUser, createApprovedAuthClient, testAuthExpiry } from './test-auth'
import type { AccountUser } from '../auth/types'
import type { ApiTransport } from '../api/client'
import { PROGRESS_STORAGE_KEY } from '../progress/storage'
import { createInitialProgress, recordSubmission } from '../progress/rules'
import type { AdminApi } from '../admin/types'
import { createTestProgressApi, readTestProgressSeed } from './test-progress'
import { cloudProgressCacheKey } from '../progress/remote/cache'

describe('App', () => {
  const renderApp = (authClient = createApprovedAuthClient(), transport?: ApiTransport, adminApi?: AdminApi) => render(<App authClient={authClient} transport={transport} adminApi={adminApi} progressApi={createTestProgressApi(readTestProgressSeed())} />)

  it('loads the explicitly injected cloud snapshot rather than generic local progress', async () => {
    const state = recordSubmission(createInitialProgress(), { questionId: 'filter-1', correct: true, localDate: '2026-09-01' })
    window.history.replaceState(null, '', '/#/stats')
    render(<App authClient={createApprovedAuthClient()} progressApi={createTestProgressApi(state)} />)
    expect(await screen.findByTestId('stats-xp')).toHaveTextContent('15')
    expect(window.localStorage.getItem(PROGRESS_STORAGE_KEY)).toBeNull()
  })

  it('clears the account progress cache on logout while preserving cloud progress', async () => {
    const state = recordSubmission(createInitialProgress(), { questionId: 'filter-1', correct: true, localDate: '2026-09-01' })
    const api = createTestProgressApi(state)
    window.history.replaceState(null, '', '/#/stats')
    render(<App authClient={createApprovedAuthClient()} progressApi={api} />)
    await screen.findByTestId('stats-xp')
    expect(window.localStorage.getItem(cloudProgressCacheKey(approvedTestUser.id))).not.toBeNull()
    await userEvent.click(screen.getByRole('button', { name: '退出登录' }))
    await screen.findByRole('heading', { name: '登录 SQL 搭子' })
    expect(window.localStorage.getItem(cloudProgressCacheKey(approvedTestUser.id))).toBeNull()
    expect(screen.queryByTestId('stats-xp')).not.toBeInTheDocument()
    expect((await api.load()).state.xp).toBe(15)
  })

  it('renders the SQL learning product identity', async () => {
    renderApp()
    expect(await screen.findByRole('heading', { name: 'SQL搭子' })).toBeInTheDocument()
    expect(screen.getByText('把查询一块块搭起来')).toBeInTheDocument()
  })

  it.each(['#/exercise/filtering/not-real', '#/practice/grouping/filter-1', '#/mistakes/grouping/filter-1'])('replaces a route whose chapter does not contain the question %s', async (hash) => {
    window.history.replaceState(null, '', `/${hash}`)
    renderApp()
    await waitFor(() => expect(window.location.hash).toBe('#/learn'))
    expect(await screen.findByRole('heading', { name: '学习路径' })).toBeInTheDocument()
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(cloudProgressCacheKey(approvedTestUser.id)) ?? '{}').state.lastRoute).toBe('#/learn'))
  })

  it.each(['#/exercise/%E0%A4%A/filter-1', '#/practice/extra', '#/not-a-route'])('replaces malformed or extra-segment hash %s', async (hash) => {
    window.history.replaceState(null, '', `/${hash}`)
    const { unmount } = renderApp()
    await waitFor(() => expect(window.location.hash).toBe('#/learn'))
    await screen.findByRole('heading', { name: '学习路径' })
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(cloudProgressCacheKey(approvedTestUser.id)) ?? '{}').state.lastRoute).toBe('#/learn'))
    unmount()
  })

  it('rejects an encoded route delimiter and returns to the learning path', async () => {
    window.history.replaceState(null, '', '/#/exercise/filtering%2Fbad/filter-1')
    renderApp()
    await waitFor(() => expect(window.location.hash).toBe('#/learn'))
    expect(await screen.findByRole('heading', { name: '学习路径' })).toBeInTheDocument()
  })

  it('renders the exercise composer for an unlocked exercise route while locked routes remain gated', async () => {
    window.history.replaceState(null, '', '/#/exercise/filtering/filter-1')
    const { unmount } = renderApp()
    expect(await screen.findByRole('heading', { name: '找出高薪员工' })).toBeInTheDocument()
    expect(screen.getByLabelText('答案编辑区')).toBeInTheDocument()
    unmount()

    window.history.replaceState(null, '', '/#/exercise/grouping/group-1')
    renderApp()
    expect(await screen.findByRole('heading', { name: '这一关还未解锁' })).toBeInTheDocument()
  })

  it('resets an exercise editor when the route changes to another unlocked question', async () => {
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/#/exercise/filtering/filter-1')
    renderApp()
    await screen.findByRole('heading', { name: '找出高薪员工' })
    for (const label of ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000']) {
      await user.click(screen.getByRole('button', { name: `添加 ${label}` }))
    }
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    expect(await screen.findByText(/完成！本次获得 15 XP/)).toBeInTheDocument()

    window.location.hash = '#/exercise/filtering/filter-2'
    await waitFor(() => expect(screen.getByRole('heading', { name: '按最新顺序查看已付款订单' })).toBeInTheDocument())

    const exercise = document.querySelector('[data-page="exercise"]')!
    expect(exercise).toHaveAttribute('data-phase', 'building')
    expect(screen.queryAllByTestId('placed-token')).toHaveLength(0)
    expect(screen.queryByText(/完成！本次获得/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '添加 SELECT' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '检查答案' })).toBeDisabled()
  })

  it('returns to free practice and restores only the draft for the reopened question', async () => {
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/#/practice')
    renderApp()
    await user.click(await screen.findByRole('link', { name: '找出高薪员工' }))
    await screen.findByRole('heading', { name: '找出高薪员工' })
    await user.click(screen.getByRole('button', { name: '添加 SELECT' }))
    await user.click(screen.getByRole('button', { name: '添加 employee_name' }))
    await user.click(screen.getByRole('link', { name: '退出练习' }))
    await screen.findByRole('heading', { name: '自由练习' })

    await user.click(screen.getByRole('link', { name: '按最新顺序查看已付款订单' }))
    await screen.findByRole('heading', { name: '按最新顺序查看已付款订单' })
    expect(screen.queryAllByTestId('placed-token')).toHaveLength(0)
    await user.click(screen.getByRole('link', { name: '退出练习' }))
    await screen.findByRole('heading', { name: '自由练习' })
    await user.click(screen.getByRole('link', { name: '找出高薪员工' }))
    await screen.findByRole('heading', { name: '找出高薪员工' })
    expect(screen.getAllByTestId('placed-token')).toHaveLength(2)
    expect(screen.getByLabelText('答案编辑区')).toHaveTextContent('employee_name')
  })

  it('keeps a direct challenge URL locked until all base questions are complete, then opens the challenge editor', async () => {
    window.history.replaceState(null, '', '/#/challenge/filtering')
    const first = renderApp()
    expect(await screen.findByRole('heading', { name: '挑战尚未解锁' })).toBeInTheDocument()
    first.unmount()

    let state = createInitialProgress()
    for (const questionId of ['filter-1', 'filter-2', 'filter-3']) state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-01' })
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state))
    renderApp()

    expect(await screen.findByRole('heading', { name: /章节挑战：挑选三件平价商品/ })).toBeInTheDocument()
    expect(document.querySelector('[data-page="exercise"]')).toHaveAttribute('data-mode', 'challenge')
  })

  it('links a passed chapter challenge directly to the next chapter’s first lesson', async () => {
    const user = userEvent.setup()
    let state = createInitialProgress()
    for (const questionId of ['filter-1', 'filter-2', 'filter-3']) {
      state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-01' })
    }
    window.history.replaceState(null, '', '/#/challenge/filtering')
    render(<App authClient={createApprovedAuthClient()} progressApi={createTestProgressApi(state)} />)
    await screen.findByRole('heading', { name: /章节挑战：挑选三件平价商品/ })
    for (const label of ['SELECT', 'product_name', 'FROM', 'products', 'WHERE', 'price', '<=', '100', 'ORDER BY', 'price', 'ASC', 'LIMIT', '3']) {
      await user.click(screen.getByRole('button', { name: `添加 ${label}` }))
    }
    await user.click(screen.getByRole('button', { name: '检查答案' }))
    await screen.findByText(/章节挑战完成/)
    await user.click(await screen.findByRole('link', { name: '开始聚合与分组' }))
    expect(await screen.findByRole('heading', { name: '统计各部门人数' })).toBeInTheDocument()
  })

  it('reuses the chapter challenge seed across remounts in the same browser session', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(42)
    let state = createInitialProgress()
    for (const questionId of ['filter-1', 'filter-2', 'filter-3']) state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-01' })
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state))
    window.history.replaceState(null, '', '/#/challenge/filtering')

    const first = renderApp()
    await screen.findByRole('heading', { name: /章节挑战：挑选三件平价商品/ })
    const firstOrder = [...document.querySelectorAll('[data-token-id]')].map((element) => element.getAttribute('data-token-id'))
    const storedSeed = window.sessionStorage.getItem('sql-buddy-challenge-seed-filtering')
    first.unmount()
    renderApp()
    await screen.findByRole('heading', { name: /章节挑战：挑选三件平价商品/ })
    const secondOrder = [...document.querySelectorAll('[data-token-id]')].map((element) => element.getAttribute('data-token-id'))

    expect(storedSeed).not.toBeNull()
    expect(window.sessionStorage.getItem('sql-buddy-challenge-seed-filtering')).toBe(storedSeed)
    expect(secondOrder).toEqual(firstOrder)
    now.mockRestore()
  })

  it('gates a signed-out protected hash and restores the requested learning route after login', async () => {
    const client = createApprovedAuthClient({
      session: vi.fn().mockResolvedValue({ user: null, expiresAt: null }),
      login: vi.fn().mockResolvedValue({ user: approvedTestUser, expiresAt: testAuthExpiry }),
    })
    window.history.replaceState(null, '', '/#/exercise/filtering/filter-1')
    renderApp(client)
    expect(await screen.findByRole('heading', { name: '登录 SQL 搭子' })).toBeInTheDocument()
    await waitFor(() => expect(window.location.hash).toBe('#/auth'))
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('用户名'), 'SQL学员')
    await user.type(screen.getByLabelText('密码'), 'password')
    await user.click(screen.getByRole('button', { name: '登录' }))
    await waitFor(() => expect(window.location.hash).toBe('#/exercise/filtering/filter-1'))
    expect(await screen.findByRole('heading', { name: '找出高薪员工' })).toBeInTheDocument()
  })

  it('redirects a learner away from the protected admin route with an accessible status message', async () => {
    window.history.replaceState(null, '', '/#/admin')
    renderApp()
    await waitFor(() => expect(window.location.hash).toBe('#/learn'))
    expect(await screen.findByRole('status')).toHaveTextContent('没有权限访问审核后台')
    expect(screen.queryByRole('heading', { name: '审核后台' })).not.toBeInTheDocument()
  })

  it('restores a requested admin route only for an approved administrator', async () => {
    const admin: AccountUser = { ...approvedTestUser, id: 'admin-1', username: '审核员', role: 'admin' }
    const client = createApprovedAuthClient({ session: vi.fn().mockResolvedValue({ user: null, expiresAt: null }), login: vi.fn().mockResolvedValue({ user: admin, expiresAt: testAuthExpiry }) })
    window.history.replaceState(null, '', '/#/admin')
    renderApp(client)
    expect(await screen.findByRole('heading', { name: '登录 SQL 搭子' })).toBeInTheDocument()
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('用户名'), '审核员')
    await user.type(screen.getByLabelText('密码'), 'password')
    await user.click(screen.getByRole('button', { name: '登录' }))
    await waitFor(() => expect(window.location.hash).toBe('#/admin'))
    expect(await screen.findByRole('heading', { name: '审核后台' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '返回学习路径' })).toHaveAttribute('href', '#/learn')
  })

  it('keeps an accessible logout entry on the admin route without mounting the learning shell', async () => {
    const admin: AccountUser = { ...approvedTestUser, id: 'admin-1', username: '审核员', role: 'admin' }
    const logout = vi.fn().mockResolvedValue(undefined)
    const client = createApprovedAuthClient({
      session: vi.fn().mockResolvedValue({ user: admin, expiresAt: testAuthExpiry }),
      logout,
    })
    const adminApi: AdminApi = {
      list: vi.fn().mockResolvedValue([]),
      detail: vi.fn(),
      approve: vi.fn(),
      reject: vi.fn(),
      suspend: vi.fn(),
      restore: vi.fn(),
    }
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/#/admin')
    renderApp(client, undefined, adminApi)
    expect(await screen.findByRole('heading', { name: '审核后台' })).toBeInTheDocument()
    expect(document.querySelector('.app-shell')).toBeNull()
    expect(document.querySelector('.growth-status')).toBeNull()
    await user.click(screen.getByRole('button', { name: '退出登录' }))
    expect(logout).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('heading', { name: '登录 SQL 搭子' })).toBeInTheDocument()
  })

  it('revalidates ApprovedApp after an admin-forbidden response and removes the learning gate', async () => {
    const admin: AccountUser = { ...approvedTestUser, id: 'admin-1', username: '审核员', role: 'admin' }
    const suspendedAdmin: AccountUser = { ...admin, status: 'suspended', rejectionReason: '管理员已停用' }
    const session = vi.fn()
      .mockResolvedValueOnce({ user: admin, expiresAt: testAuthExpiry })
      .mockResolvedValueOnce({ user: suspendedAdmin, expiresAt: testAuthExpiry })
    let listener: ((code: 'admin_forbidden') => void) | undefined
    const transport = {
      request: vi.fn(),
      onAuthInvalidated: vi.fn((fn) => { listener = fn; return () => undefined }),
    } as unknown as ApiTransport

    window.history.replaceState(null, '', '/#/learn')
    renderApp(createApprovedAuthClient({ session }), transport)
    expect(await screen.findByRole('heading', { name: '学习路径' })).toBeInTheDocument()
    act(() => listener?.('admin_forbidden'))
    expect(await screen.findByRole('heading', { name: '账号已停用' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '学习路径' })).not.toBeInTheDocument()
  })

  it.each(['pending', 'rejected', 'suspended'] as const)('does not mount learning UI for a %s account', async (status) => {
    const user: AccountUser = { ...approvedTestUser, status, rejectionReason: status === 'rejected' ? '请补充资料' : null }
    renderApp(createApprovedAuthClient({ session: vi.fn().mockResolvedValue({ user, expiresAt: testAuthExpiry }) }))
    await waitFor(() => expect(document.querySelector('.app-shell')).toBeNull())
    expect(screen.queryByText('学习路径')).not.toBeInTheDocument()
  })
})
