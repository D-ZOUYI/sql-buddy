import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type SqlBuddyDatabase } from './database'
import { migrateDatabase } from './migrations'
import { createAuditRepository } from './audit'
import { createUserRepository } from './users'

describe('audit repository', () => {
  let database: SqlBuddyDatabase

  beforeEach(() => {
    database = openDatabase(':memory:')
    migrateDatabase(database)
    const users = createUserRepository(database)
    for (const [id, username] of [['admin-1', 'Admin'], ['user-1', 'Learner']] as const) {
      users.insert({
        id,
        usernameDisplay: username,
        usernameKey: username.toLowerCase(),
        passwordSalt: 'salt',
        passwordHash: 'hash',
        role: id.startsWith('admin') ? 'admin' : 'learner',
        status: 'approved',
        applicationReason: 'practice',
        now: '2026-09-28T08:00:00.000Z',
      })
    }
  })

  afterEach(() => database.close())

  it('appends and lists target audit records chronologically', () => {
    const audit = createAuditRepository(database)
    audit.append({ id: 'audit-2', actorUserId: 'admin-1', targetUserId: 'user-1', action: 'rejected', reason: '补充信息', createdAt: '2026-09-28T09:00:00.000Z' })
    audit.append({ id: 'audit-1', actorUserId: 'admin-1', targetUserId: 'user-1', action: 'applied', reason: null, createdAt: '2026-09-28T08:00:00.000Z' })
    audit.append({ id: 'audit-other', actorUserId: 'admin-1', targetUserId: 'admin-1', action: 'approved', reason: null, createdAt: '2026-09-28T08:30:00.000Z' })

    expect(audit.listForTarget('user-1')).toEqual([
      { id: 'audit-1', actorUserId: 'admin-1', targetUserId: 'user-1', action: 'applied', reason: null, createdAt: '2026-09-28T08:00:00.000Z' },
      { id: 'audit-2', actorUserId: 'admin-1', targetUserId: 'user-1', action: 'rejected', reason: '补充信息', createdAt: '2026-09-28T09:00:00.000Z' },
    ])
  })

  it('enforces actor/target foreign keys and action checks', () => {
    const audit = createAuditRepository(database)
    expect(() => audit.append({ id: 'audit-1', actorUserId: 'missing', targetUserId: 'user-1', action: 'approved', reason: null, createdAt: '2026-09-28T08:00:00.000Z' })).toThrow()
    expect(() => audit.append({ id: 'audit-2', actorUserId: 'admin-1', targetUserId: 'user-1', action: 'unknown' as never, reason: null, createdAt: '2026-09-28T08:00:00.000Z' })).toThrow()
  })
})
