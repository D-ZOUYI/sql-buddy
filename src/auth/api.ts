import { ApiError, type ApiTransport } from '../api/client'
import { createAccountTransport } from '../api/account-transport'
import {
  isAccountUser,
  isIsoExpiry,
  isSessionEnvelope,
  type AccountUser,
  type SessionEnvelope,
} from './types'

export interface RegisterInput {
  readonly username: string
  readonly password: string
  readonly confirmPassword: string
  readonly reason: string
}

export interface LoginInput {
  readonly username: string
  readonly password: string
}

export interface AuthSessionResult extends SessionEnvelope {
  readonly user: AccountUser
  readonly expiresAt: string
}

export interface AuthApi {
  session(): Promise<SessionEnvelope>
  register(input: RegisterInput): Promise<AuthSessionResult>
  login(input: LoginInput): Promise<AuthSessionResult>
  logout(expectedUserId?: string): Promise<void>
  resubmit(reason: string, expectedUserId?: string): Promise<AccountUser>
}

const jsonInit = (method: 'POST' | 'PATCH', body: Record<string, string>): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

const invalidResponse = (): ApiError => new ApiError(200, 'invalid_response', '服务器返回的数据无效')

const readSession = (value: unknown): SessionEnvelope => {
  if (!isSessionEnvelope(value)) throw invalidResponse()
  return value
}

const readAuthenticatedSession = (value: unknown): AuthSessionResult => {
  const session = readSession(value)
  if (session.user === null || session.expiresAt === null || !isIsoExpiry(session.expiresAt)) throw invalidResponse()
  return session as AuthSessionResult
}

const readUserEnvelope = (value: unknown): AccountUser => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalidResponse()
  const record = value as Record<string, unknown>
  if (Object.keys(record).length !== 1 || !isAccountUser(record.user)) throw invalidResponse()
  return record.user
}

export const createAuthApi = (transport: ApiTransport): AuthApi => ({
  async session() {
    return readSession(await transport.request<unknown>('/api/auth/session'))
  },
  async register(input) {
    const result = await transport.request<unknown>('/api/auth/register', jsonInit('POST', {
      username: input.username,
      password: input.password,
      confirmPassword: input.confirmPassword,
      reason: input.reason,
    }))
    return readAuthenticatedSession(result)
  },
  async login(input) {
    const result = await transport.request<unknown>('/api/auth/login', jsonInit('POST', {
      username: input.username,
      password: input.password,
    }))
    return readAuthenticatedSession(result)
  },
  async logout(expectedUserId) {
    const scoped = expectedUserId === undefined ? transport : createAccountTransport(transport, expectedUserId)
    const result = await scoped.request<unknown>('/api/auth/logout', { method: 'POST' })
    if (result !== null) throw invalidResponse()
  },
  async resubmit(reason, expectedUserId) {
    const scoped = expectedUserId === undefined ? transport : createAccountTransport(transport, expectedUserId)
    return readUserEnvelope(await scoped.request<unknown>('/api/auth/application', jsonInit('PATCH', { reason })))
  },
})
