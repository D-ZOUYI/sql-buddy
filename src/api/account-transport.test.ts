import { describe, expect, it, vi } from 'vitest'
import { createApiTransport } from './client'
import { createAccountTransport } from './account-transport'

describe('account-bound transport', () => {
  it('binds every request to the captured account and preserves other headers', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response('{}'))
    const shared = createApiTransport(fetcher)
    const oldAccount = createAccountTransport(shared, 'user-a')
    const newAccount = createAccountTransport(shared, 'user-b')
    await newAccount.request('/api/progress')
    await oldAccount.request('/api/progress', {
      method: 'PUT', headers: { 'content-type': 'application/json', 'x-sql-buddy-user': 'user-b' },
    })
    const first = new Headers(fetcher.mock.calls[0]?.[1]?.headers)
    const second = new Headers(fetcher.mock.calls[1]?.[1]?.headers)
    expect(first.get('x-sql-buddy-user')).toBe('user-b')
    expect(second.get('x-sql-buddy-user')).toBe('user-a')
    expect(second.get('content-type')).toBe('application/json')
  })

  it('shares auth invalidation subscriptions and unsubscribe behavior', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(JSON.stringify({
      error: { code: 'unauthenticated', message: '请先登录' },
    }), { status: 401 }))
    const shared = createApiTransport(fetcher)
    const scoped = createAccountTransport(shared, 'user-a')
    const listener = vi.fn()
    const unsubscribe = scoped.onAuthInvalidated(listener)
    await expect(scoped.request('/api/progress')).rejects.toMatchObject({ status: 401 })
    expect(listener).toHaveBeenCalledWith('unauthorized')
    unsubscribe()
    await expect(scoped.request('/api/progress')).rejects.toMatchObject({ status: 401 })
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
