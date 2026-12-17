import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, createApiTransport, NetworkError } from '../api/client'
import { AuthOperationSupersededError, AuthProvider, useAuth } from './AuthProvider'
import { ACCOUNT_CACHE_KEY, type AccountUser } from './types'

const user: AccountUser = { id: 'u1', username: 'SQL学员', role: 'learner', status: 'approved', applicationReason: '学习', rejectionReason: null }
const rejected: AccountUser = { ...user, status: 'rejected', rejectionReason: '资料不足' }
const suspended: AccountUser = { ...user, status: 'suspended', rejectionReason: '暂停核查' }
const future = '2099-01-01T00:00:00.000Z'

const Probe = () => {
  const auth = useAuth()
  return <>
    <output data-testid="kind">{auth.state.kind}</output>
    <output data-testid="user-id">{auth.state.kind === 'authenticated' ? auth.state.user.id : ''}</output>
    <output data-testid="status">{auth.state.kind === 'authenticated' ? auth.state.user.status : ''}</output>
    <output data-testid="offline">{auth.state.kind === 'authenticated' ? String(auth.state.offline) : ''}</output>
    <output data-testid="pending">{String(auth.pending)}</output>
    <output data-testid="error">{auth.error ?? ''}</output>
    <button onClick={() => void auth.actions.register({ username: 'new', password: 'secret', confirmPassword: 'secret', reason: '申请' })}>register</button>
    <button onClick={() => void auth.actions.login({ username: 'new', password: 'secret' })}>login</button>
    <button onClick={() => void auth.actions.resubmit('补充理由')}>resubmit</button>
    <button onClick={() => void auth.actions.logout()}>logout</button>
    <button onClick={() => void auth.actions.refresh()}>refresh</button>
  </>
}

const fakeClient = (overrides: Record<string, unknown> = {}) => ({
  session: vi.fn().mockResolvedValue({ user, expiresAt: future }),
  register: vi.fn().mockResolvedValue({ user, expiresAt: future }),
  login: vi.fn().mockResolvedValue({ user, expiresAt: future }),
  logout: vi.fn().mockResolvedValue(undefined),
  resubmit: vi.fn().mockResolvedValue(user),
  ...overrides,
})

const seedCache = (value: unknown) => window.localStorage.setItem(ACCOUNT_CACHE_KEY, JSON.stringify(value))

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

