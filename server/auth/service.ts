import { randomUUID } from 'node:crypto'
import type { SqlBuddyDatabase } from '../db/database'
import type { AuditRepository } from '../db/audit'
import type { SessionRepository } from '../db/sessions'
import type { UserRepository } from '../db/users'
import type { UserRole, UserStatus } from '../db/types'
import { normalizeUsername } from './username'
import { hashPassword, validatePassword, verifyPassword, type StoredPassword } from './password'
import { createSessionMaterial, hashSessionToken } from './session'

export interface PublicUser {
  readonly id: string
  readonly username: string
  readonly role: UserRole
  readonly status: UserStatus
  readonly applicationReason: string
  readonly rejectionReason: string | null
}

export interface AuthService {
  register(input: { username: string; password: string; confirmPassword: string; reason: string }): Promise<{ user: PublicUser; token: string; expiresAt: string }>
  login(input: { username: string; password: string }): Promise<{ user: PublicUser; token: string; expiresAt: string }>
  authenticate(token: string | null): { readonly user: PublicUser; readonly expiresAt: string } | null
  logout(token: string | null): void
  resubmit(userId: string, reason: string): PublicUser
}

export type AuthErrorCode =
  | 'invalid_input'
  | 'invalid_username'
  | 'invalid_password'
  | 'password_mismatch'
  | 'invalid_application_reason'
  | 'username_taken'
  | 'invalid_credentials'
  | 'user_not_found'
  | 'application_not_rejected'
  | 'internal_error'

const messages: Record<AuthErrorCode, string> = {
  invalid_input: '请求参数不正确',
  invalid_username: '用户名格式不正确',
  invalid_password: '密码格式不正确',
  password_mismatch: '两次输入的密码不一致',
  invalid_application_reason: '申请理由需为 1 到 500 个字符',
  username_taken: '用户名已存在',
  invalid_credentials: '用户名或密码错误',
  user_not_found: '用户不存在',
  application_not_rejected: '当前申请状态不能重新提交',
  internal_error: '服务器暂时不可用',
}

export class AuthDomainError extends Error {
  readonly code: AuthErrorCode

  constructor(code: AuthErrorCode, message = messages[code]) {
    super(message)
    this.name = 'AuthDomainError'
    this.code = code
  }
}

export const isAuthDomainError = (error: unknown): error is AuthDomainError => error instanceof AuthDomainError

export interface AuthClock {
  now(): Date
}

export type AuthClockDependency = AuthClock | (() => Date)

export interface AuthServiceDependencies {
  readonly database: SqlBuddyDatabase
  readonly users: UserRepository
  readonly sessions: SessionRepository
  readonly audit: AuditRepository
  readonly clock: AuthClockDependency
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
)

const readNow = (clock: AuthClockDependency): Date => {
  const value = typeof clock === 'function' ? clock() : clock.now()
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) throw new AuthDomainError('internal_error')
  return value
}

const publicUser = (user: {
  readonly id: string
  readonly usernameDisplay: string
  readonly role: UserRole
  readonly status: UserStatus
  readonly applicationReason: string
  readonly rejectionReason: string | null
}): PublicUser => ({
  id: user.id,
  username: user.usernameDisplay,
  role: user.role,
  status: user.status,
  applicationReason: user.applicationReason,
  rejectionReason: user.rejectionReason,
})

const validateReason = (value: unknown): string => {
  if (typeof value !== 'string') throw new AuthDomainError('invalid_application_reason')
  const reason = value.trim()
  const length = Array.from(reason).length
  if (length < 1 || length > 500) throw new AuthDomainError('invalid_application_reason')
  return reason
}

const validateRegisterInput = (input: unknown): {
  readonly display: string
  readonly key: string
  readonly password: string
  readonly reason: string
} => {
  if (!isRecord(input)) throw new AuthDomainError('invalid_input')

  let normalized: { readonly display: string; readonly key: string }
  try {
    normalized = normalizeUsername(input.username as string)
  } catch {
    throw new AuthDomainError('invalid_username')
  }

  if (typeof input.password !== 'string') throw new AuthDomainError('invalid_password')
  try {
    validatePassword(input.password)
  } catch {
    throw new AuthDomainError('invalid_password')
  }

  if (typeof input.confirmPassword !== 'string') throw new AuthDomainError('invalid_password')
  if (input.password !== input.confirmPassword) throw new AuthDomainError('password_mismatch')

  return {
    ...normalized,
    password: input.password,
    reason: validateReason(input.reason),
  }
}

const withTransaction = <T>(database: SqlBuddyDatabase, operation: () => T): T => {
  database.exec('BEGIN IMMEDIATE')
  try {
    const value = operation()
    database.exec('COMMIT')
    return value
  } catch (error) {
    if (database.isTransaction) database.exec('ROLLBACK')
    throw error
  }
}

const dummyPassword: StoredPassword = {
  salt: Buffer.alloc(16).toString('base64url'),
  hash: Buffer.alloc(64).toString('base64url'),
}

const invalidCredentials = (): AuthDomainError => new AuthDomainError('invalid_credentials')

