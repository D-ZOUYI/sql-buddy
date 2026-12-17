import { describe, expect, it } from 'vitest'
import { createInitialProgress, submitProgress } from '../rules'
import type { StorageLike } from '../types'
import {
  CLOUD_PROGRESS_CACHE_PREFIX,
  clearCloudProgressCache,
  cloudProgressCacheKey,
  loadCloudProgressCache,
  saveCloudProgressCache,
} from './cache'

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

describe('cloud progress cache', () => {
  it('stores the exact per-user envelope and reads it for that user only', () => {
    const storage = new MemoryStorage()
    const state = createInitialProgress('2026-09-30')
    expect(saveCloudProgressCache(storage, 'alice', state, '2026-09-30T00:00:00.000Z')).toBe(true)
    expect(storage.values.has(`${CLOUD_PROGRESS_CACHE_PREFIX}alice`)).toBe(true)
    expect(loadCloudProgressCache(storage, 'alice')).toEqual(state)
    expect(loadCloudProgressCache(storage, 'bob')).toBeNull()
    expect(JSON.parse(storage.values.get(cloudProgressCacheKey('alice')) ?? '{}')).toEqual({
      userId: 'alice', state, cachedAt: '2026-09-30T00:00:00.000Z',
    })
  })

  it('rejects malformed, foreign, and legacy generic progress cache records', () => {
    const storage = new MemoryStorage()
    const state = createInitialProgress('2026-09-30')
    storage.setItem(cloudProgressCacheKey('alice'), JSON.stringify({ userId: 'bob', state, cachedAt: '2026-09-30T00:00:00.000Z' }))
    expect(loadCloudProgressCache(storage, 'alice')).toBeNull()
    storage.setItem(cloudProgressCacheKey('alice'), JSON.stringify({ userId: 'alice', state: { ...state, version: 99 }, cachedAt: '2026-09-30T00:00:00.000Z' }))
    expect(loadCloudProgressCache(storage, 'alice')).toBeNull()
    storage.setItem('sql-buddy-progress', JSON.stringify(state))
    expect(loadCloudProgressCache(storage, 'alice')).toBeNull()
  })

  it('rejects a state with foreign nested metadata or a non-ISO cache timestamp', () => {
    const storage = new MemoryStorage()
    const state = createInitialProgress('2026-09-30')
    storage.setItem(cloudProgressCacheKey('alice'), JSON.stringify({
      userId: 'alice',
      state: { ...state, ledger: { 'welcome:v2': { ...state.ledger['welcome:v2'], foreign: true } } },
      cachedAt: '2026/09/30',
    }))
    expect(loadCloudProgressCache(storage, 'alice')).toBeNull()
  })

  it('does not turn unavailable storage into an exception', () => {
    const unavailable: StorageLike = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
      removeItem: () => { throw new Error('blocked') },
    }
    const state = submitProgress(createInitialProgress('2026-09-30'), {
      questionId: 'filter-1', correct: true, localDate: '2026-09-30',
    }).state
    expect(loadCloudProgressCache(unavailable, 'alice')).toBeNull()
    expect(saveCloudProgressCache(unavailable, 'alice', state)).toBe(false)
    expect(clearCloudProgressCache(unavailable, 'alice')).toBe(false)
  })

  it('refuses to write states with unknown metadata', () => {
    const storage = new MemoryStorage()
    const state = { ...createInitialProgress('2026-09-30'), foreign: true }
    expect(saveCloudProgressCache(storage, 'alice', state)).toBe(false)
    expect(storage.values.size).toBe(0)
  })

  it.each(['2026-02-30T00:00:00.000Z', '2026-09-30T24:00:00Z'])('rejects non-canonical timestamp %s on read and write', (cachedAt) => {
    const storage = new MemoryStorage()
    const state = createInitialProgress('2026-09-30')
    expect(saveCloudProgressCache(storage, 'alice', state, cachedAt)).toBe(false)
    storage.setItem(cloudProgressCacheKey('alice'), JSON.stringify({ userId: 'alice', state, cachedAt }))
    expect(loadCloudProgressCache(storage, 'alice')).toBeNull()
  })
})
