import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type SqlBuddyDatabase } from './database'
import { migrateDatabase } from './migrations'
import { createUserRepository } from './users'

const now = '2026-09-28T08:00:00.000Z'

const newUser = (overrides: Partial<Parameters<ReturnType<typeof createUserRepository>['insert']>[0]> = {}) => ({
  id: 'user-1',
  usernameDisplay: 'Sql搭子1',
  usernameKey: 'sql搭子1',
  passwordSalt: 'salt-1',
  passwordHash: 'hash-1',
  role: 'learner' as const,
  status: 'pending' as const,
  applicationReason: '我想系统练习 SQL',
  now,
  ...overrides,
})

describe('user repository', () => {
  let database: SqlBuddyDatabase

  beforeEach(() => {
    database = openDatabase(':memory:')
    migrateDatabase(database)
  })

  afterEach(() => database.close())

  it('persists and maps every user field on a round trip', () => {
    const users = createUserRepository(database)
    users.insert(newUser())

    expect(users.findById('user-1')).toEqual({
      id: 'user-1',
      usernameDisplay: 'Sql搭子1',
      usernameKey: 'sql搭子1',
      passwordSalt: 'salt-1',
      passwordHash: 'hash-1',
      role: 'learner',
      status: 'pending',
      applicationReason: '我想系统练习 SQL',
      rejectionReason: null,
      createdAt: now,
      applicationSubmittedAt: now,
      statusUpdatedAt: now,
      updatedAt: now,
    })
    expect(users.findByUsernameKey('sql搭子1')?.id).toBe('user-1')
    expect(users.findById('missing')).toBeNull()
  })

  it('enforces uniqueness of the normalized username key in the database', () => {
    const users = createUserRepository(database)
    users.insert(newUser())

    expect(() => users.insert(newUser({
      id: 'user-2',
      usernameDisplay: 'sql搭子1',
      usernameKey: 'sql搭子1',
      now: '2026-09-28T08:01:00.000Z',
    }))).toThrow()
  })

  it('lists by status in deterministic oldest-application order', () => {
    const users = createUserRepository(database)
    users.insert(newUser({ id: 'user-2', usernameDisplay: 'Second', usernameKey: 'second', now: '2026-09-28T09:00:00.000Z' }))
    users.insert(newUser({ id: 'user-1', usernameDisplay: 'First', usernameKey: 'first', now: '2026-09-28T08:00:00.000Z' }))
    users.insert(newUser({ id: 'user-3', usernameDisplay: 'Third', usernameKey: 'third', now: '2026-09-28T10:00:00.000Z' }))
    expect(users.transition('user-3', ['pending'], 'approved', null, '2026-09-28T10:01:00.000Z')).toBe(true)

    expect(users.listByStatus('pending').map((user) => user.id)).toEqual(['user-1', 'user-2'])
    expect(users.listByStatus().map((user) => user.id)).toEqual(['user-1', 'user-2', 'user-3'])
  })

  it('allows application updates only from rejected and clears rejection data', () => {
    const users = createUserRepository(database)
    users.insert(newUser())

    expect(users.updateApplication('user-1', '不能从 pending 直接重提', '2026-09-28T09:00:00.000Z')).toBe(false)
    expect(users.transition('user-1', ['pending'], 'rejected', '需要更多背景信息', '2026-09-28T09:01:00.000Z')).toBe(true)
    expect(users.updateApplication('user-1', '我补充了学习目标', '2026-09-28T10:00:00.000Z')).toBe(true)

    expect(users.findById('user-1')).toMatchObject({
      status: 'pending',
      applicationReason: '我补充了学习目标',
      rejectionReason: null,
      applicationSubmittedAt: '2026-09-28T10:00:00.000Z',
      statusUpdatedAt: '2026-09-28T10:00:00.000Z',
      updatedAt: '2026-09-28T10:00:00.000Z',
    })
  })

  it('transitions only from allowed states and maps rejection reasons', () => {
    const users = createUserRepository(database)
    users.insert(newUser())

    expect(users.transition('user-1', [], 'approved', null, '2026-09-28T09:00:00.000Z')).toBe(false)
    expect(users.transition('user-1', ['approved'], 'rejected', '先补充理由', '2026-09-28T09:00:00.000Z')).toBe(false)
    expect(users.transition('user-1', ['pending'], 'rejected', '先补充理由', '2026-09-28T09:00:00.000Z')).toBe(true)
    expect(users.findById('user-1')).toMatchObject({ status: 'rejected', rejectionReason: '先补充理由' })
    expect(users.transition('user-1', ['rejected'], 'approved', null, '2026-09-28T10:00:00.000Z')).toBe(true)
    expect(users.findById('user-1')).toMatchObject({ status: 'approved', rejectionReason: null })
    expect(users.transition('user-1', ['pending', 'rejected'], 'suspended', '违规', '2026-09-28T11:00:00.000Z')).toBe(false)
  })
})
