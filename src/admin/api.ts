import { ApiError, type ApiTransport } from '../api/client'
import {
  isAdminActionEnvelope,
  isAdminDetailEnvelope,
  isAdminListEnvelope,
  type AdminApi,
  type AdminDetail,
  type AdminStatus,
  type AdminUser,
} from './types'

export type { AdminApi } from './types'

const invalidResponse = (): ApiError => new ApiError(200, 'invalid_response', '服务器返回的数据无效')

const jsonInit = (body: Record<string, string>): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

const readList = (value: unknown): readonly AdminUser[] => {
  if (!isAdminListEnvelope(value)) throw invalidResponse()
  return value.users
}

const readDetail = (value: unknown, expectedUserId: string): AdminDetail => {
  if (!isAdminDetailEnvelope(value)
    || value.user.id !== expectedUserId
    || value.audit.some((entry) => entry.targetUserId !== expectedUserId)) throw invalidResponse()
  return value
}

const readAction = (value: unknown, expectedUserId: string): AdminUser => {
  if (!isAdminActionEnvelope(value) || value.user.id !== expectedUserId) throw invalidResponse()
  return value.user
}

const pathForUser = (userId: string, action?: 'approve' | 'reject' | 'suspend' | 'restore'): string => {
  const base = `/api/admin/users/${encodeURIComponent(userId)}`
  return action === undefined ? base : `${base}/${action}`
}

export const createAdminApi = (transport: ApiTransport): AdminApi => ({
  async list(status) {
    const path = status === undefined ? '/api/admin/users' : `/api/admin/users?status=${encodeURIComponent(status)}`
    return readList(await transport.request<unknown>(path))
  },
  async detail(userId) {
    return readDetail(await transport.request<unknown>(pathForUser(userId)), userId)
  },
  async approve(userId) {
    return readAction(await transport.request<unknown>(pathForUser(userId, 'approve'), { method: 'POST' }), userId)
  },
  async reject(userId, reason) {
    return readAction(await transport.request<unknown>(pathForUser(userId, 'reject'), jsonInit({ reason })), userId)
  },
  async suspend(userId, reason) {
    return readAction(await transport.request<unknown>(pathForUser(userId, 'suspend'), jsonInit({ reason })), userId)
  },
  async restore(userId) {
    return readAction(await transport.request<unknown>(pathForUser(userId, 'restore'), { method: 'POST' }), userId)
  },
})
