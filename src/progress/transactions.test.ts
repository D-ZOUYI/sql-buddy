import { describe, expect, it } from 'vitest'
import { purchaseFreeze } from './growth/shop'
import { createInitialProgress, submitProgress } from './rules'
import { PROGRESS_STORAGE_KEY, createProgressStorage } from './storage'
import { createProgressCoordinator, ProgressWriteError, type LockLike } from './transactions'
import type { ProgressState, StorageLike } from './types'

class MemoryStorage implements StorageLike {
  readonly entries = new Map<string, string>()
  writes = 0
  failWrites = false

  getItem(key: string) { return this.entries.get(key) ?? null }
  setItem(key: string, value: string) {
    if (this.failWrites) throw new Error('write failed')
    this.writes += 1
    this.entries.set(key, value)
  }
  removeItem(key: string) { this.entries.delete(key) }
}

class SerialLock implements LockLike {
  private tail: Promise<void> = Promise.resolve()

  request<T>(_name: string, callback: () => Promise<T> | T): Promise<T> {
    const pending = this.tail.then(callback, callback)
    this.tail = pending.then(() => undefined, () => undefined)
    return pending
  }
}

const lesson = (questionId: string, date = '2026-09-04') => (latest: ProgressState) => {
  const result = submitProgress(latest, { questionId, correct: true, localDate: date })
  return { state: result.state, result }
}

describe('progress transactions', () => {
  it('exposes typed progress write errors', () => {
    const error = new ProgressWriteError('offline_readonly')
    expect(error).toBeInstanceOf(Error)
    expect(error).toMatchObject({ code: 'offline_readonly' })
  })

  it('serializes coordinators through one shared lock and reloads the latest revision', async () => {
    const adapter = new MemoryStorage()
    const lock = new SerialLock()
    const first = createProgressCoordinator(createProgressStorage(adapter, () => 1), lock, true)
    const second = createProgressCoordinator(createProgressStorage(adapter, () => 2), lock, true)

    const [one, two] = await Promise.all([
      first.run('2026-09-04', lesson('filter-1')),
      second.run('2026-09-04', lesson('filter-2')),
    ])
    const persisted = createProgressStorage(adapter, () => 3).load('2026-09-04', true).state

    expect([one.state.revision, two.state.revision].sort()).toEqual([1, 2])
    expect(persisted.revision).toBe(2)
    expect(Object.keys(persisted.questions)).toEqual(expect.arrayContaining(['filter-1', 'filter-2']))
    expect(persisted).toMatchObject({ xp: 30, gems: 10 })
  })

  it('keeps purchase action IDs idempotent across coordinators', async () => {
    const adapter = new MemoryStorage()
    const lock = new SerialLock()
    let stocked = createInitialProgress('2026-09-01')
    for (let offset = 0; offset < 5; offset += 1) {
      const day = `2026-09-0${offset + 1}`
      stocked = submitProgress(stocked, { questionId: 'filter-1', correct: true, localDate: day }).state
    }
    createProgressStorage(adapter, () => 1).save(stocked)
    const purchase = (latest: ProgressState) => {
      const result = purchaseFreeze(latest, '2026-09-05', 'same-action')
      const state = result.state === latest ? latest : { ...latest, ...result.state }
      return { state, result: result.reason }
    }
    const first = createProgressCoordinator(createProgressStorage(adapter, () => 2), lock, true)
    const second = createProgressCoordinator(createProgressStorage(adapter, () => 3), lock, true)

    const outcomes = await Promise.all([
      first.run('2026-09-05', purchase),
      second.run('2026-09-05', purchase),
    ])
    const persisted = createProgressStorage(adapter, () => 4).load('2026-09-05', true).state

    expect(outcomes.map((outcome) => outcome.result).sort()).toEqual(['already-processed', 'purchased'])
    expect(persisted).toMatchObject({ gems: 0, freezes: 2 })
    expect(Object.keys(persisted.ledger).filter((key) => key === 'purchase:same-action')).toHaveLength(1)
  })

  it('falls back to one coherent memory session when the required lock is unavailable', async () => {
    const adapter = new MemoryStorage()
    adapter.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(createInitialProgress('2026-09-04')))
    const writesBefore = adapter.writes
    const failingLock: LockLike = {
      request: async () => { throw new Error('lock unavailable') },
    }
    const coordinator = createProgressCoordinator(createProgressStorage(adapter, () => 1), failingLock, true)

    const first = await coordinator.run('2026-09-04', lesson('filter-1'))
    const second = await coordinator.run('2026-09-04', lesson('filter-2'))

    expect(first.persistent).toBe(false)
    expect(second.state).toMatchObject({ xp: 30, gems: 10, revision: 2 })
    expect(Object.keys(second.state.questions)).toEqual(expect.arrayContaining(['filter-1', 'filter-2']))
    expect(adapter.writes).toBe(writesBefore)
    expect(JSON.parse(adapter.getItem(PROGRESS_STORAGE_KEY) ?? '{}').revision).toBe(0)
  })

  it('returns the computed memory state when saving fails', async () => {
    const adapter = new MemoryStorage()
    adapter.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(createInitialProgress('2026-09-04')))
    adapter.failWrites = true
    const coordinator = createProgressCoordinator(createProgressStorage(adapter, () => 1), new SerialLock(), true)

    const outcome = await coordinator.run('2026-09-04', lesson('filter-1'))

    expect(outcome.persistent).toBe(false)
    expect(outcome.state).toMatchObject({ xp: 15, gems: 10, revision: 1 })
  })

  it('does not write or advance revision for a rejected backwards-date action', async () => {
    const adapter = new MemoryStorage()
    adapter.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(createInitialProgress('2026-09-04')))
    const writesBefore = adapter.writes
    const coordinator = createProgressCoordinator(createProgressStorage(adapter, () => 1), new SerialLock(), true)

    const outcome = await coordinator.run('2026-09-03', lesson('filter-1', '2026-09-03'))

    expect(outcome.result).toMatchObject({ accepted: false, reason: 'clock-backward' })
    expect(outcome.state.revision).toBe(0)
    expect(adapter.writes).toBe(writesBefore)
  })

  it('releases its local queue when a reducer throws', async () => {
    const adapter = new MemoryStorage()
    const coordinator = createProgressCoordinator(createProgressStorage(adapter, () => 1), new SerialLock(), true)

    await expect(coordinator.run('2026-09-04', () => { throw new Error('bad reducer') })).rejects.toThrow('bad reducer')
    await expect(coordinator.run('2026-09-04', lesson('filter-1'))).resolves.toMatchObject({
      persistent: true,
      state: { revision: 1, xp: 15 },
    })
  })
})
