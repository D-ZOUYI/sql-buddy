export type AccountStatus = 'pending' | 'approved' | 'rejected' | 'suspended'
export type AccountRole = 'learner' | 'admin'

export interface AccountUser {
  readonly id: string
  readonly username: string
  readonly role: AccountRole
  readonly status: AccountStatus
  readonly applicationReason: string
  readonly rejectionReason: string | null
}

export type AuthState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'signed-out' }
  | { readonly kind: 'authenticated'; readonly user: AccountUser; readonly expiresAt: string; readonly offline: boolean }
  | { readonly kind: 'unavailable'; readonly message: string }

export interface PublicSessionEnvelope {
  readonly user: AccountUser
  readonly expiresAt: string
}

export interface SessionEnvelope {
  readonly user: AccountUser | null
  readonly expiresAt: string | null
}

export const ACCOUNT_CACHE_KEY = 'sql-buddy-account-cache'

type RecordValue = Record<string, unknown>

const isRecord = (value: unknown): value is RecordValue => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
)

const hasExactKeys = (value: RecordValue, keys: readonly string[]): boolean => {
  const actual = Object.keys(value).sort()
  return actual.length === keys.length && actual.every((key, index) => key === [...keys].sort()[index])
}

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const isAccountStatus = (value: unknown): value is AccountStatus => (
  value === 'pending' || value === 'approved' || value === 'rejected' || value === 'suspended'
)
const isAccountRole = (value: unknown): value is AccountRole => value === 'learner' || value === 'admin'

export const isAccountUser = (value: unknown): value is AccountUser => {
  if (!isRecord(value) || !hasExactKeys(value, ['id', 'username', 'role', 'status', 'applicationReason', 'rejectionReason'])) return false
  return isNonEmptyString(value.id)
    && isNonEmptyString(value.username)
    && isAccountRole(value.role)
    && isAccountStatus(value.status)
    && isNonEmptyString(value.applicationReason)
    && (value.rejectionReason === null || typeof value.rejectionReason === 'string')
}

export const parseAccountUser = (value: unknown): AccountUser | null => isAccountUser(value) ? value : null

const isIsoInstant = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.trim() === '') return false
  // Date.parse alone accepts locale-ish strings; API/cache boundaries require
  // an unambiguous ISO instant with an explicit UTC offset.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false
  return !Number.isNaN(Date.parse(value))
}

export const isSessionEnvelope = (value: unknown): value is SessionEnvelope => {
  if (!isRecord(value) || !hasExactKeys(value, ['user', 'expiresAt'])) return false
  const userNull = value.user === null
  const expiryNull = value.expiresAt === null
  if (userNull !== expiryNull) return false
  return userNull || (isAccountUser(value.user) && isIsoInstant(value.expiresAt))
}

export const parseSessionEnvelope = (value: unknown): SessionEnvelope | null => isSessionEnvelope(value) ? value : null

export const isPublicSessionEnvelope = (value: unknown): value is PublicSessionEnvelope => {
  if (!isRecord(value) || !hasExactKeys(value, ['user', 'expiresAt'])) return false
  return isAccountUser(value.user) && isIsoInstant(value.expiresAt)
}

export const parsePublicSessionEnvelope = (value: unknown): PublicSessionEnvelope | null => (
  isPublicSessionEnvelope(value) ? value : null
)

export const isIsoExpiry = (value: unknown): value is string => isIsoInstant(value)