const validSessionToken = (token: unknown): token is string => (
  typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token)
)

export const createAuthService = (dependencies: AuthServiceDependencies): AuthService => {
  const { database, users, sessions, audit, clock } = dependencies

  const register = async (input: { username: string; password: string; confirmPassword: string; reason: string }) => {
    const validated = validateRegisterInput(input)
    if (users.findByUsernameKey(validated.key) !== null) throw new AuthDomainError('username_taken')

    let storedPassword: StoredPassword
    try {
      storedPassword = await hashPassword(validated.password)
    } catch {
      throw new AuthDomainError('internal_error')
    }

    const now = readNow(clock)
    const nowIso = now.toISOString()
    const userId = randomUUID()
    const material = createSessionMaterial(now)

    try {
      return withTransaction(database, () => {
        users.insert({
          id: userId,
          usernameDisplay: validated.display,
          usernameKey: validated.key,
          passwordSalt: storedPassword.salt,
          passwordHash: storedPassword.hash,
          role: 'learner',
          status: 'pending',
          applicationReason: validated.reason,
          now: nowIso,
        })
        audit.append({
          id: randomUUID(),
          actorUserId: userId,
          targetUserId: userId,
          action: 'applied',
          reason: validated.reason,
          createdAt: nowIso,
        })
        sessions.insert({
          id: material.id,
          userId,
          tokenHash: material.tokenHash,
          createdAt: material.createdAt,
          expiresAt: material.expiresAt,
        })

        const user = users.findById(userId)
        if (user === null) throw new AuthDomainError('internal_error')
        return { user: publicUser(user), token: material.token, expiresAt: material.expiresAt }
      })
    } catch (error) {
      if (isAuthDomainError(error)) throw error
      try {
        if (users.findByUsernameKey(validated.key) !== null) throw new AuthDomainError('username_taken')
      } catch (lookupError) {
        if (isAuthDomainError(lookupError)) throw lookupError
      }
      throw new AuthDomainError('internal_error')
    }
  }

  const login = async (input: { username: string; password: string }) => {
    const value: Record<string, unknown> = isRecord(input) ? input : {}
    const username = typeof value.username === 'string' ? value.username : ''
    const password = typeof value.password === 'string' ? value.password : ''

    let normalized: { readonly display: string; readonly key: string } | null = null
    try {
      normalized = normalizeUsername(username)
    } catch {
      await verifyPassword(password, dummyPassword)
      throw invalidCredentials()
    }

    const user = users.findByUsernameKey(normalized.key)
    const passwordMatches = await verifyPassword(password, user === null
      ? dummyPassword
      : { salt: user.passwordSalt, hash: user.passwordHash })
    if (!passwordMatches || user === null) throw invalidCredentials()

    const material = createSessionMaterial(readNow(clock))
    try {
      withTransaction(database, () => {
        sessions.insert({
          id: material.id,
          userId: user.id,
          tokenHash: material.tokenHash,
          createdAt: material.createdAt,
          expiresAt: material.expiresAt,
        })
      })
    } catch {
      throw new AuthDomainError('internal_error')
    }
    return { user: publicUser(user), token: material.token, expiresAt: material.expiresAt }
  }

  const authenticate = (token: string | null): { readonly user: PublicUser; readonly expiresAt: string } | null => {
    if (!validSessionToken(token)) return null
    const session = sessions.findActiveByTokenHash(hashSessionToken(token), readNow(clock).toISOString())
    if (session === null) return null
    const user = users.findById(session.userId)
    if (user === null) return null
    return { user: publicUser(user), expiresAt: session.expiresAt }
  }

  const logout = (token: string | null): void => {
    if (!validSessionToken(token)) return
    const session = sessions.findActiveByTokenHash(hashSessionToken(token), readNow(clock).toISOString())
    if (session !== null) sessions.revoke(session.id, readNow(clock).toISOString())
  }

  const resubmit = (userId: string, reason: string): PublicUser => {
    if (typeof userId !== 'string' || userId.trim() === '') throw new AuthDomainError('user_not_found')
    const current = users.findById(userId)
    if (current === null) throw new AuthDomainError('user_not_found')
    if (current.status !== 'rejected') throw new AuthDomainError('application_not_rejected')
    const validatedReason = validateReason(reason)

    const nowIso = readNow(clock).toISOString()
    try {
      withTransaction(database, () => {
        if (!users.updateApplication(userId, validatedReason, nowIso)) {
          throw new AuthDomainError('application_not_rejected')
        }
        audit.append({
          id: randomUUID(),
          actorUserId: userId,
          targetUserId: userId,
          action: 'resubmitted',
          reason: validatedReason,
          createdAt: nowIso,
        })
      })
    } catch (error) {
      if (isAuthDomainError(error)) throw error
      throw new AuthDomainError('internal_error')
    }

    const user = users.findById(userId)
    if (user === null) throw new AuthDomainError('internal_error')
    return publicUser(user)
  }

  return { register, login, authenticate, logout, resubmit }
}

export const buildAuthService = createAuthService
