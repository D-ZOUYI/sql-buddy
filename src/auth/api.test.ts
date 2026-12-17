import { describe, expect, it, vi } from 'vitest'
import { createAuthApi } from './api'
import type { AccountUser } from './types'

const user: AccountUser = { id: 'u1', username: 'SQL学员', role: 'learner', status: 'approved', applicationReason: '学习', rejectionReason: null }

describe('auth api', () => {
  it('binds account mutations to the identity captured by the caller', async () => {
    const request = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ user })
    const api = createAuthApi({ request, onAuthInvalidated: () => () => undefined })
    await api.logout('u1')
    await api.resubmit('新理由', 'u1')
    expect(new Headers(request.mock.calls[0]?.[1]?.headers).get('x-sql-buddy-user')).toBe('u1')
    expect(new Headers(request.mock.calls[1]?.[1]?.headers).get('x-sql-buddy-user')).toBe('u1')
    expect(new Headers(request.mock.calls[1]?.[1]?.headers).get('content-type')).toBe('application/json')
  })

  it('uses exact endpoint methods and JSON bodies while validating envelopes', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ user, expiresAt: '2026-10-01T00:00:00.000Z' })
      .mockResolvedValueOnce({ user, expiresAt: '2026-10-01T00:00:00.000Z' })
      .mockResolvedValueOnce({ user })
      .mockResolvedValueOnce(null)
    const api = createAuthApi({ request } as never)
    await expect(api.register({ username: 'SQL学员', password: 'password', confirmPassword: 'password', reason: '学习' })).resolves.toEqual({ user, expiresAt: '2026-10-01T00:00:00.000Z' })
    await api.login({ username: 'SQL学员', password: 'password' })
    await api.resubmit('新理由')
    await api.logout()
    expect(request).toHaveBeenNthCalledWith(1, '/api/auth/register', expect.objectContaining({ method: 'POST', body: JSON.stringify({ username: 'SQL学员', password: 'password', confirmPassword: 'password', reason: '学习' }) }))
    expect(request).toHaveBeenNthCalledWith(2, '/api/auth/login', expect.objectContaining({ method: 'POST', body: JSON.stringify({ username: 'SQL学员', password: 'password' }) }))
    expect(request).toHaveBeenNthCalledWith(3, '/api/auth/application', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ reason: '新理由' }) }))
    expect(request).toHaveBeenNthCalledWith(4, '/api/auth/logout', expect.objectContaining({ method: 'POST' }))
  })

  it('rejects an ISO-shaped expiry with an impossible calendar date', async () => {
    const request = vi.fn().mockResolvedValue({ user, expiresAt: '2026-02-31T00:00:00.000Z' })
    const api = createAuthApi({ request } as never)
    await expect(api.login({ username: 'SQL学员', password: 'password' })).rejects.toMatchObject({ code: 'invalid_response' })
  })
})
