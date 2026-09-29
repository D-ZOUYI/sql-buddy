import { afterEach, describe, expect, it } from 'vitest'
import { createAuditRepository } from '../db/audit'
import { openDatabase } from '../db/database'
import { migrateDatabase } from '../db/migrations'
import { createUserRepository } from '../db/users'
import { createAdminService, type AdminService } from './service'

const now = '2026-09-28T08:00:00.000Z'

const createFixture = (): {
  database: ReturnType<typeof openDatabase>
  users: ReturnType<typeof createUserRepository>
  audit: ReturnType<typeof createAuditRepository>
  admin: AdminService
} => {
  const database = openDatabase(':memory:')
  migrateDatabase(database)
  const users = createUserRepository(database)
  const audit = createAuditRepository(database)
  const clock = { now: () => new Date(now) }
  const admin = createAdminService({ database, users, audit, clock })
  return { database, users, audit, admin }
}

const seedUser = (
  fixture: ReturnType<typeof createFixture>,
  input: { id: string; role?: 'learner' | 'admin'; status?: 'pending' | 'approved' | 'rejected' | 'suspended' },
): void => {
  fixture.users.insert({
    id: input.id,
    usernameDisplay: input.id,
    usernameKey: input.id,
    passwordSalt: 'AAAAAAAAAAAAAAAAAAAAAA',
    passwordHash: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    role: input.role ?? 'learner',
    status: input.status ?? 'pending',
    applicationReason: '学习 SQL',
    now,
  })
  fixture.audit.append({
    id: `${input.id}-applied`,
    actorUserId: input.id,
    targetUserId: input.id,
    action: 'applied',
    reason: '学习 SQL',
    createdAt: now,
  })
}

describe('admin service', () => {
  const fixtures: Array<ReturnType<typeof createFixture>> = []

  afterEach(() => {
    for (const fixture of fixtures.splice(0)) fixture.database.close()
  })

  it('lists and details only public admin fields in repository order', () => {
    const fixture = createFixture()
    fixtures.push(fixture)
    seedUser(fixture, { id: 'admin-1', role: 'admin', status: 'approved' })
    seedUser(fixture, { id: 'learner-1' })

    expect(fixture.admin.list()).toEqual([
      expect.objectContaining({ id: 'admin-1', status: 'approved', createdAt: now }),
      expect.objectContaining({ id: 'learner-1', status: 'pending' }),
    ])
    expect(fixture.admin.list('pending')).toHaveLength(1)
    expect(fixture.admin.detail('learner-1').audit.map((entry) => entry.action)).toEqual(['applied'])
    expect(JSON.stringify(fixture.admin.detail('learner-1').user)).not.toContain('password')
    expect(JSON.stringify(fixture.admin.detail('learner-1').user)).not.toContain('usernameKey')
  })

  it('approves pending applications and appends an audit atomically', () => {
    const fixture = createFixture()
    fixtures.push(fixture)
    seedUser(fixture, { id: 'admin-1', role: 'admin', status: 'approved' })
    seedUser(fixture, { id: 'learner-1' })

    const user = fixture.admin.approve('admin-1', 'learner-1')

    expect(user.status).toBe('approved')
    expect(fixture.audit.listForTarget('learner-1').map((entry) => entry.action)).toEqual(['applied', 'approved'])
    expect(fixture.audit.listForTarget('learner-1')[1]).toMatchObject({
      actorUserId: 'admin-1',
      reason: null,
      createdAt: now,
    })
  })

  it('requires trimmed bounded reasons and stores them for rejection and suspension', () => {
    const fixture = createFixture()
    fixtures.push(fixture)
    seedUser(fixture, { id: 'admin-1', role: 'admin', status: 'approved' })
    seedUser(fixture, { id: 'pending-1' })
    seedUser(fixture, { id: 'approved-1', status: 'approved' })

    expect(() => fixture.admin.reject('admin-1', 'pending-1', '   ')).toThrowError(expect.objectContaining({ code: 'reason_required' }))
    expect(() => fixture.admin.reject('admin-1', 'pending-1', 'x'.repeat(501))).toThrowError(expect.objectContaining({ code: 'invalid_reason' }))
    expect(fixture.admin.reject('admin-1', 'pending-1', '  资料不足  ').rejectionReason).toBe('资料不足')
    expect(fixture.admin.suspend('admin-1', 'approved-1', '  暂停核查  ').rejectionReason).toBe('暂停核查')
  })

  it('permits only legal transitions and does not append an audit for illegal ones', () => {
    const fixture = createFixture()
    fixtures.push(fixture)
    seedUser(fixture, { id: 'admin-1', role: 'admin', status: 'approved' })
    seedUser(fixture, { id: 'pending-1' })

    expect(() => fixture.admin.restore('admin-1', 'pending-1')).toThrowError(expect.objectContaining({ code: 'invalid_status_transition' }))
    expect(fixture.audit.listForTarget('pending-1')).toHaveLength(1)
  })

  it('rolls back status and audit together when audit append fails', () => {
    const fixture = createFixture()
    fixtures.push(fixture)
    seedUser(fixture, { id: 'admin-1', role: 'admin', status: 'approved' })
    seedUser(fixture, { id: 'pending-1' })
    const failingAdmin = createAdminService({
      database: fixture.database,
      users: fixture.users,
      audit: { ...fixture.audit, append: () => { throw new Error('controlled audit failure') } },
      clock: { now: () => new Date(now) },
    })

    expect(() => failingAdmin.approve('admin-1', 'pending-1')).toThrow()
    expect(fixture.users.findById('pending-1')?.status).toBe('pending')
    expect(fixture.audit.listForTarget('pending-1')).toHaveLength(1)
  })
})
