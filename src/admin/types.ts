import {
  isIsoExpiry,
  type AccountRole,
  type AccountStatus,
} from '../auth/types'

export type AdminStatus = AccountStatus
export type AuditAction = 'applied' | 'resubmitted' | 'approved' | 'rejected' | 'suspended' | 'restored'

export interface AdminUser {
  readonly id: string
  readonly username: string
  readonly role: AccountRole
  readonly status: AdminStatus
  readonly applicationReason: string
  readonly rejectionReason: string | null
  readonly createdAt: string
  readonly applicationSubmittedAt: string
  readonly statusUpdatedAt: string
}

export interface AuditRecord {
  readonly id: string
  readonly actorUserId: string
  readonly targetUserId: string
  readonly action: AuditAction
  readonly reason: string | null
  readonly createdAt: string
}

export interface AdminDetail {
  readonly user: AdminUser
  readonly audit: readonly AuditRecord[]
}

export interface AdminListEnvelope {
  readonly users: readonly AdminUser[]
}

export interface AdminDetailEnvelope extends AdminDetail {}

export interface AdminActionEnvelope {
  readonly user: AdminUser
}

export interface AdminApi {
  list(status?: AdminStatus): Promise<readonly AdminUser[]>
  detail(userId: string): Promise<AdminDetail>
  approve(userId: string): Promise<AdminUser>
  reject(userId: string, reason: string): Promise<AdminUser>
  suspend(userId: string, reason: string): Promise<AdminUser>
  restore(userId: string): Promise<AdminUser>
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
)

const hasExactKeys = (value: Record<string, unknown>, keys: readonly string[]): boolean => {
  const expected = [...keys].sort()
  const actual = Object.keys(value).sort()
  return actual.length === expected.length && actual.every((key, index) => key === expected[index])
}

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const isAccountRole = (value: unknown): value is AccountRole => value === 'learner' || value === 'admin'
const isAdminStatus = (value: unknown): value is AdminStatus => (
  value === 'pending' || value === 'approved' || value === 'rejected' || value === 'suspended'
)

const isAuditAction = (value: unknown): value is AuditAction => (
  value === 'applied'
  || value === 'resubmitted'
  || value === 'approved'
  || value === 'rejected'
  || value === 'suspended'
  || value === 'restored'
)

export const isAdminUser = (value: unknown): value is AdminUser => {
  if (!isRecord(value) || !hasExactKeys(value, [
    'id', 'username', 'role', 'status', 'applicationReason', 'rejectionReason',
    'createdAt', 'applicationSubmittedAt', 'statusUpdatedAt',
  ])) return false
  return isNonEmptyString(value.id)
    && isNonEmptyString(value.username)
    && isAccountRole(value.role)
    && isAdminStatus(value.status)
    && isNonEmptyString(value.applicationReason)
    && (value.rejectionReason === null || typeof value.rejectionReason === 'string')
    && isIsoExpiry(value.createdAt)
    && isIsoExpiry(value.applicationSubmittedAt)
    && isIsoExpiry(value.statusUpdatedAt)
}

export const parseAdminUser = (value: unknown): AdminUser | null => isAdminUser(value) ? value : null

export const isAuditRecord = (value: unknown): value is AuditRecord => {
  if (!isRecord(value) || !hasExactKeys(value, ['id', 'actorUserId', 'targetUserId', 'action', 'reason', 'createdAt'])) return false
  return isNonEmptyString(value.id)
    && isNonEmptyString(value.actorUserId)
    && isNonEmptyString(value.targetUserId)
    && isAuditAction(value.action)
    && (value.reason === null || typeof value.reason === 'string')
    && isIsoExpiry(value.createdAt)
}

export const parseAuditRecord = (value: unknown): AuditRecord | null => isAuditRecord(value) ? value : null

export const isAdminListEnvelope = (value: unknown): value is AdminListEnvelope => {
  if (!isRecord(value) || !hasExactKeys(value, ['users']) || !Array.isArray(value.users)) return false
  return value.users.every(isAdminUser)
}

export const parseAdminListEnvelope = (value: unknown): AdminListEnvelope | null => (
  isAdminListEnvelope(value) ? value : null
)

export const isAdminDetailEnvelope = (value: unknown): value is AdminDetailEnvelope => {
  if (!isRecord(value) || !hasExactKeys(value, ['user', 'audit']) || !Array.isArray(value.audit)) return false
  return isAdminUser(value.user) && value.audit.every(isAuditRecord)
}

export const parseAdminDetailEnvelope = (value: unknown): AdminDetailEnvelope | null => (
  isAdminDetailEnvelope(value) ? value : null
)

export const isAdminActionEnvelope = (value: unknown): value is AdminActionEnvelope => (
  isRecord(value) && hasExactKeys(value, ['user']) && isAdminUser(value.user)
)

export const parseAdminActionEnvelope = (value: unknown): AdminActionEnvelope | null => (
  isAdminActionEnvelope(value) ? value : null
)
