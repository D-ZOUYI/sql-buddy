import { randomUUID } from 'node:crypto'
import type { PublicUser } from '../auth/service.js'
import type { AuthClockDependency } from '../auth/service.js'
import type { SqlBuddyDatabase } from '../db/database.js'
import type { AuditRepository } from '../db/audit.js'
import type { UserRepository } from '../db/users.js'
import type { AuditAction, AuditRecord, UserRecord, UserStatus } from '../db/types.js'
import { isUserStatus } from '../db/types.js'

export interface AdminUser extends PublicUser {
  readonly createdAt: string
  readonly applicationSubmittedAt: string
  readonly statusUpdatedAt: string
}

export interface AdminService {
  list(status?: UserStatus): readonly AdminUser[]
  detail(userId: string): { readonly user: AdminUser; readonly audit: readonly AuditRecord[] }
  approve(actorId: string, userId: string): AdminUser
  reject(actorId: string, userId: string, reason: string): AdminUser
  suspend(actorId: string, userId: string, reason: string): AdminUser
  restore(actorId: string, userId: string): AdminUser
}

export interface AdminServiceDependencies {
  readonly database: SqlBuddyDatabase
  readonly users: UserRepository
  readonly audit: AuditRepository
  readonly clock: AuthClockDependency
}

export type AdminErrorCode =
  | 'admin_forbidden'
  | 'user_not_found'
  | 'invalid_status_transition'
  | 'reason_required'
  | 'invalid_reason'
  | 'invalid_status'
  | 'internal_error'

const messages: Record<AdminErrorCode, string> = {
  admin_forbidden: 'admin_forbidden',
  user_not_found: 'user_not_found',
  invalid_status_transition: 'invalid_status_transition',
  reason_required: 'reason_required',
  invalid_reason: 'invalid_reason',
  invalid_status: 'invalid_status',
  internal_error: 'internal_error',
}

export class AdminDomainError extends Error {
  readonly code: AdminErrorCode

  constructor(code: AdminErrorCode, message = messages[code]) {
    super(message)
    this.name = 'AdminDomainError'
    this.code = code
  }
}

export const isAdminDomainError = (error: unknown): error is AdminDomainError => error instanceof AdminDomainError

const publicUser = (user: UserRecord): PublicUser => ({
  id: user.id,
  username: user.usernameDisplay,
  role: user.role,
  status: user.status,
  applicationReason: user.applicationReason,
  rejectionReason: user.rejectionReason,
})

const adminUser = (user: UserRecord): AdminUser => ({
  ...publicUser(user),
  createdAt: user.createdAt,
  applicationSubmittedAt: user.applicationSubmittedAt,
  statusUpdatedAt: user.statusUpdatedAt,
})

const readNow = (clock: AuthClockDependency): Date => {
  const value = typeof clock === 'function' ? clock() : clock.now()
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) throw new AdminDomainError('internal_error')
  return value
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

const validateReason = (value: unknown): string => {
  if (value === undefined || value === null) throw new AdminDomainError('reason_required')
  if (typeof value !== 'string') throw new AdminDomainError('invalid_reason')
  const reason = value.trim()
  const length = Array.from(reason).length
  if (length === 0) throw new AdminDomainError('reason_required')
  if (length > 500) throw new AdminDomainError('invalid_reason')
  return reason
}

const assertStatus: (status: unknown) => asserts status is UserStatus = (status) => {
  if (!isUserStatus(status)) throw new AdminDomainError('invalid_status')
}

const assertActor = (users: UserRepository, actorId: string): UserRecord => {
  const actor = users.findById(actorId)
  if (actor === null) throw new AdminDomainError('user_not_found')
  if (actor.role !== 'admin' || actor.status !== 'approved') throw new AdminDomainError('admin_forbidden')
  return actor
}

const assertTarget = (users: UserRepository, userId: string): UserRecord => {
  const target = users.findById(userId)
  if (target === null) throw new AdminDomainError('user_not_found')
  return target
}

interface TransitionSpec {
  readonly from: UserStatus
  readonly to: UserStatus
  readonly action: AuditAction
  readonly requiresReason: boolean
}

const transition = (
  dependencies: AdminServiceDependencies,
  actorId: string,
  userId: string,
  spec: TransitionSpec,
  rawReason?: unknown,
): AdminUser => {
  assertActor(dependencies.users, actorId)
  assertTarget(dependencies.users, userId)
  const reason = spec.requiresReason ? validateReason(rawReason) : null
  const nowIso = readNow(dependencies.clock).toISOString()

  try {
    return withTransaction(dependencies.database, () => {
      // Read both records again while the write transaction is held. This keeps
      // the authorization and legal-transition checks tied to the same state
      // that the conditional update observes.
      assertActor(dependencies.users, actorId)
      const target = assertTarget(dependencies.users, userId)
      if (target.status !== spec.from) throw new AdminDomainError('invalid_status_transition')
      if (!dependencies.users.transition(userId, [spec.from], spec.to, reason, nowIso)) {
        throw new AdminDomainError('invalid_status_transition')
      }
      dependencies.audit.append({
        id: randomUUID(),
        actorUserId: actorId,
        targetUserId: userId,
        action: spec.action,
        reason,
        createdAt: nowIso,
      })
      const updated = dependencies.users.findById(userId)
      if (updated === null) throw new AdminDomainError('internal_error')
      return adminUser(updated)
    })
  } catch (error) {
    if (isAdminDomainError(error)) throw error
    throw new AdminDomainError('internal_error')
  }
}

export const createAdminService = (dependencies: AdminServiceDependencies): AdminService => ({
  list(status) {
    if (status !== undefined) assertStatus(status)
    return dependencies.users.listByStatus(status).map(adminUser)
  },

  detail(userId) {
    const user = dependencies.users.findById(userId)
    if (user === null) throw new AdminDomainError('user_not_found')
    return {
      user: adminUser(user),
      audit: dependencies.audit.listForTarget(userId),
    }
  },

  approve(actorId, userId) {
    return transition(dependencies, actorId, userId, {
      from: 'pending',
      to: 'approved',
      action: 'approved',
      requiresReason: false,
    })
  },

  reject(actorId, userId, reason) {
    return transition(dependencies, actorId, userId, {
      from: 'pending',
      to: 'rejected',
      action: 'rejected',
      requiresReason: true,
    }, reason)
  },

  suspend(actorId, userId, reason) {
    return transition(dependencies, actorId, userId, {
      from: 'approved',
      to: 'suspended',
      action: 'suspended',
      requiresReason: true,
    }, reason)
  },

  restore(actorId, userId) {
    return transition(dependencies, actorId, userId, {
      from: 'suspended',
      to: 'approved',
      action: 'restored',
      requiresReason: false,
    })
  },
})

export const buildAdminService = createAdminService
