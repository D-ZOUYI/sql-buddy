import { describe, expect, it, vi } from 'vitest'
import { ApiError, type ApiTransport } from '../api/client'
import { createAdminApi } from './api'
import type { AdminUser } from './types'

const user: AdminUser = {
  id: 'u1', username: '申请人', role: 'learner', status: 'pending', applicationReason: '学习 SQL', rejectionReason: null,
  createdAt: '2026-09-28T08:00:00.000Z', applicationSubmittedAt: '2026-09-28T08:00:00.000Z', statusUpdatedAt: '2026-09-28T08:00:00.000Z',
}
const transportFor = (value: unknown) => ({
  request: vi.fn().mockResolvedValue(value),
  onAuthInvalidated: vi.fn(() => () => undefined),
}) as unknown as ApiTransport

describe('admin API', () => {
  it('uses the server list envelope and encodes a status filter', async () => {
    const transport = transportFor({ users: [user] })
    const api = createAdminApi(transport)

    await expect(api.list('pending')).resolves.toEqual([user])
    expect(transport.request).toHaveBeenCalledWith('/api/admin/users?status=pending')
  })

  it('uses exact action envelopes and sends required reasons as JSON', async () => {
    const approved = { ...user, status: 'approved' as const }
    const transport = transportFor({ user: approved })
    const api = createAdminApi(transport)

    await expect(api.reject('u/1', '资料不足')).resolves.toEqual(approved)
    expect(transport.request).toHaveBeenCalledWith('/api/admin/users/u%2F1/reject', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason: '资料不足' }),
    })
  })

  it('rejects malformed list, detail and action responses with an API error', async () => {
    const transport = transportFor({ users: [{ ...user, unexpected: true }] })
    const api = createAdminApi(transport)

    await expect(api.list()).rejects.toMatchObject({ code: 'invalid_response', status: 200 } satisfies Partial<ApiError>)
    transport.request = vi.fn().mockResolvedValue({ user: user })
    await expect(api.detail('u1')).rejects.toMatchObject({ code: 'invalid_response', status: 200 } satisfies Partial<ApiError>)
    transport.request = vi.fn().mockResolvedValue({ user: { ...user, unexpected: true } })
    await expect(api.approve('u1')).rejects.toMatchObject({ code: 'invalid_response', status: 200 } satisfies Partial<ApiError>)
  })
})
