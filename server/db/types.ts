export type UserRole = 'learner' | 'admin'
export type UserStatus = 'pending' | 'approved' | 'rejected' | 'suspended'

export interface UserRecord {
  readonly id: string
  readonly usernameDisplay: string
  readonly usernameKey: string
  readonly passwordSalt: string
  readonly passwordHash: string
  readonly role: UserRole
  readonly status: UserStatus
  readonly applicationReason: string
  readonly rejectionReason: string | null
  readonly createdAt: string
  readonly applicationSubmittedAt: string
  readonly statusUpdatedAt: string
  readonly updatedAt: string
}

export interface NewUserRecord {
  readonly id: string
  readonly usernameDisplay: string
  readonly usernameKey: string
  readonly passwordSalt: string
  readonly passwordHash: string
  readonly role: UserRole
  readonly status: UserStatus
  readonly applicationReason: string
  readonly now: string
}

export interface SessionRecord {
  readonly id: string
  readonly userId: string
  readonly tokenHash: string
  readonly createdAt: string
  readonly expiresAt: string
  readonly revokedAt: string | null
}

export interface NewSessionRecord {
  readonly id: string
  readonly userId: string
  readonly tokenHash: string
  readonly createdAt: string
  readonly expiresAt: string
  readonly revokedAt?: string | null
}

export type SessionInput = NewSessionRecord
export type NewSessionInput = NewSessionRecord

export type AuditAction = 'applied' | 'resubmitted' | 'approved' | 'rejected' | 'suspended' | 'restored'

export interface AuditRecord {
  readonly id: string
  readonly actorUserId: string
  readonly targetUserId: string
  readonly action: AuditAction
  readonly reason: string | null
  readonly createdAt: string
}

export interface NewAuditRecord {
  readonly id: string
  readonly actorUserId: string
  readonly targetUserId: string
  readonly action: AuditAction
  readonly reason?: string | null
  readonly createdAt: string
}

export type AuditInput = NewAuditRecord
export type NewAuditInput = NewAuditRecord

export const isUserRole = (value: unknown): value is UserRole => value === 'learner' || value === 'admin'

export const isUserStatus = (value: unknown): value is UserStatus => (
  value === 'pending'
  || value === 'approved'
  || value === 'rejected'
  || value === 'suspended'
)

export const isAuditAction = (value: unknown): value is AuditAction => (
  value === 'applied'
  || value === 'resubmitted'
  || value === 'approved'
  || value === 'rejected'
  || value === 'suspended'
  || value === 'restored'
)
