import type { ServerConfig } from '../config.js'
import { createApiApp, type ApiApp } from '../app.js'
import { createAuditRepository, type AuditRepository } from '../db/audit.js'
import { openDatabase, type SqlBuddyDatabase } from '../db/database.js'
import { migrateDatabase } from '../db/migrations.js'
import { createSessionRepository, type SessionRepository } from '../db/sessions.js'
import { createUserRepository, type UserRepository } from '../db/users.js'
import { createAuthService, type AuthClock, type AuthService } from '../auth/service.js'

export interface TestClock extends AuthClock {
  set(value: string | Date): void
  advance(milliseconds: number): void
}

const createClock = (initial: string): TestClock => {
  let current = new Date(initial)
  return {
    now: () => new Date(current),
    set(value) {
      const next = typeof value === 'string' ? new Date(value) : new Date(value)
      if (Number.isNaN(next.getTime())) throw new Error('invalid_test_time')
      current = next
    },
    advance(milliseconds) {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

export interface TestApp {
  readonly app: ApiApp
  readonly database: SqlBuddyDatabase
  readonly config: ServerConfig
  readonly auth: AuthService
  readonly users: UserRepository
  readonly sessions: SessionRepository
  readonly audit: AuditRepository
  readonly clock: TestClock
  close(): void
}

export const createTestApp = (overrides: Partial<ServerConfig> = {}): TestApp => {
  const database = openDatabase(':memory:')
  try {
    migrateDatabase(database)
    const config: ServerConfig = {
      host: '127.0.0.1',
      port: 8787,
      databasePath: ':memory:',
      allowedOrigin: 'http://test.local',
      production: false,
      ...overrides,
    }
    const users = createUserRepository(database)
    const sessions = createSessionRepository(database)
    const audit = createAuditRepository(database)
    const clock = createClock('2026-09-28T08:00:00.000Z')
    const auth = createAuthService({ database, users, sessions, audit, clock })
    const app = createApiApp({ config, auth })
    let closed = false
    return {
      app,
      database,
      config,
      auth,
      users,
      sessions,
      audit,
      clock,
      close() {
        if (!closed && database.isOpen) {
          closed = true
          database.close()
        }
      },
    }
  } catch (error) {
    if (database.isOpen) database.close()
    throw error
  }
}

export const jsonRequest = (path: string, method: string, body: unknown, config: Pick<ServerConfig, 'allowedOrigin'> = { allowedOrigin: 'http://test.local' }): Request => {
  const headers = new Headers({
    origin: config.allowedOrigin,
    'content-type': 'application/json',
  })
  return new Request(`http://test${path}`, {
    method,
    headers,
    body: JSON.stringify(body),
  })
}
