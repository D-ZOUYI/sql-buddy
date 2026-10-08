import { afterEach, describe, expect, it } from 'vitest'
import { createInitialProgress, recordSubmission } from '../../src/progress/rules'
import type { ProgressState } from '../../src/progress/types'
import { claimDailyQuests } from '../../src/progress/quests/daily-quests'
import { createProgressService, ProgressDomainError, type ProgressServiceDependencies } from './service'
import type { ProgressRepository } from '../db/progress'
import { createTestApp } from '../test/create-test-app'

const fixtures: Array<ReturnType<typeof createTestApp>> = []

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.close()
})

const approvedUser = async () => {
  const fixture = createTestApp()
  fixtures.push(fixture)
  const seeded = await fixture.seedUser({ username: `Approved${fixtures.length}`, status: 'approved' })
  return { fixture, seeded }
}

describe('progress service', () => {
  it('persists and reloads one proven daily task reward without changing schema version', async () => {
    const { fixture, seeded } = await approvedUser()
    const initial = fixture.progress.load(seeded.user.id)
    let state = initial.state
    for (const questionId of ['filter-1', 'filter-2']) state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-28' })
    const learned = fixture.progress.save(seeded.user.id, initial.revision, state)
    const reward = claimDailyQuests(learned.state, '2026-09-28')
    const saved = fixture.progress.save(seeded.user.id, learned.revision, reward.state)
    expect(saved.state.version).toBe(2)
    expect(saved.state.gems).toBe(15)
    expect(saved.state.xp).toBe(30)
    expect(fixture.progress.load(seeded.user.id)).toEqual(saved)
    expect(claimDailyQuests(saved.state, '2026-09-28').reason).toBe('already-claimed')
    expect(() => fixture.progress.save(seeded.user.id, learned.revision, reward.state)).toThrowError(expect.objectContaining({ code: 'progress_conflict' }))
  })

  it('rejects balanced task rewards that lack two distinct correct question records', async () => {
    const { fixture, seeded } = await approvedUser()
    const initial = fixture.progress.load(seeded.user.id)
    const key = 'quest:2026-09-28'
    const candidate = { ...initial.state, gems: 5, ledger: { ...initial.state.ledger, [key]: { key, kind: 'quest', date: '2026-09-28', xp: 0, gems: 5, freezes: 0 } } }
    expect(() => fixture.progress.save(seeded.user.id, 0, candidate)).toThrowError(expect.objectContaining({ code: 'invalid_progress_state' }))
    expect(fixture.progress.load(seeded.user.id)).toEqual(initial)
  })

  it('rejects altered task prices without corrupting an existing successful snapshot', async () => {
    const { fixture, seeded } = await approvedUser()
    const initial = fixture.progress.load(seeded.user.id)
    let state = initial.state
    for (const questionId of ['filter-1', 'filter-2']) state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-28' })
    state = claimDailyQuests(state, '2026-09-28').state
    const key = 'quest:2026-09-28'
    expect(() => fixture.progress.save(seeded.user.id, 0, { ...state, gems: state.gems + 5, ledger: { ...state.ledger, [key]: { ...state.ledger[key], gems: 10 } } })).toThrowError(expect.objectContaining({ code: 'invalid_progress_state' }))
    expect(fixture.progress.load(seeded.user.id)).toEqual(initial)
  })
  it('lazily creates one Beijing-dated initial snapshot and converges concurrent loads', async () => {
    const { fixture, seeded } = await approvedUser()

    const envelopes = await Promise.all([
      fixture.progress.load(seeded.user.id),
      fixture.progress.load(seeded.user.id),
      fixture.progress.load(seeded.user.id),
    ])

    expect(envelopes[0]).toEqual({
      state: createInitialProgress('2026-09-28'),
      revision: 0,
      importChoice: null,
      isInitial: true,
    })
    expect(envelopes[1]).toEqual(envelopes[0])
    expect(envelopes[2]).toEqual(envelopes[0])
    expect(fixture.database.prepare('SELECT COUNT(*) AS count FROM progress_snapshots').get()).toEqual({ count: 1 })
  })

  it('rejects every non-approved account at the service boundary', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    for (const status of ['pending', 'rejected', 'suspended'] as const) {
      const seeded = await fixture.seedUser({ username: `Denied${status}`, status })
      expect(() => fixture.progress.load(seeded.user.id)).toThrowError(
        expect.objectContaining({ code: 'account_not_approved' }),
      )
    }
  })

  it('increments once, owns the revision, and rejects stale writers without overwriting', async () => {
    const { fixture, seeded } = await approvedUser()
    const initial = fixture.progress.load(seeded.user.id)
    const candidate = { ...initial.state, lastRoute: '/learn', revision: 999 }
    const saved = fixture.progress.save(seeded.user.id, initial.revision, candidate)

    expect(saved.revision).toBe(1)
    expect(saved.state.revision).toBe(1)
    expect(saved.state.lastRoute).toBe('/learn')
    expect(() => fixture.progress.save(seeded.user.id, initial.revision, {
      ...initial.state,
      lastRoute: '/stale',
    })).toThrowError(expect.objectContaining({ code: 'progress_conflict' }))
    expect(fixture.progress.load(seeded.user.id).state.lastRoute).toBe('/learn')
  })

  it('rolls back a guarded write when the repository fails after mutating SQLite', async () => {
    const { fixture, seeded } = await approvedUser()
    const initial = fixture.progress.load(seeded.user.id)
    const before = fixture.progressRepository.findByUser(seeded.user.id)
    if (before === null) throw new Error('missing_test_snapshot')
    const real = fixture.progressRepository
    const failingRepository: ProgressRepository = {
      findByUser: (userId) => real.findByUser(userId),
      insertInitial: (snapshot) => real.insertInitial(snapshot),
      updateGuarded: (snapshot, expectedRevision) => {
        const changed = real.updateGuarded(snapshot, expectedRevision)
        if (changed) throw new Error('injected_after_update')
        return changed
      },
      decideImportGuarded: (snapshot, expectedRevision) => real.decideImportGuarded(snapshot, expectedRevision),
    }
    const dependencies: ProgressServiceDependencies = {
      database: fixture.database,
      progress: failingRepository,
      users: fixture.users,
      clock: fixture.clock,
    }
    const failingService = createProgressService(dependencies)

    expect(() => failingService.save(seeded.user.id, initial.revision, {
      ...initial.state,
      lastRoute: '/rolled-back',
    })).toThrowError(new ProgressDomainError('internal_error'))
    expect(fixture.database.isTransaction).toBe(false)
    expect(fixture.progressRepository.findByUser(seeded.user.id)).toEqual(before)
  })

  it('rejects invalid and oversized states without mutating the snapshot', async () => {
    const { fixture, seeded } = await approvedUser()
    const initial = fixture.progress.load(seeded.user.id)

    expect(() => fixture.progress.save(seeded.user.id, 0, { version: 1 })).toThrowError(
      expect.objectContaining({ code: 'invalid_progress_state' }),
    )
    expect(() => fixture.progress.save(seeded.user.id, 0, {
      ...initial.state,
      lastRoute: 'x'.repeat(1_100_000),
    })).toThrowError(expect.objectContaining({ code: 'progress_too_large' }))
    expect(fixture.progress.load(seeded.user.id)).toEqual(initial)
  })

  it('allows local import only once on untouched cloud state and preserves cloud state for cloud choice', async () => {
    const { fixture, seeded } = await approvedUser()
    const initial = fixture.progress.load(seeded.user.id)
    const imported = recordSubmission(initial.state, {
      questionId: 'filter-1',
      correct: true,
      localDate: '2026-09-28',
    })

    const local = fixture.progress.decideImport(seeded.user.id, 'local', imported)
    expect(local.revision).toBe(1)
    expect(local.importChoice).toBe('local')
    expect(local.isInitial).toBe(false)
    expect(() => fixture.progress.decideImport(seeded.user.id, 'cloud')).toThrowError(
      expect.objectContaining({ code: 'import_already_decided' }),
    )

    const cloudUser = await fixture.seedUser({ username: 'CloudChoice', status: 'approved' })
    const cloudInitial = fixture.progress.load(cloudUser.user.id)
    const cloud = fixture.progress.decideImport(cloudUser.user.id, 'cloud')
    expect(cloud).toEqual({ ...cloudInitial, importChoice: 'cloud', isInitial: true })
  })

  it('resets with a new initial state and preserves import decision', async () => {
    const { fixture, seeded } = await approvedUser()
    const initial = fixture.progress.load(seeded.user.id)
    const cloud = fixture.progress.decideImport(seeded.user.id, 'cloud')
    const reset = fixture.progress.reset(seeded.user.id, cloud.revision)

    expect(reset.revision).toBe(1)
    expect(reset.importChoice).toBe('cloud')
    expect(reset.state).toEqual({ ...createInitialProgress('2026-09-28'), revision: 1 })
    expect(reset.isInitial).toBe(false)
    expect(() => fixture.progress.reset(seeded.user.id, initial.revision)).toThrowError(
      expect.objectContaining({ code: 'progress_conflict' }),
    )
  })

  it('maps malformed stored snapshots to a stable domain error without leaking payloads', async () => {
    const { fixture, seeded } = await approvedUser()
    fixture.database.prepare(`
      INSERT INTO progress_snapshots(user_id, schema_version, revision, payload_json, import_choice, import_decided_at, updated_at)
      VALUES (?, ?, ?, ?, NULL, NULL, ?)
    `).run(seeded.user.id, 2, 0, '{not-json', fixture.clock.now().toISOString())

    expect(() => fixture.progress.load(seeded.user.id)).toThrowError(
      new ProgressDomainError('invalid_progress_snapshot'),
    )
  })

  it('wins exactly one decision under repeated concurrent calls', async () => {
    const { fixture, seeded } = await approvedUser()
    const initial = fixture.progress.load(seeded.user.id)
    const candidate: ProgressState = { ...initial.state, lastRoute: '/local' }

    const results = await Promise.allSettled([
      Promise.resolve().then(() => fixture.progress.decideImport(seeded.user.id, 'local', candidate)),
      Promise.resolve().then(() => fixture.progress.decideImport(seeded.user.id, 'cloud')),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    const final = fixture.progress.load(seeded.user.id)
    expect(final.importChoice).toBeDefined()
  })
})
