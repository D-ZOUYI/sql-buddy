import { describe, expect, it } from 'vitest'
import { createInitialProgress, recordSubmission } from './rules'
import { PROGRESS_STORAGE_KEY, createProgressStorage, isProgressState } from './storage'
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

class BackupFailureStorage extends MemoryStorage {
  removeCalls = 0

  override setItem(key: string, value: string) {
    if (key.startsWith(`${PROGRESS_STORAGE_KEY}-corrupt-`)) throw new Error('backup unavailable')
    super.setItem(key, value)
  }

  override removeItem(key: string) {
    this.removeCalls += 1
    super.removeItem(key)
  }
}

describe('progress storage', () => {
  it('round-trips a valid v2 state under the stable key', () => {
    const adapter = new MemoryStorage()
    const state = recordSubmission(createInitialProgress(), { questionId: 'filter-1', correct: true, localDate: '2026-09-01' })
    const writer = createProgressStorage(adapter, () => 100)

    expect(writer.save(state)).toEqual({ state, persistent: true })
    expect(adapter.entries.has(PROGRESS_STORAGE_KEY)).toBe(true)
    expect(createProgressStorage(adapter, () => 100).load()).toEqual({ state, persistent: true })
  })

  it('keeps the initial session date when a fresh read still finds no persisted snapshot', () => {
    const adapter = new MemoryStorage()
    const storage = createProgressStorage(adapter, () => 100)

    const initial = storage.load('2026-09-04')
    const fresh = storage.load('2026-09-03', true)

    expect(initial.state.lastObservedDate).toBe('2026-09-04')
    expect(fresh.state).toBe(initial.state)
  })

  it('migrates version zero while preserving recognizable legacy values', () => {
    const adapter = new MemoryStorage()
    adapter.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({
      version: 0,
      xp: 45,
      streak: 3,
      lastLearningDate: '2026-09-01',
      questionAttempts: { 'filter-1': 0, 'filter-2': 2, 'unknown-question': 8 },
      completedQuestions: ['filter-1', 'filter-2', 'filter-3', 'unknown-question'],
      completedChallenges: ['filtering', 'unknown-chapter'],
      mistakes: ['group-1', 'unknown-question'],
      lastRoute: '/chapter/filtering',
    }))

    const result = createProgressStorage(adapter, () => 100).load()

    expect(result.persistent).toBe(true)
    expect(result.state.version).toBe(2)
    expect(result.state.xp).toBe(40)
    expect(result.state.streak).toBe(3)
    expect(result.state.questions['filter-1']).toMatchObject({ attempts: 1, completed: true, firstCompletedOn: '2026-09-01', earnedXp: 15, submissionsByDate: { '2026-09-01': 1 } })
    expect(result.state.questions['filter-2']).toMatchObject({ attempts: 2, completed: true, earnedXp: 10, submissionsByDate: { '2026-09-01': 2 } })
    expect(result.state.questions['unknown-question']).toBeUndefined()
    expect(result.state.challenges.filtering).toEqual({ completed: true, completedOn: '2026-09-01' })
    expect(result.state.mistakes['group-1']).toEqual({ status: 'pending', firstErrorOn: '2026-09-01', lastErrorOn: '2026-09-01', masteredOn: null })
    expect(result.state.mistakes['unknown-question']).toBeUndefined()
    expect(result.state.lastRoute).toBe('/chapter/filtering')
    expect(isProgressState(result.state)).toBe(true)
    expect(JSON.parse(adapter.getItem(PROGRESS_STORAGE_KEY) ?? '{}').version).toBe(2)
  })

  it('repairs legacy v1 question records that predate earnedXp without losing progress', () => {
    const adapter = new MemoryStorage()
    let current = recordSubmission(createInitialProgress(), { questionId: 'filter-1', correct: true, localDate: '2026-09-01' })
    current = recordSubmission(current, { questionId: 'filter-1', correct: true, localDate: '2026-09-02' })
    current = recordSubmission(current, { questionId: 'filter-2', correct: false, localDate: '2026-09-02' })
    current = recordSubmission(current, { questionId: 'filter-2', correct: true, localDate: '2026-09-02' })
    const rawLegacy = structuredClone({
      version: 1, xp: 25, streak: current.streak, lastLearningDate: current.lastLearningDate,
      questions: current.questions, challenges: current.challenges, mistakes: current.mistakes, lastRoute: current.lastRoute,
    }) as unknown as { questions: Record<string, Record<string, unknown>> }
    for (const question of Object.values(rawLegacy.questions)) delete question.earnedXp
    adapter.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(rawLegacy))

    const result = createProgressStorage(adapter, () => 100).load()

    expect(result.persistent).toBe(true)
    expect(result.state.xp).toBe(25)
    expect(result.state.questions['filter-1'].earnedXp).toBe(15)
    expect(result.state.questions['filter-2'].earnedXp).toBe(10)
    expect(isProgressState(result.state)).toBe(true)
    expect(JSON.parse(adapter.getItem(PROGRESS_STORAGE_KEY) ?? '{}').questions['filter-1'].earnedXp).toBe(15)
    expect(JSON.parse(adapter.getItem(PROGRESS_STORAGE_KEY) ?? '{}').version).toBe(2)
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

  it('leaves corrupt primary state untouched when its backup cannot be written', () => {
    const adapter = new BackupFailureStorage()
    const invalid = JSON.stringify({ version: 1, xp: 'many' })
    adapter.setItem(PROGRESS_STORAGE_KEY, invalid)

    const result = createProgressStorage(adapter, () => 3456).load()

    expect(result).toEqual({ state: createInitialProgress(), persistent: false })
    expect(adapter.getItem(PROGRESS_STORAGE_KEY)).toBe(invalid)
    expect(adapter.removeCalls).toBe(0)
  })

  it('rejects unknown IDs and impossible v1 cross-field combinations', () => {
    const valid = recordSubmission(createInitialProgress(), { questionId: 'filter-1', correct: true, localDate: '2026-09-01' })
    const unknownQuestion = structuredClone(valid) as unknown as Record<string, unknown>
    ;(unknownQuestion.questions as Record<string, unknown>)['unknown-question'] = valid.questions['filter-1']
    const unknownMistake = structuredClone(valid) as unknown as Record<string, unknown>
    ;(unknownMistake.mistakes as Record<string, unknown>)['unknown-question'] = { status: 'pending', firstErrorOn: '2026-09-01', lastErrorOn: '2026-09-01', masteredOn: null }
    const unknownChallenge = structuredClone(valid) as unknown as Record<string, unknown>
    ;(unknownChallenge.challenges as Record<string, unknown>)['unknown-chapter'] = { completed: true, completedOn: '2026-09-01' }
    const attemptsMismatch = structuredClone(valid) as unknown as Record<string, unknown>
    ;((attemptsMismatch.questions as Record<string, Record<string, unknown>>)['filter-1']).attempts = 2
    const incompleteWithCompletionDate = structuredClone(valid) as unknown as Record<string, unknown>
    Object.assign((incompleteWithCompletionDate.questions as Record<string, Record<string, unknown>>)['filter-1'], { completed: false, firstCompletedOn: '2026-09-01' })
    const badMistake = structuredClone(valid) as unknown as Record<string, unknown>
    ;(badMistake.mistakes as Record<string, unknown>)['filter-1'] = { status: 'mastered', firstErrorOn: '2026-09-02', lastErrorOn: '2026-09-01', masteredOn: '2026-09-01' }
    const pendingWithMasteredDate = structuredClone(valid) as unknown as Record<string, unknown>
    ;(pendingWithMasteredDate.mistakes as Record<string, unknown>)['filter-1'] = { status: 'pending', firstErrorOn: '2026-09-01', lastErrorOn: '2026-09-01', masteredOn: '2026-09-02' }
    const impossibleChallenge = structuredClone(valid) as unknown as Record<string, unknown>
    ;(impossibleChallenge.challenges as Record<string, unknown>).filtering = { completed: true, completedOn: '2026-09-01' }
    const invalidGlobal = structuredClone(valid) as unknown as Record<string, unknown>
    invalidGlobal.xp = 10
    const invalidStreakDate = structuredClone(valid) as unknown as Record<string, unknown>
    invalidStreakDate.streak = 0

    expect(isProgressState(valid)).toBe(true)
    expect(isProgressState(unknownQuestion)).toBe(false)
    expect(isProgressState(unknownMistake)).toBe(false)
    expect(isProgressState(unknownChallenge)).toBe(false)
    expect(isProgressState(attemptsMismatch)).toBe(false)
    expect(isProgressState(incompleteWithCompletionDate)).toBe(false)
    expect(isProgressState(badMistake)).toBe(false)
    expect(isProgressState(pendingWithMasteredDate)).toBe(false)
    expect(isProgressState(impossibleChallenge)).toBe(false)
    expect(isProgressState(invalidGlobal)).toBe(false)
    expect(isProgressState(invalidStreakDate)).toBe(false)
  })

  it('keeps corrupt backups when reset replaces the primary state', () => {
    const adapter = new MemoryStorage()
    adapter.setItem(PROGRESS_STORAGE_KEY, '{bad')
    const storage = createProgressStorage(adapter, () => 3456)
    storage.load()
    storage.save(recordSubmission(createInitialProgress(), { questionId: 'filter-1', correct: true, localDate: '2026-09-01' }))

    expect(storage.reset()).toEqual({ state: createInitialProgress(), persistent: true })
    expect(JSON.parse(adapter.getItem(PROGRESS_STORAGE_KEY) ?? '{}').version).toBe(2)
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
