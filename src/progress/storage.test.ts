import { describe, expect, it } from 'vitest'
import { createInitialProgress, recordSubmission } from './rules'
import { PROGRESS_STORAGE_KEY, createProgressStorage } from './storage'
import type { StorageLike } from './types'

class MemoryStorage implements StorageLike {
  readonly entries = new Map<string, string>()

  getItem(key: string) { return this.entries.get(key) ?? null }
  setItem(key: string, value: string) { this.entries.set(key, value) }
  removeItem(key: string) { this.entries.delete(key) }
}

class ThrowingStorage implements StorageLike {
  getItem(_key: string): string | null { throw new Error('unavailable') }
  setItem(_key: string, _value: string): void { throw new Error('unavailable') }
  removeItem(_key: string): void { throw new Error('unavailable') }
}

describe('progress storage', () => {
  it('round-trips a valid v1 state under the stable key', () => {
    const adapter = new MemoryStorage()
    const state = recordSubmission(createInitialProgress(), { questionId: 'filter-1', correct: true, localDate: '2026-09-01' })
    const writer = createProgressStorage(adapter, () => 100)

    expect(writer.save(state)).toEqual({ state, persistent: true })
    expect(adapter.entries.has(PROGRESS_STORAGE_KEY)).toBe(true)
    expect(createProgressStorage(adapter, () => 100).load()).toEqual({ state, persistent: true })
  })

  it('migrates version zero while preserving recognizable legacy values', () => {
    const adapter = new MemoryStorage()
    adapter.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({
      version: 0,
      xp: 25,
      streak: 3,
      lastLearningDate: '2026-09-01',
      questionAttempts: { 'filter-1': 2 },
      completedQuestions: ['filter-1'],
      completedChallenges: ['filtering'],
      mistakes: ['group-1'],
      lastRoute: '/chapter/filtering',
    }))

    const result = createProgressStorage(adapter, () => 100).load()

    expect(result.persistent).toBe(true)
    expect(result.state.version).toBe(1)
    expect(result.state.xp).toBe(25)
    expect(result.state.streak).toBe(3)
    expect(result.state.questions['filter-1']).toMatchObject({ attempts: 2, completed: true, firstCompletedOn: '2026-09-01' })
    expect(result.state.challenges.filtering).toEqual({ completed: true, completedOn: '2026-09-01' })
    expect(result.state.mistakes['group-1']).toEqual({ status: 'pending', firstErrorOn: '2026-09-01', lastErrorOn: '2026-09-01', masteredOn: null })
    expect(result.state.lastRoute).toBe('/chapter/filtering')
    expect(JSON.parse(adapter.getItem(PROGRESS_STORAGE_KEY) ?? '{}').version).toBe(1)
  })

  it('backs up corrupt JSON before clearing it and returns a fresh state', () => {
    const adapter = new MemoryStorage()
    adapter.setItem(PROGRESS_STORAGE_KEY, '{not json')

    const result = createProgressStorage(adapter, () => 1234).load()

    expect(result).toEqual({ state: createInitialProgress(), persistent: true })
    expect(adapter.getItem('sql-buddy-progress-corrupt-1234')).toBe('{not json')
    expect(adapter.getItem(PROGRESS_STORAGE_KEY)).toBeNull()
  })

  it('backs up schema-invalid payloads without overwriting the primary first', () => {
    const adapter = new MemoryStorage()
    const invalid = JSON.stringify({ version: 1, xp: 'many' })
    adapter.setItem(PROGRESS_STORAGE_KEY, invalid)

    createProgressStorage(adapter, () => 2345).load()

    expect(adapter.getItem('sql-buddy-progress-corrupt-2345')).toBe(invalid)
    expect(adapter.getItem(PROGRESS_STORAGE_KEY)).toBeNull()
  })

  it('keeps corrupt backups when reset removes the primary state', () => {
    const adapter = new MemoryStorage()
    adapter.setItem(PROGRESS_STORAGE_KEY, '{bad')
    const storage = createProgressStorage(adapter, () => 3456)
    storage.load()
    storage.save(recordSubmission(createInitialProgress(), { questionId: 'filter-1', correct: true, localDate: '2026-09-01' }))

    expect(storage.reset()).toEqual({ state: createInitialProgress(), persistent: true })
    expect(adapter.getItem(PROGRESS_STORAGE_KEY)).toBeNull()
    expect(adapter.getItem('sql-buddy-progress-corrupt-3456')).toBe('{bad')
  })

  it('continues in a nonblocking in-memory session when its adapter throws', () => {
    const storage = createProgressStorage(new ThrowingStorage(), () => 100)
    const initial = storage.load()
    const changed = recordSubmission(initial.state, { questionId: 'filter-1', correct: true, localDate: '2026-09-01' })

    expect(initial).toEqual({ state: createInitialProgress(), persistent: false })
    expect(storage.save(changed)).toEqual({ state: changed, persistent: false })
    expect(storage.load()).toEqual({ state: changed, persistent: false })
    expect(storage.reset()).toEqual({ state: createInitialProgress(), persistent: false })
  })
})
