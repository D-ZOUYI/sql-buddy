import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAuditRepository } from '../db/audit'
import { openDatabase } from '../db/database'
import { migrateDatabase } from '../db/migrations'
import { createSessionRepository } from '../db/sessions'
import { createUserRepository } from '../db/users'
import { createAuthService } from '../auth/service'
import {
  E2E_ADMIN_PASSWORD,
  E2E_VISUAL_PASSWORD,
  prepareE2eDatabase,
} from './prepare-e2e'

const roots: string[] = []

const createRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'sql-buddy-e2e-'))
  roots.push(root)
  return root
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe.sequential('prepare-e2e database safety', () => {
  it('keeps production and unrelated test-results files while replacing only the E2E database set', async () => {
    const repositoryRoot = createRoot()
    const testResults = join(repositoryRoot, 'test-results')
    const productionPath = join(testResults, 'production.sqlite')
    const unrelatedPath = join(testResults, 'keep.txt')
    const e2ePath = join(testResults, 'sql-buddy-e2e.sqlite')

    mkdirSync(testResults, { recursive: true })
    writeFileSync(productionPath, 'production database')
    writeFileSync(unrelatedPath, 'do not remove')
    writeFileSync(e2ePath, 'stale database')
    writeFileSync(`${e2ePath}-wal`, 'stale wal')
    writeFileSync(`${e2ePath}-shm`, 'stale shm')

    const previousProductionPath = process.env.SQL_BUDDY_DB_PATH
    process.env.SQL_BUDDY_DB_PATH = productionPath
    try {
      const result = await prepareE2eDatabase({ repositoryRoot })

      expect(result.databasePath).toBe(resolve(testResults, 'sql-buddy-e2e.sqlite'))
      expect(readFileSync(productionPath, 'utf8')).toBe('production database')
      expect(readFileSync(unrelatedPath, 'utf8')).toBe('do not remove')
      expect(readFileSync(e2ePath).subarray(0, 16).toString()).not.toBe('stale database')
    } finally {
      if (previousProductionPath === undefined) delete process.env.SQL_BUDDY_DB_PATH
      else process.env.SQL_BUDDY_DB_PATH = previousProductionPath
    }
  })

  it('creates approved admin and visual learners that authenticate with the seeded passwords', async () => {
    const repositoryRoot = createRoot()
    const { databasePath } = await prepareE2eDatabase({ repositoryRoot })
    const database = openDatabase(databasePath)
    try {
      migrateDatabase(database)
      const users = createUserRepository(database)
      const sessions = createSessionRepository(database)
      const audit = createAuditRepository(database)
      const auth = createAuthService({ database, users, sessions, audit, clock: { now: () => new Date() } })

      await expect(auth.login({ username: '审核员', password: E2E_ADMIN_PASSWORD })).resolves.toMatchObject({
        user: { role: 'admin', status: 'approved' },
      })
      await expect(auth.login({ username: '视觉桌面', password: E2E_VISUAL_PASSWORD })).resolves.toMatchObject({
        user: { role: 'learner', status: 'approved' },
      })
      await expect(auth.login({ username: '视觉手机', password: E2E_VISUAL_PASSWORD })).resolves.toMatchObject({
        user: { role: 'learner', status: 'approved' },
      })
    } finally {
      if (database.isOpen) database.close()
    }
  })

  it('rebuilds the same fixed database on repeat runs instead of accumulating users', async () => {
    const repositoryRoot = createRoot()
    const first = await prepareE2eDatabase({ repositoryRoot })
    const firstDatabase = openDatabase(first.databasePath)
    try {
      const users = firstDatabase.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number }
      expect(users.count).toBe(3)
    } finally {
      firstDatabase.close()
    }

    const second = await prepareE2eDatabase({ repositoryRoot })
    expect(second.databasePath).toBe(first.databasePath)
    const secondDatabase = openDatabase(second.databasePath)
    try {
      const users = secondDatabase.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number }
      const sessions = secondDatabase.prepare('SELECT COUNT(*) AS count FROM sessions').get() as { count: number }
      expect(users.count).toBe(3)
      expect(sessions.count).toBe(2)
    } finally {
      secondDatabase.close()
    }
  })
})