describe('AuthProvider', () => {
  it('starts loading and restores an authenticated session', async () => {
    const client = { session: vi.fn().mockResolvedValue({ user, expiresAt: '2099-01-01T00:00:00.000Z' }) }
    render(<AuthProvider client={client as never}><Probe /></AuthProvider>)
    expect(screen.getByTestId('kind')).toHaveTextContent('loading')
    expect(await screen.findByTestId('kind')).toHaveTextContent('authenticated')
  })

  it('keeps authenticated state when public cache serialization throws', async () => {
    const throwingUser = Object.assign(Object.create({ toJSON: () => { throw new Error('cannot serialize') } }), user) as AccountUser
    const client = fakeClient({ session: vi.fn().mockResolvedValue({ user: throwingUser, expiresAt: future }) })
    render(<AuthProvider client={client as never}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('authenticated'))
    expect(screen.getByTestId('status')).toHaveTextContent('approved')
    expect(JSON.parse(window.localStorage.getItem(ACCOUNT_CACHE_KEY) ?? '{}')).toEqual({ user, expiresAt: future })
  })

  it('restores a signed-out session and removes an old cache', async () => {
    seedCache({ user, expiresAt: future })
    const client = fakeClient({ session: vi.fn().mockResolvedValue({ user: null, expiresAt: null }) })
    render(<AuthProvider client={client as never}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('signed-out'))
    expect(window.localStorage.getItem(ACCOUNT_CACHE_KEY)).toBeNull()
  })

  it('updates and persists only the public session envelope for mutations', async () => {
    const client = fakeClient({
      register: vi.fn().mockResolvedValue({ user: { ...user, username: 'new' }, expiresAt: future }),
      login: vi.fn().mockResolvedValue({ user, expiresAt: future }),
      resubmit: vi.fn((_reason: string, _expectedUserId?: string) => Promise.resolve(rejected)),
    })
    const ui = userEvent.setup()
    render(<AuthProvider client={client as never}><Probe /></AuthProvider>)
    await screen.findByTestId('kind')
    await ui.click(screen.getByRole('button', { name: 'register' }))
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('authenticated'))
    await ui.click(screen.getByRole('button', { name: 'login' }))
    await ui.click(screen.getByRole('button', { name: 'resubmit' }))
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('rejected'))
    expect(client.resubmit).toHaveBeenCalledWith('补充理由', 'u1')
    const saved = JSON.parse(window.localStorage.getItem(ACCOUNT_CACHE_KEY) ?? '{}')
    expect(saved).toEqual({ user: rejected, expiresAt: future })
    expect(JSON.stringify(saved)).not.toContain('secret')
  })

  it('rejects a resubmit response for another identity without publishing or caching it', async () => {
    const cleanup = vi.fn()
    const other = { ...user, id: 'u2', username: '其他账户' }
    const client = fakeClient({ resubmit: vi.fn().mockResolvedValue(other) })
    let invokeResubmit!: () => Promise<AccountUser>
    const Capture = () => {
      const auth = useAuth()
      invokeResubmit = () => auth.actions.resubmit('补充理由')
      return <Probe />
    }
    render(<AuthProvider client={client as never} onSessionCleared={cleanup}><Capture /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u1'))
    await expect(invokeResubmit()).rejects.toMatchObject({ code: 'invalid_response' })
    expect(screen.getByTestId('user-id')).toHaveTextContent('u1')
    expect(JSON.parse(window.localStorage.getItem(ACCOUNT_CACHE_KEY) ?? '{}')).toEqual({ user, expiresAt: future })
    expect(cleanup).not.toHaveBeenCalled()
  })

  it('notifies cleanup exactly once when login switches identities', async () => {
    const cleanup = vi.fn()
    const newer = { ...user, id: 'u2', username: '新账户' }
    const client = fakeClient({ login: vi.fn().mockResolvedValue({ user: newer, expiresAt: future }) })
    const ui = userEvent.setup()
    render(<AuthProvider client={client as never} onSessionCleared={cleanup}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u1'))
    await ui.click(screen.getByRole('button', { name: 'login' }))
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u2'))
    expect(cleanup).toHaveBeenCalledTimes(1)
    expect(cleanup).toHaveBeenLastCalledWith('u1')
    await ui.click(screen.getByRole('button', { name: 'logout' }))
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('signed-out'))
    expect(cleanup.mock.calls).toEqual([['u1'], ['u2']])
  })

  it('notifies cleanup exactly once when refresh switches identities', async () => {
    const cleanup = vi.fn()
    const newer = { ...user, id: 'u2', username: '刷新账户' }
    const session = vi.fn()
      .mockResolvedValueOnce({ user, expiresAt: future })
      .mockResolvedValueOnce({ user: newer, expiresAt: future })
    const client = fakeClient({ session })
    const ui = userEvent.setup()
    render(<AuthProvider client={client as never} onSessionCleared={cleanup}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u1'))
    await ui.click(screen.getByRole('button', { name: 'refresh' }))
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u2'))
    expect(cleanup).toHaveBeenCalledTimes(1)
    expect(cleanup).toHaveBeenLastCalledWith('u1')
  })

  it('notifies cleanup exactly once when offline cache fallback switches identities', async () => {
    const cleanup = vi.fn()
    const newer = { ...user, id: 'u2', username: '缓存账户' }
    const session = vi.fn()
      .mockResolvedValueOnce({ user, expiresAt: future })
      .mockRejectedValueOnce(new NetworkError())
    const client = fakeClient({ session })
    const ui = userEvent.setup()
    render(<AuthProvider client={client as never} onSessionCleared={cleanup}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u1'))
    window.localStorage.setItem(ACCOUNT_CACHE_KEY, JSON.stringify({ user: newer, expiresAt: future }))
    await ui.click(screen.getByRole('button', { name: 'refresh' }))
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u2'))
    expect(screen.getByTestId('offline')).toHaveTextContent('true')
    expect(cleanup).toHaveBeenCalledTimes(1)
    expect(cleanup).toHaveBeenLastCalledWith('u1')
  })

  it('clears state and calls cleanup once after successful logout', async () => {
    const cleanup = vi.fn()
    const client = fakeClient({ logout: vi.fn((_expectedUserId?: string) => Promise.resolve(undefined)) })
    const ui = userEvent.setup()
    render(<AuthProvider client={client as never} onSessionCleared={cleanup}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('authenticated'))
    await ui.click(screen.getByRole('button', { name: 'logout' }))
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('signed-out'))
    expect(client.logout).toHaveBeenCalledWith('u1')
    expect(cleanup).toHaveBeenCalledTimes(1)
    expect(cleanup).toHaveBeenCalledWith('u1')
    expect(window.localStorage.getItem(ACCOUNT_CACHE_KEY)).toBeNull()
  })

  it('preserves authenticated state after a logout failure and allows a successful retry', async () => {
    const failure = new Error('logout offline')
    const client = fakeClient({ logout: vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce(undefined) })
    let invokeLogout!: () => Promise<void>
    const Capture = () => {
      const auth = useAuth()
      invokeLogout = auth.actions.logout
      return <Probe />
    }
    render(<AuthProvider client={client as never}><Capture /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('authenticated'))
    await act(async () => { await expect(invokeLogout()).rejects.toBe(failure) })
    expect(screen.getByTestId('kind')).toHaveTextContent('authenticated')
    expect(screen.getByTestId('user-id')).toHaveTextContent('u1')
    expect(screen.getByTestId('error')).toHaveTextContent('账号状态暂时无法确认')
    await expect(invokeLogout()).resolves.toBeUndefined()
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('signed-out'))
    expect(screen.getByTestId('error')).toBeEmptyDOMElement()
  })

  it('does not let a logout-owned auth invalidation clear the retryable session', async () => {
    let listener: ((code: 'unauthorized') => void) | undefined
    const transport = {
      request: vi.fn(),
      onAuthInvalidated: vi.fn((fn) => { listener = fn; return () => undefined }),
    }
    const request = deferred<void>()
    const client = fakeClient({ logout: vi.fn().mockReturnValue(request.promise) })
    let invokeLogout!: () => Promise<void>
    const Capture = () => {
      invokeLogout = useAuth().actions.logout
      return <Probe />
    }
    render(<AuthProvider client={client as never} transport={transport as never}><Capture /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('authenticated'))
    const logout = invokeLogout()
    await waitFor(() => expect(client.logout).toHaveBeenCalledTimes(1))
    act(() => listener?.('unauthorized'))
    await act(async () => { await Promise.resolve() })
    expect(client.session).toHaveBeenCalledTimes(1)
    request.reject(new ApiError(401, 'unauthorized', '登录已过期'))
    await act(async () => { await expect(logout).rejects.toBeInstanceOf(ApiError) })
    expect(screen.getByTestId('kind')).toHaveTextContent('authenticated')
    expect(screen.getByTestId('user-id')).toHaveTextContent('u1')
  })

  it('uses strict unexpired cache only for a TypeError network bootstrap failure', async () => {
    seedCache({ user, expiresAt: '2026-10-01T00:00:00.000Z' })
    const client = fakeClient({ session: vi.fn().mockRejectedValue(new NetworkError()) })
    render(<AuthProvider client={client as never} now={() => new Date('2026-09-28T00:00:00.000Z')}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('offline')).toHaveTextContent('true'))
  })

  it('restores strict cache when a resolved session loses connectivity while reading its body', async () => {
    seedCache({ user, expiresAt: '2026-10-01T00:00:00.000Z' })
    const bodyReadFailure = new TypeError('Failed to fetch')
    const response = {
      ok: true,
      status: 200,
      text: vi.fn().mockRejectedValue(bodyReadFailure),
      json: vi.fn().mockRejectedValue(bodyReadFailure),
    } as unknown as Response
    const transport = createApiTransport(vi.fn<typeof fetch>().mockResolvedValue(response))
    render(<AuthProvider transport={transport} now={() => new Date('2026-09-28T00:00:00.000Z')}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('offline')).toHaveTextContent('true'))
  })

  it('removes a cache with an impossible calendar expiry instead of authenticating offline', async () => {
    seedCache({ user, expiresAt: '2026-02-31T00:00:00.000Z' })
    const client = fakeClient({ session: vi.fn().mockRejectedValue(new NetworkError()) })
    render(<AuthProvider client={client as never} now={() => new Date('2026-02-01T00:00:00.000Z')}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('unavailable'))
    expect(window.localStorage.getItem(ACCOUNT_CACHE_KEY)).toBeNull()
  })

  it.each([
    ['api error', new Error('server 500')],
    ['malformed response', { user, expiresAt: 'not-a-date' }],
  ])('does not authenticate from cache after %s', async (_label, failure) => {
    seedCache({ user, expiresAt: '2026-10-01T00:00:00.000Z' })
    const client = fakeClient({ session: vi.fn().mockRejectedValue(failure instanceof Error ? failure : failure) })
    render(<AuthProvider client={client as never} now={() => new Date('2026-09-28T00:00:00.000Z')}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('unavailable'))
    expect(screen.getByTestId('offline')).toHaveTextContent('')
  })

  it('expires the authenticated session and invokes cleanup', async () => {
    vi.useFakeTimers()
    try {
      const cleanup = vi.fn()
      const now = new Date('2026-09-28T00:00:00.000Z')
      const client = fakeClient({ session: vi.fn().mockResolvedValue({ user, expiresAt: '2026-09-28T00:00:01.000Z' }) })
      render(<AuthProvider client={client as never} now={() => now} onSessionCleared={cleanup}><Probe /></AuthProvider>)
      await act(async () => { await Promise.resolve() })
      await act(async () => { await Promise.resolve() })
      expect(screen.getByTestId('kind')).toHaveTextContent('authenticated')
      await act(async () => { vi.advanceTimersByTime(1001) })
      expect(screen.getByTestId('kind')).toHaveTextContent('signed-out')
      expect(cleanup).toHaveBeenCalledWith('u1')
    } finally {
      vi.useRealTimers()
    }
  })

  it('refreshes when returning online from an offline cache', async () => {
    seedCache({ user, expiresAt: '2026-10-01T00:00:00.000Z' })
    const session = vi.fn()
      .mockRejectedValueOnce(new NetworkError())
      .mockResolvedValueOnce({ user: suspended, expiresAt: '2026-10-01T00:00:00.000Z' })
    const client = fakeClient({ session })
    render(<AuthProvider client={client as never} now={() => new Date('2026-09-28T00:00:00.000Z')}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('offline')).toHaveTextContent('true'))
    act(() => window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('suspended'))
    expect(screen.getByTestId('offline')).toHaveTextContent('false')
  })

  it('handles transport invalidation and refreshes account status', async () => {
    let listener: ((code: 'unauthorized' | 'account_not_approved') => void) | undefined
    const transport = { request: vi.fn(), onAuthInvalidated: vi.fn((fn) => { listener = fn; return () => undefined }) }
    const session = vi.fn()
      .mockResolvedValueOnce({ user, expiresAt: future })
      .mockResolvedValueOnce({ user: suspended, expiresAt: future })
      .mockResolvedValueOnce({ user: null, expiresAt: null })
    const client = fakeClient({ session })
    render(<AuthProvider client={client as never} transport={transport as never}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('approved'))
    act(() => listener?.('account_not_approved'))
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('suspended'))
    act(() => listener?.('unauthorized'))
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('signed-out'))
  })

  it('refreshes the session after an admin-forbidden transport invalidation', async () => {
    let listener: ((code: 'admin_forbidden') => void) | undefined
    const transport = { request: vi.fn(), onAuthInvalidated: vi.fn((fn) => { listener = fn; return () => undefined }) }
    const admin = { ...user, id: 'admin-1', role: 'admin' as const }
    const suspendedAdmin = { ...admin, status: 'suspended' as const, rejectionReason: '管理员已停用' }
    const session = vi.fn()
      .mockResolvedValueOnce({ user: admin, expiresAt: future })
      .mockResolvedValueOnce({ user: suspendedAdmin, expiresAt: future })
    const client = fakeClient({ session })
    render(<AuthProvider client={client as never} transport={transport as never}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('approved'))
    act(() => listener?.('admin_forbidden'))
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('suspended'))
    expect(client.session).toHaveBeenCalledTimes(2)
  })

  it('cleans the old identity on account_changed even while logout is pending', async () => {
    let listener: ((code: string) => void) | undefined
    const transport = {
      request: vi.fn(),
      onAuthInvalidated: vi.fn((fn) => { listener = fn as (code: string) => void; return () => undefined }),
    }
    const logoutRequest = deferred<void>()
    const revalidation = deferred<unknown>()
    const replacement = { ...user, id: 'u2', username: 'Cookie新账户' }
    const session = vi.fn()
      .mockResolvedValueOnce({ user, expiresAt: future })
      .mockReturnValueOnce(revalidation.promise)
    const cleanup = vi.fn()
    const client = fakeClient({ session, logout: vi.fn((_expectedUserId?: string) => logoutRequest.promise) })
    let invokeLogout!: () => Promise<void>
    const Capture = () => {
      invokeLogout = useAuth().actions.logout
      return <Probe />
    }
    render(<AuthProvider client={client as never} transport={transport as never} onSessionCleared={cleanup}><Capture /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u1'))

    const logout = invokeLogout()
    await waitFor(() => expect(client.logout).toHaveBeenCalledWith('u1'))
    act(() => listener?.('account_changed'))
    expect(cleanup).toHaveBeenCalledWith('u1')
    expect(screen.getByTestId('kind')).toHaveTextContent('loading')

    logoutRequest.resolve()
    await expect(logout).rejects.toBeInstanceOf(AuthOperationSupersededError)
    await waitFor(() => expect(client.session).toHaveBeenCalledTimes(2))
    revalidation.resolve({ user: replacement, expiresAt: future })
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u2'))
  })

  it('revalidates unauthorized events so an old account response cannot clear a newer account', async () => {
    let listener: ((code: 'unauthorized' | 'account_not_approved') => void) | undefined
    const transport = { request: vi.fn(), onAuthInvalidated: vi.fn((fn) => { listener = fn; return () => undefined }) }
    const newer = { ...user, id: 'u2', username: '新账户' }
    const session = vi.fn()
      .mockResolvedValueOnce({ user, expiresAt: future })
      .mockResolvedValueOnce({ user, expiresAt: future })
      .mockResolvedValueOnce({ user: null, expiresAt: null })
    const client = fakeClient({ session, login: vi.fn().mockResolvedValue({ user: newer, expiresAt: future }) })
    const ui = userEvent.setup()
    render(<AuthProvider client={client as never} transport={transport as never}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('approved'))
    await ui.click(screen.getByRole('button', { name: 'login' }))
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u2'))
    act(() => listener?.('unauthorized'))
    await waitFor(() => expect(client.session).toHaveBeenCalledTimes(2))
    expect(screen.getByTestId('user-id')).toHaveTextContent('u2')
    act(() => listener?.('unauthorized'))
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('signed-out'))
    expect(client.session).toHaveBeenCalledTimes(3)
  })

  it.each(['login', 'register'] as const)('ignores no-identity unauthorized events while %s is pending', async (action) => {
    let listener: ((code: 'unauthorized' | 'account_not_approved') => void) | undefined
    const transport = { request: vi.fn(), onAuthInvalidated: vi.fn((fn) => { listener = fn; return () => undefined }) }
    const request = deferred<unknown>()
    const mutation = vi.fn().mockReturnValue(request.promise)
    const client = fakeClient({
      session: vi.fn().mockResolvedValue({ user: null, expiresAt: null }),
      [action]: mutation,
    })
    const ui = userEvent.setup()
    render(<AuthProvider client={client as never} transport={transport as never}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('signed-out'))
    await ui.click(screen.getByRole('button', { name: action }))
    await waitFor(() => expect(mutation).toHaveBeenCalledTimes(1))
    act(() => listener?.('unauthorized'))
    request.resolve({ user, expiresAt: future })
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('authenticated'))
  })

  it('does not publish stale bootstrap results after a newer login and is safe to unmount', async () => {
    let resolveSession!: (value: unknown) => void
    const session = new Promise((resolve) => { resolveSession = resolve })
    const client = fakeClient({
      session: vi.fn().mockReturnValue(session),
      login: vi.fn().mockResolvedValue({ user, expiresAt: future }),
    })
    const ui = userEvent.setup()
    const view = render(<AuthProvider client={client as never}><Probe /></AuthProvider>)
    // Loading content can still call an injected action in a unit test; login
    // must supersede the in-flight bootstrap response.
    await ui.click(screen.getByRole('button', { name: 'login' }))
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('authenticated'))
    resolveSession({ user: { ...user, status: 'rejected' }, expiresAt: future })
    await act(async () => { await Promise.resolve() })
    expect(screen.getByTestId('status')).toHaveTextContent('approved')
    view.unmount()
    resolveSession({ user, expiresAt: future })
  })

  it('rejects a logout superseded by a newer mutation after local cleanup', async () => {
    const logoutRequest = deferred<void>()
    const newer = { ...user, id: 'u2', username: '新账户' }
    const client = fakeClient({
      logout: vi.fn().mockReturnValue(logoutRequest.promise),
      login: vi.fn().mockResolvedValue({ user: newer, expiresAt: future }),
    })
    let invokeLogout!: () => Promise<void>
    let invokeLogin!: () => Promise<AccountUser>
    const Capture = () => {
      const auth = useAuth()
      invokeLogout = auth.actions.logout
      invokeLogin = () => auth.actions.login({ username: 'new', password: 'secret' })
      return <Probe />
    }
    render(<AuthProvider client={client as never}><Capture /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('authenticated'))
    const stale = invokeLogout()
    await waitFor(() => expect(client.logout).toHaveBeenCalledTimes(1))
    const replacement = invokeLogin()
    logoutRequest.resolve()
    await expect(stale).rejects.toBeInstanceOf(AuthOperationSupersededError)
    await expect(replacement).resolves.toEqual(newer)
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u2'))
  })

  it('rejects a logout that settles after provider unmount', async () => {
    const logoutRequest = deferred<void>()
    const client = fakeClient({ logout: vi.fn().mockReturnValue(logoutRequest.promise) })
    let invokeLogout!: () => Promise<void>
    const Capture = () => {
      const auth = useAuth()
      invokeLogout = auth.actions.logout
      return <Probe />
    }
    const view = render(<AuthProvider client={client as never}><Capture /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('authenticated'))
    const stale = invokeLogout()
    await waitFor(() => expect(client.logout).toHaveBeenCalledTimes(1))
    view.unmount()
    logoutRequest.resolve()
    await expect(stale).rejects.toBeInstanceOf(AuthOperationSupersededError)
  })

  it('does not let a refresh triggered during logout resurrect auth or repopulate cache', async () => {
    const logoutRequest = deferred<void>()
    const session = vi.fn()
      .mockResolvedValueOnce({ user, expiresAt: future })
    const client = fakeClient({
      session,
      logout: vi.fn().mockReturnValue(logoutRequest.promise),
    })
    const ui = userEvent.setup()
    render(<AuthProvider client={client as never}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('authenticated'))

    await ui.click(screen.getByRole('button', { name: 'logout' }))
    await waitFor(() => expect(client.logout).toHaveBeenCalledTimes(1))
    await ui.click(screen.getByRole('button', { name: 'refresh' }))
    await act(async () => { await Promise.resolve() })
    expect(client.session).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('status')).toHaveTextContent('approved')

    await act(async () => { logoutRequest.resolve() })
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('signed-out'))
    expect(screen.getByTestId('kind')).toHaveTextContent('signed-out')
    expect(window.localStorage.getItem(ACCOUNT_CACHE_KEY)).toBeNull()
  })

  it('does not let a refresh started during login overwrite the newer login result', async () => {
    const loginRequest = deferred<unknown>()
    const session = vi.fn()
      .mockResolvedValueOnce({ user, expiresAt: future })
    const client = fakeClient({
      session,
      login: vi.fn().mockReturnValue(loginRequest.promise),
    })
    const ui = userEvent.setup()
    render(<AuthProvider client={client as never}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('authenticated'))

    await ui.click(screen.getByRole('button', { name: 'login' }))
    await waitFor(() => expect(client.login).toHaveBeenCalledTimes(1))
    await ui.click(screen.getByRole('button', { name: 'refresh' }))
    await act(async () => { await Promise.resolve() })
    expect(client.session).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('status')).toHaveTextContent('approved')

    loginRequest.resolve({ user, expiresAt: future })
    await act(async () => { await loginRequest.promise })
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('approved'))
    expect(screen.getByTestId('status')).toHaveTextContent('approved')
    expect(JSON.parse(window.localStorage.getItem(ACCOUNT_CACHE_KEY) ?? '{}').user.status).toBe('approved')
  })

  it('uses the latest cache after an in-flight bootstrap network failure', async () => {
    const bootstrapRequest = deferred<unknown>()
    const replacement = { ...user, id: 'u2', username: '新用户' }
    const client = fakeClient({ session: vi.fn().mockReturnValue(bootstrapRequest.promise) })
    seedCache({ user, expiresAt: '2026-10-01T00:00:00.000Z' })
    render(<AuthProvider client={client as never} now={() => new Date('2026-09-28T00:00:00.000Z')}><Probe /></AuthProvider>)
    await waitFor(() => expect(client.session).toHaveBeenCalledTimes(1))
    window.localStorage.setItem(ACCOUNT_CACHE_KEY, JSON.stringify({ user: replacement, expiresAt: '2026-10-01T00:00:00.000Z' }))
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_CACHE_KEY })))
    bootstrapRequest.reject(new NetworkError())
    await waitFor(() => expect(screen.getByTestId('offline')).toHaveTextContent('true'))
    expect(screen.getByTestId('status')).toHaveTextContent('approved')
    expect(JSON.parse(window.localStorage.getItem(ACCOUNT_CACHE_KEY) ?? '{}').user.id).toBe('u2')
  })

  it('synchronously clears the old identity before revalidating a cross-tab cache switch', async () => {
    const cleanup = vi.fn()
    const replacement = { ...user, id: 'u2', username: '跨标签账户' }
    const revalidation = deferred<unknown>()
    const session = vi.fn()
      .mockResolvedValueOnce({ user, expiresAt: future })
      .mockReturnValueOnce(revalidation.promise)
    const client = fakeClient({ session })
    render(<AuthProvider client={client as never} onSessionCleared={cleanup}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u1'))

    const cached = JSON.stringify({ user: replacement, expiresAt: future })
    window.localStorage.setItem(ACCOUNT_CACHE_KEY, cached)
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_CACHE_KEY, newValue: cached })))

    expect(cleanup).toHaveBeenCalledTimes(1)
    expect(cleanup).toHaveBeenCalledWith('u1')
    expect(screen.getByTestId('kind')).toHaveTextContent('loading')
    expect(screen.getByTestId('user-id')).toBeEmptyDOMElement()
    await waitFor(() => expect(client.session).toHaveBeenCalledTimes(2))

    revalidation.resolve({ user: replacement, expiresAt: future })
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u2'))
  })

  it('ignores an in-flight old bootstrap response after a cross-tab identity switch', async () => {
    const oldBootstrap = deferred<unknown>()
    const replacementBootstrap = deferred<unknown>()
    const replacement = { ...user, id: 'u2', username: '最新账户' }
    const session = vi.fn()
      .mockReturnValueOnce(oldBootstrap.promise)
      .mockReturnValueOnce(replacementBootstrap.promise)
    const client = fakeClient({ session })
    render(<AuthProvider client={client as never}><Probe /></AuthProvider>)
    await waitFor(() => expect(client.session).toHaveBeenCalledTimes(1))

    const cached = JSON.stringify({ user: replacement, expiresAt: future })
    window.localStorage.setItem(ACCOUNT_CACHE_KEY, cached)
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_CACHE_KEY, newValue: cached })))
    oldBootstrap.resolve({ user, expiresAt: future })
    await act(async () => { await Promise.resolve() })

    expect(screen.getByTestId('kind')).toHaveTextContent('loading')
    expect(screen.getByTestId('user-id')).toBeEmptyDOMElement()
    expect(JSON.parse(window.localStorage.getItem(ACCOUNT_CACHE_KEY) ?? '{}').user.id).toBe('u2')
    await waitFor(() => expect(client.session).toHaveBeenCalledTimes(2))

    replacementBootstrap.resolve({ user: replacement, expiresAt: future })
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u2'))
  })

  it('invalidates each newer cache identity while an external revalidation is queued', async () => {
    const oldBootstrap = deferred<unknown>()
    const staleReplacement = deferred<unknown>()
    const latestReplacement = deferred<unknown>()
    const userB = { ...user, id: 'u2', username: '待审核账户' }
    const userC = { ...user, id: 'u3', username: '最终账户' }
    const session = vi.fn()
      .mockReturnValueOnce(oldBootstrap.promise)
      .mockReturnValueOnce(staleReplacement.promise)
      .mockReturnValueOnce(latestReplacement.promise)
    const client = fakeClient({ session })
    render(<AuthProvider client={client as never}><Probe /></AuthProvider>)
    await waitFor(() => expect(client.session).toHaveBeenCalledTimes(1))

    const cacheB = JSON.stringify({ user: userB, expiresAt: future })
    window.localStorage.setItem(ACCOUNT_CACHE_KEY, cacheB)
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_CACHE_KEY, newValue: cacheB })))
    oldBootstrap.resolve({ user, expiresAt: future })
    await waitFor(() => expect(client.session).toHaveBeenCalledTimes(2))

    const cacheC = JSON.stringify({ user: userC, expiresAt: future })
    window.localStorage.setItem(ACCOUNT_CACHE_KEY, cacheC)
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_CACHE_KEY, newValue: cacheC })))

    staleReplacement.resolve({ user: userB, expiresAt: future })
    await act(async () => { await Promise.resolve() })
    expect(screen.getByTestId('kind')).toHaveTextContent('loading')
    expect(JSON.parse(window.localStorage.getItem(ACCOUNT_CACHE_KEY) ?? '{}').user.id).toBe('u3')
    await waitFor(() => expect(client.session).toHaveBeenCalledTimes(3))

    latestReplacement.resolve({ user: userC, expiresAt: future })
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u3'))
  })

  it('does not revalidate or clear when another tab rewrites the same account cache', async () => {
    const cleanup = vi.fn()
    const client = fakeClient()
    render(<AuthProvider client={client as never} onSessionCleared={cleanup}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u1'))
    const cached = JSON.stringify({ user, expiresAt: future })
    window.localStorage.setItem(ACCOUNT_CACHE_KEY, cached)

    act(() => window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_CACHE_KEY, newValue: cached })))
    await act(async () => { await Promise.resolve() })

    expect(client.session).toHaveBeenCalledTimes(1)
    expect(cleanup).not.toHaveBeenCalled()
    expect(screen.getByTestId('user-id')).toHaveTextContent('u1')
  })

  it('does not retain the old identity when a cross-tab switch cannot be revalidated', async () => {
    const cleanup = vi.fn()
    const replacement = { ...user, id: 'u2', username: '未知账户' }
    const session = vi.fn()
      .mockResolvedValueOnce({ user, expiresAt: future })
      .mockRejectedValueOnce(new NetworkError())
    const client = fakeClient({ session })
    render(<AuthProvider client={client as never} onSessionCleared={cleanup}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u1'))

    const cached = JSON.stringify({ user: replacement, expiresAt: future })
    window.localStorage.setItem(ACCOUNT_CACHE_KEY, cached)
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_CACHE_KEY, newValue: cached })))

    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u2'))
    expect(screen.getByTestId('offline')).toHaveTextContent('true')
    expect(screen.getByTestId('user-id')).not.toHaveTextContent('u1')
    expect(cleanup).toHaveBeenCalledWith('u1')
  })

  it('revalidates once when the browser regains focus and visibility', async () => {
    const revalidation = deferred<unknown>()
    const session = vi.fn()
      .mockResolvedValueOnce({ user, expiresAt: future })
      .mockReturnValueOnce(revalidation.promise)
    const client = fakeClient({ session })
    render(<AuthProvider client={client as never}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u1'))

    act(() => {
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => expect(client.session).toHaveBeenCalledTimes(2))
    revalidation.resolve({ user, expiresAt: future })
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('u1'))
    expect(client.session).toHaveBeenCalledTimes(2)
  })

  it('does not restore a cache for a decoder TypeError', async () => {
    seedCache({ user, expiresAt: '2026-10-01T00:00:00.000Z' })
    const client = fakeClient({ session: vi.fn().mockRejectedValue(new TypeError('decoder bug')) })
    render(<AuthProvider client={client as never} now={() => new Date('2026-09-28T00:00:00.000Z')}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('unavailable'))
    expect(screen.getByTestId('offline')).toHaveTextContent('')
  })

  it('marks a successful resubmit online after an offline restore', async () => {
    seedCache({ user, expiresAt: '2026-10-01T00:00:00.000Z' })
    const client = fakeClient({
      session: vi.fn().mockRejectedValue(new NetworkError()),
      resubmit: vi.fn().mockResolvedValue(rejected),
    })
    const ui = userEvent.setup()
    render(<AuthProvider client={client as never} now={() => new Date('2026-09-28T00:00:00.000Z')}><Probe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('offline')).toHaveTextContent('true'))
    await ui.click(screen.getByRole('button', { name: 'resubmit' }))
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('rejected'))
    expect(screen.getByTestId('offline')).toHaveTextContent('false')
  })

  it('clears a previous resubmit error when expiry signs the account out', async () => {
    vi.useFakeTimers()
    try {
      const now = new Date('2026-09-28T00:00:00.000Z')
      const failure = new ApiError(422, 'resubmit_failed', '申请暂时无法提交')
      const client = fakeClient({
        session: vi.fn().mockResolvedValue({ user: rejected, expiresAt: '2026-09-28T00:00:01.000Z' }),
        resubmit: vi.fn().mockRejectedValue(failure),
      })
      let invokeResubmit!: () => Promise<AccountUser>
      const Capture = () => {
        const auth = useAuth()
        invokeResubmit = () => auth.actions.resubmit('补充理由')
        return <Probe />
      }
      render(<AuthProvider client={client as never} now={() => now}><Capture /></AuthProvider>)
      await act(async () => { await Promise.resolve() })
      await act(async () => { await Promise.resolve() })
      expect(screen.getByTestId('kind')).toHaveTextContent('authenticated')

      await act(async () => { await expect(invokeResubmit()).rejects.toBe(failure) })
      expect(screen.getByTestId('error')).toHaveTextContent('申请暂时无法提交')

      await act(async () => { vi.advanceTimersByTime(1001) })
      expect(screen.getByTestId('kind')).toHaveTextContent('signed-out')
      expect(screen.getByTestId('error')).toBeEmptyDOMElement()
    } finally {
      vi.useRealTimers()
    }
  })

  it('rejects superseded and unmounted mutation promises with a dedicated cancellation error', async () => {
    const first = deferred<unknown>()
    const client = fakeClient({
      register: vi.fn().mockReturnValue(first.promise),
      login: vi.fn().mockResolvedValue({ user, expiresAt: future }),
    })
    let invokeRegister!: () => Promise<AccountUser>
    const Capture = () => {
      const auth = useAuth()
      invokeRegister = () => auth.actions.register({ username: 'new', password: 'secret', confirmPassword: 'secret', reason: '申请' })
      return <Probe />
    }
    const ui = userEvent.setup()
    const view = render(<AuthProvider client={client as never}><Capture /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('kind')).toHaveTextContent('authenticated'))
    const stale = invokeRegister()
    await ui.click(screen.getByRole('button', { name: 'login' }))
    first.resolve({ user, expiresAt: future })
    await expect(stale).rejects.toBeInstanceOf(AuthOperationSupersededError)
    const unmounted = invokeRegister()
    view.unmount()
    first.resolve({ user, expiresAt: future })
    await expect(unmounted).rejects.toBeInstanceOf(AuthOperationSupersededError)
  })
})
