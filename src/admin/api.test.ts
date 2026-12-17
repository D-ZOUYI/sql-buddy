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
    const approved = { ...user, id: 'u/1', status: 'approved' as const }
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

  it('calls detail, approve, suspend and restore on their exact routes and bodies', async () => {
    const approved = { ...user, id: 'u/1', status: 'approved' as const, rejectionReason: null }
    const suspended = { ...approved, status: 'suspended' as const, rejectionReason: '核查' }
    const transport = transportFor({ user: approved, audit: [] })
    transport.request = vi.fn()
      .mockResolvedValueOnce({ user: approved, audit: [] })
      .mockResolvedValueOnce({ user: approved })
      .mockResolvedValueOnce({ user: suspended })
      .mockResolvedValueOnce({ user: approved })
    const api = createAdminApi(transport)

    await api.detail('u/1')
    await api.approve('u/1')
    await api.suspend('u/1', '核查')
    await api.restore('u/1')

    expect(transport.request).toHaveBeenNthCalledWith(1, '/api/admin/users/u%2F1')
    expect(transport.request).toHaveBeenNthCalledWith(2, '/api/admin/users/u%2F1/approve', { method: 'POST' })
    expect(transport.request).toHaveBeenNthCalledWith(3, '/api/admin/users/u%2F1/suspend', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reason: '核查' }),
    })
    expect(transport.request).toHaveBeenNthCalledWith(4, '/api/admin/users/u%2F1/restore', { method: 'POST' })
  })

  it('rejects valid envelopes whose user id differs from the requested id', async () => {
    const mismatched = { ...user, id: 'other-user' }
    const transport = transportFor({ user: mismatched, audit: [] })
    const api = createAdminApi(transport)
    const expectedError = { code: 'invalid_response', status: 200 } satisfies Partial<ApiError>

    await expect(api.detail('u1')).rejects.toMatchObject(expectedError)

    for (const action of ['approve', 'reject', 'suspend', 'restore'] as const) {
      transport.request = vi.fn().mockResolvedValue({ user: mismatched })
      const promise = action === 'approve'
        ? api.approve('u1')
        : action === 'reject'
          ? api.reject('u1', '资料不足')
          : action === 'suspend'
            ? api.suspend('u1', '暂停核查')
            : api.restore('u1')
      await expect(promise).rejects.toMatchObject(expectedError)
    }
  })

  it('rejects detail audit records addressed to another user', async () => {
    const transport = transportFor({
      user,
      audit: [{
        id: 'audit-1', actorUserId: 'admin-1', targetUserId: 'other-user', action: 'applied', reason: null, createdAt: user.createdAt,
      }],
    })
    const api = createAdminApi(transport)

    await expect(api.detail('u1')).rejects.toMatchObject({ code: 'invalid_response', status: 200 } satisfies Partial<ApiError>)
  })
})
