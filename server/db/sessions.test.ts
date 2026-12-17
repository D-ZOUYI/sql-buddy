import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type SqlBuddyDatabase } from './database'
import { migrateDatabase } from './migrations'
import { createSessionRepository } from './sessions'
import { createUserRepository } from './users'

describe('session repository', () => {
  let database: SqlBuddyDatabase

  beforeEach(() => {
    database = openDatabase(':memory:')
    migrateDatabase(database)
    createUserRepository(database).insert({
      id: 'user-1',
      usernameDisplay: 'Learner',
      usernameKey: 'learner',
      passwordSalt: 'salt',
      passwordHash: 'hash',
      role: 'learner',
      status: 'approved',
      applicationReason: 'practice',
      now: '2026-09-28T08:00:00.000Z',
    })
  })

  afterEach(() => database.close())

  it('finds only unrevoked sessions that expire after the supplied time', () => {
    const sessions = createSessionRepository(database)
    sessions.insert({
      id: 'session-active', userId: 'user-1', tokenHash: 'active',
      createdAt: '2026-09-28T08:00:00.000Z', expiresAt: '2026-09-28T10:00:00.000Z',
    })
    sessions.insert({
      id: 'session-expired', userId: 'user-1', tokenHash: 'expired',
      createdAt: '2026-09-28T08:00:00.000Z', expiresAt: '2026-09-28T08:00:00.000Z',
    })
    sessions.insert({
      id: 'session-revoked', userId: 'user-1', tokenHash: 'revoked',
      createdAt: '2026-09-28T08:00:00.000Z', expiresAt: '2026-09-28T10:00:00.000Z',
      revokedAt: '2026-09-28T08:30:00.000Z',
    })

    expect(sessions.findActiveByTokenHash('active', '2026-09-28T09:00:00.000Z')).toEqual({
      id: 'session-active', userId: 'user-1', tokenHash: 'active',
      createdAt: '2026-09-28T08:00:00.000Z', expiresAt: '2026-09-28T10:00:00.000Z', revokedAt: null,
    })
    expect(sessions.findActiveByTokenHash('expired', '2026-09-28T09:00:00.000Z')).toBeNull()
    expect(sessions.findActiveByTokenHash('revoked', '2026-09-28T09:00:00.000Z')).toBeNull()
  })

  it('revokes one session and all remaining sessions for a user', () => {
    const sessions = createSessionRepository(database)
    sessions.insert({ id: 'session-1', userId: 'user-1', tokenHash: 'one', createdAt: '2026-09-28T08:00:00.000Z', expiresAt: '2026-09-29T08:00:00.000Z' })
    sessions.insert({ id: 'session-2', userId: 'user-1', tokenHash: 'two', createdAt: '2026-09-28T08:00:00.000Z', expiresAt: '2026-09-29T08:00:00.000Z' })

    expect(sessions.revoke('session-1', '2026-09-28T09:00:00.000Z')).toBe(true)
    expect(sessions.revoke('session-1', '2026-09-28T09:01:00.000Z')).toBe(false)
    expect(sessions.revokeAllForUser('user-1', '2026-09-28T10:00:00.000Z')).toBe(1)
    expect(sessions.findActiveByTokenHash('one', '2026-09-28T07:00:00.000Z')).toBeNull()
    expect(sessions.findActiveByTokenHash('two', '2026-09-28T07:00:00.000Z')).toBeNull()
    expect(sessions.revokeAllForUser('user-1', '2026-09-28T10:01:00.000Z')).toBe(0)
  })

  it('enforces token uniqueness and the user foreign key', () => {
    const sessions = createSessionRepository(database)
    const input = { id: 'session-1', userId: 'user-1', tokenHash: 'same', createdAt: '2026-09-28T08:00:00.000Z', expiresAt: '2026-09-29T08:00:00.000Z' }
    sessions.insert(input)
    expect(() => sessions.insert({ ...input, id: 'session-2' })).toThrow()
    expect(() => sessions.insert({ ...input, id: 'session-3', tokenHash: 'other', userId: 'missing' })).toThrow()
  })
})
