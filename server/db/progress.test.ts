import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createInitialProgress, recordSubmission } from '../../src/progress/rules'
import { createProgressRepository, mapProgressSnapshotRow, type ProgressSnapshotRecord } from './progress'
import { migrateDatabase } from './migrations'
import { openDatabase, type SqlBuddyDatabase } from './database'
import { createUserRepository } from './users'

const databases: SqlBuddyDatabase[] = []

afterEach(() => {
  for (const database of databases.splice(0)) {
    if (database.isOpen) database.close()
  }
})

const createApprovedRepository = (): {
  readonly database: SqlBuddyDatabase
  readonly userId: string
  readonly repository: ReturnType<typeof createProgressRepository>
} => {
  const database = openDatabase(':memory:')
  databases.push(database)
  migrateDatabase(database)
  const users = createUserRepository(database)
  const userId = randomUUID()
  const now = '2026-09-28T08:00:00.000Z'
  users.insert({
    id: userId,
    usernameDisplay: 'RepoUser',
    usernameKey: 'repouser',
    passwordSalt: 'salt',
    passwordHash: 'hash',
    role: 'learner',
    status: 'approved',
    applicationReason: 'repository test',
    now,
  })
  return { database, userId, repository: createProgressRepository(database) }
}

const initialSnapshot = (userId: string): ProgressSnapshotRecord => {
  const state = createInitialProgress('2026-09-28')
  return {
    userId,
    schemaVersion: 2,
    revision: 0,
    payloadJson: JSON.stringify(state),
    importChoice: null,
    importDecidedAt: null,
    updatedAt: '2026-09-28T08:00:00.000Z',
  }
}

describe('progress repository', () => {
  it('inserts and reads one initial snapshot for an approved user', () => {
    const { userId, repository } = createApprovedRepository()
    const snapshot = initialSnapshot(userId)

    expect(repository.insertInitial(snapshot)).toBe(true)
    expect(repository.insertInitial(snapshot)).toBe(false)
    expect(repository.findByUser(userId)).toEqual(snapshot)
  })

  it('updates only when the expected revision matches and never overwrites the winner', () => {
    const { userId, repository } = createApprovedRepository()
    const initial = initialSnapshot(userId)
    repository.insertInitial(initial)
    const winnerState = { ...JSON.parse(initial.payloadJson) as Record<string, unknown>, revision: 1, lastRoute: '/winner' }
    const winner: ProgressSnapshotRecord = {
      ...initial,
      revision: 1,
      payloadJson: JSON.stringify(winnerState),
      updatedAt: '2026-09-28T08:01:00.000Z',
    }
    expect(repository.updateGuarded(winner, 0)).toBe(true)

    const stale: ProgressSnapshotRecord = {
      ...winner,
      revision: 2,
      payloadJson: JSON.stringify({ ...winnerState, revision: 2, lastRoute: '/stale' }),
      updatedAt: '2026-09-28T08:02:00.000Z',
    }
    expect(repository.updateGuarded(stale, 0)).toBe(false)
    expect(repository.findByUser(userId)).toEqual(winner)
  })

  it('records exactly one guarded local import and preserves its first payload', () => {
    const { userId, repository } = createApprovedRepository()
    const initial = initialSnapshot(userId)
    repository.insertInitial(initial)
    const initialState = JSON.parse(initial.payloadJson)
    const imported = recordSubmission(initialState, {
      questionId: 'filter-1',
      correct: true,
      localDate: '2026-09-28',
    })
    const chosen: ProgressSnapshotRecord = {
      ...initial,
      revision: 1,
      payloadJson: JSON.stringify(imported),
      importChoice: 'local',
      importDecidedAt: '2026-09-28T08:03:00.000Z',
      updatedAt: '2026-09-28T08:03:00.000Z',
    }

    expect(repository.decideImportGuarded(chosen, 0)).toBe(true)
    const repeat: ProgressSnapshotRecord = {
      ...chosen,
      importChoice: 'cloud',
      payloadJson: JSON.stringify(createInitialProgress('2026-09-28')),
    }
    expect(repository.decideImportGuarded(repeat, 0)).toBe(false)
    expect(repository.decideImportGuarded(repeat, 1)).toBe(false)
    expect(repository.findByUser(userId)).toEqual(chosen)
  })

  it('records a guarded cloud decision without changing state or revision', () => {
    const { userId, repository } = createApprovedRepository()
    const initial = initialSnapshot(userId)
    repository.insertInitial(initial)
    const cloud: ProgressSnapshotRecord = {
      ...initial,
      importChoice: 'cloud',
      importDecidedAt: '2026-09-28T08:04:00.000Z',
      updatedAt: '2026-09-28T08:04:00.000Z',
    }

    expect(repository.decideImportGuarded(cloud, 0)).toBe(true)
    expect(repository.decideImportGuarded({ ...cloud, importDecidedAt: '2026-09-28T08:05:00.000Z' }, 0)).toBe(false)
    expect(repository.findByUser(userId)).toEqual(cloud)
  })

  it('rejects malformed row types and enum values in the explicit mapper', () => {
    const valid = {
      user_id: 'user-1',
      schema_version: 2,
      revision: 0,
      payload_json: '{}',
      import_choice: null,
      import_decided_at: null,
      updated_at: '2026-09-28T08:00:00.000Z',
    }
    expect(mapProgressSnapshotRow(valid)).toEqual({
      userId: 'user-1',
      schemaVersion: 2,
      revision: 0,
      payloadJson: '{}',
      importChoice: null,
      importDecidedAt: null,
      updatedAt: '2026-09-28T08:00:00.000Z',
    })
    expect(() => mapProgressSnapshotRow({ ...valid, revision: -1 })).toThrow('invalid_progress_row:revision')
    expect(() => mapProgressSnapshotRow({ ...valid, import_choice: 'other' })).toThrow('invalid_progress_row:import_choice')
    expect(() => mapProgressSnapshotRow({ ...valid, payload_json: 42 })).toThrow('invalid_progress_row:payload_json')
  })
})
