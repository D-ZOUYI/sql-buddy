import { isStrictProgressState } from './api'
import { isProgressStateV2 } from '../migrations'
import type { ProgressState, StorageLike } from '../types'

export const CLOUD_PROGRESS_CACHE_PREFIX = 'sql-buddy-cloud-cache:'
export const CLOUD_PROGRESS_CACHE_KEY_PREFIX = CLOUD_PROGRESS_CACHE_PREFIX

export interface CloudProgressCache {
  readonly userId: string
  readonly state: ProgressState
  readonly cachedAt: string
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
)

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/
const isTimestamp = (value: unknown): value is string => {
  if (typeof value !== 'string' || !ISO_TIMESTAMP.test(value)) return false
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return false
  const canonical = value.includes('.') ? value : value.replace(/Z$/, '.000Z')
  return parsed.toISOString() === canonical
}

const isCache = (value: unknown, userId: string): value is CloudProgressCache => {
  if (!isRecord(value)) return false
  let keys: string[]
  try {
    const ownKeys = Reflect.ownKeys(value)
    if (ownKeys.some((key) => typeof key !== 'string' || !Object.prototype.propertyIsEnumerable.call(value, key))) return false
    keys = Object.keys(value)
  } catch {
    return false
  }
  if (keys.length !== 3 || !keys.every((key) => key === 'userId' || key === 'state' || key === 'cachedAt')) return false
  return value.userId === userId
    && typeof value.userId === 'string'
    && isProgressStateV2(value.state)
    && isStrictProgressState(value.state)
    && isTimestamp(value.cachedAt)
}

const safeUserId = (userId: string): boolean => typeof userId === 'string' && userId.length > 0

export const cloudProgressCacheKey = (userId: string): string => `${CLOUD_PROGRESS_CACHE_PREFIX}${userId}`

const normalizeCachedAt = (cachedAt: string | Date | (() => Date) | undefined): string | null => {
  let value: string | Date
  try {
    value = typeof cachedAt === 'function' ? cachedAt() : cachedAt ?? new Date()
  } catch {
    return null
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null
    return value.toISOString()
  }
  return isTimestamp(value) ? value : null
}

/** Read the complete, identity-bound cache record for diagnostics or UI summaries. */
export const readCloudProgressCache = (
  storage: StorageLike | undefined,
  userId: string,
): CloudProgressCache | null => {
  if (!storage || !safeUserId(userId)) return null
  let raw: string | null
  try { raw = storage.getItem(cloudProgressCacheKey(userId)) } catch { return null }
  if (raw === null) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return isCache(parsed, userId) ? parsed : null
  } catch {
    return null
  }
}

/** Read only the validated state; the generic local progress key is never consulted. */
export const loadCloudProgressCache = (
  storage: StorageLike | undefined,
  userId: string,
): ProgressState | null => readCloudProgressCache(storage, userId)?.state ?? null

export const saveCloudProgressCache = (
  storage: StorageLike | undefined,
  userId: string,
  state: ProgressState,
  cachedAt?: string | Date | (() => Date),
): boolean => {
  if (!storage || !safeUserId(userId) || !isStrictProgressState(state)) return false
  const timestamp = normalizeCachedAt(cachedAt)
  if (timestamp === null) return false
  try {
    const value: CloudProgressCache = { userId, state, cachedAt: timestamp }
    storage.setItem(cloudProgressCacheKey(userId), JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export const clearCloudProgressCache = (
  storage: StorageLike | undefined,
  userId: string,
): boolean => {
  if (!storage || !safeUserId(userId)) return false
  try {
    storage.removeItem(cloudProgressCacheKey(userId))
    return true
  } catch {
    return false
  }
}

// Descriptive aliases used by callers that prefer read/write terminology.
export const readProgressCache = readCloudProgressCache
export const writeProgressCache = saveCloudProgressCache
export const removeProgressCache = clearCloudProgressCache
