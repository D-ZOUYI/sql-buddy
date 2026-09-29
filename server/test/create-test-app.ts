import { randomUUID } from 'node:crypto'
import type { ServerConfig } from '../config.js'
import { createApiApp, type ApiApp } from '../app.js'
import { createAuditRepository, type AuditRepository } from '../db/audit.js'
import { openDatabase, type SqlBuddyDatabase } from '../db/database.js'
import { migrateDatabase } from '../db/migrations.js'
import { createSessionRepository, type SessionRepository } from '../db/sessions.js'
import { createUserRepository, type UserRepository } from '../db/users.js'
import { createAuthService, type AuthClock, type AuthService, type PublicUser } from '../auth/service.js'
import { hashPassword } from '../auth/password.js'
import { normalizeUsername } from '../auth/username.js'
import { createAdminService, type AdminService } from '../admin/service.js'
import { createProgressRepository, type ProgressRepository } from '../db/progress.js'
import { createProgressService, type ProgressService } from '../progress/service.js'
import type { UserStatus } from '../db/types.js'
import { createRequestLimiter, type RequestLimiter } from '../http/rate-limit.js'
import { getRequestContext, setRequestClientIp } from '../http/request-context.js'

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
  readonly admin: AdminService
  readonly progress: ProgressService
  readonly progressRepository: ProgressRepository
  readonly users: UserRepository
  readonly sessions: SessionRepository
  readonly audit: AuditRepository
  readonly limiter: RequestLimiter
  readonly clock: TestClock
  adminUser?: PublicUser
  adminCookie?: string
  register(input?: string | Partial<{
    username: string
    password: string
    confirmPassword: string
    reason: string
  }>): Promise<TestSession>
  loginCookie(input: { username: string; password: string } | string, password?: string): Promise<string>
  seedAdmin(input?: SeedAdminInput): Promise<TestSession & { readonly password: string }>
  seedUser(input?: SeedUserInput): Promise<TestSession & { readonly password: string }>
  seedApprovedUser(input?: Omit<SeedUserInput, 'status'>): Promise<TestSession & { readonly password: string }>
  seedPendingUser(input?: Omit<SeedUserInput, 'status'>): Promise<TestSession & { readonly password: string }>
  seedRejectedUser(input?: Omit<SeedUserInput, 'status'>): Promise<TestSession & { readonly password: string }>
  seedSuspendedUser(input?: Omit<SeedUserInput, 'status'>): Promise<TestSession & { readonly password: string }>
  close(): void
}

export interface TestAppOptions extends Partial<ServerConfig> {
  readonly loginLimit?: number
  readonly registerLimit?: number
  readonly limiter?: RequestLimiter
  readonly limiterWindowMs?: number
  readonly limiterNow?: () => number
  readonly clientIp?: string
}

export interface TestSession extends PublicUser {
  readonly response: Response
  readonly user: PublicUser
  readonly cookie: string
}

export interface SeedAdminInput {
  readonly username?: string
  readonly password?: string
  readonly reason?: string
  readonly status?: UserStatus
}

export interface SeedUserInput {
  readonly username?: string
  readonly password?: string
  readonly reason?: string
  readonly status?: UserStatus
  readonly role?: 'learner' | 'admin'
}

const readSession = async (response: Response): Promise<TestSession> => {
  const body = await response.clone().json() as { user?: PublicUser }
  if (!response.ok || body.user === undefined) throw new Error('test_session_request_failed')
  return {
    ...body.user,
    response,
    user: body.user,
    cookie: response.headers.get('set-cookie') ?? '',
  }
}

export const createTestApp = (overrides: TestAppOptions = {}): TestApp => {
  const database = openDatabase(':memory:')
  try {
    migrateDatabase(database)
    const {
      loginLimit,
      registerLimit,
      limiter: providedLimiter,
      limiterWindowMs = 15 * 60 * 1000,
      limiterNow,
      clientIp = 'test-client',
      ...configOverrides
    } = overrides
    const config: ServerConfig = {
      host: '127.0.0.1',
      port: 8787,
      databasePath: ':memory:',
      allowedOrigin: 'http://test.local',
      production: false,
      ...configOverrides,
    }
    const users = createUserRepository(database)
    const sessions = createSessionRepository(database)
    const audit = createAuditRepository(database)
    const clock = createClock('2026-09-28T08:00:00.000Z')
    const auth = createAuthService({ database, users, sessions, audit, clock })
    const admin = createAdminService({ database, users, audit, clock })
    const progressRepository = createProgressRepository(database)
    const progress = createProgressService({ database, progress: progressRepository, users, clock })
    const defaultLimiter = createRequestLimiter(
      loginLimit ?? 10,
      limiterWindowMs,
      limiterNow ?? (() => clock.now().getTime()),
    )
    const registerLimiter = registerLimit === undefined ? null : createRequestLimiter(
      registerLimit,
      limiterWindowMs,
      limiterNow ?? (() => clock.now().getTime()),
    )
    const limiter = providedLimiter ?? (registerLimit === undefined
      ? defaultLimiter
      : {
          consume(bucket: 'login' | 'register', ip: string, usernameKey: string): boolean {
            if (bucket === 'login') return defaultLimiter.consume(bucket, ip, usernameKey)
            return registerLimiter?.consume(bucket, ip, usernameKey) ?? false
          },
        })
    const apiApp = createApiApp({ config, auth, admin, progress, limiter })
    const app: ApiApp = async (request) => {
      if (getRequestContext(request) === undefined) setRequestClientIp(request, clientIp)
      return apiApp(request)
    }
    let closed = false
    let fixture: TestApp
    const register = async (input: Partial<{
      username: string
      password: string
      confirmPassword: string
      reason: string
    }> | string = {}): Promise<TestSession> => {
      const values = typeof input === 'string' ? { username: input } : input
      const password = values.password ?? '12345678'
      const response = await app(jsonRequest('/api/auth/register', 'POST', {
        username: values.username ?? 'SQL学员1',
        password,
        confirmPassword: values.confirmPassword ?? password,
        reason: values.reason ?? '测试学习 SQL',
      }, config))
      return readSession(response)
    }
    const loginCookie = async (
      input: { username: string; password: string } | string,
      password = '12345678',
    ): Promise<string> => {
      const credentials = typeof input === 'string' ? { username: input, password } : input
      const response = await app(jsonRequest('/api/auth/login', 'POST', credentials, config))
      const session = await readSession(response)
      return session.cookie
    }
    const seedUser = async (input: SeedUserInput = {}): Promise<TestSession & { readonly password: string }> => {
      const password = input.password ?? '12345678'
      const normalized = normalizeUsername((input.username ?? `TestUser${randomUUID().slice(0, 8)}`).trim())
      const storedPassword = await hashPassword(password)
      const id = randomUUID()
      const now = clock.now().toISOString()
      const status = input.status ?? 'approved'
      const role = input.role ?? 'learner'
      const reason = input.reason ?? '本地测试用户初始化'
      database.exec('BEGIN IMMEDIATE')
      try {
        users.insert({
          id,
          usernameDisplay: normalized.display,
          usernameKey: normalized.key,
          passwordSalt: storedPassword.salt,
          passwordHash: storedPassword.hash,
          role,
          status,
          applicationReason: reason,
          now,
        })
        audit.append({
          id: randomUUID(),
          actorUserId: id,
          targetUserId: id,
          action: 'applied',
          reason,
          createdAt: now,
        })
        if (status === 'approved') {
          audit.append({
            id: randomUUID(),
            actorUserId: id,
            targetUserId: id,
            action: 'approved',
            reason: null,
            createdAt: now,
          })
        } else if (role !== 'admin' && (status === 'rejected' || status === 'suspended')) {
          audit.append({
            id: randomUUID(),
            actorUserId: id,
            targetUserId: id,
            action: status,
            reason,
            createdAt: now,
          })
        }
        database.exec('COMMIT')
      } catch (error) {
        if (database.isTransaction) database.exec('ROLLBACK')
        throw error
      }
      const session = await readSession(await app(jsonRequest('/api/auth/login', 'POST', {
        username: normalized.display,
        password,
      }, config)))
      if (role === 'admin') {
        fixture.adminUser = session.user
        fixture.adminCookie = session.cookie
      }
      return { ...session, password }
    }
    const seedAdmin = async (input: SeedAdminInput = {}): Promise<TestSession & { readonly password: string }> =>
      seedUser({ ...input, role: 'admin', reason: input.reason ?? '本地测试管理员初始化' })
    const seedApprovedUser = (input: Omit<SeedUserInput, 'status'> = {}) =>
      seedUser({ ...input, status: 'approved', role: input.role ?? 'learner' })
    const seedPendingUser = (input: Omit<SeedUserInput, 'status'> = {}) =>
      seedUser({ ...input, status: 'pending', role: input.role ?? 'learner' })
    const seedRejectedUser = (input: Omit<SeedUserInput, 'status'> = {}) =>
      seedUser({ ...input, status: 'rejected', role: input.role ?? 'learner' })
    const seedSuspendedUser = (input: Omit<SeedUserInput, 'status'> = {}) =>
      seedUser({ ...input, status: 'suspended', role: input.role ?? 'learner' })
    fixture = {
      app,
      database,
      config,
      auth,
      admin,
      progress,
      progressRepository,
      users,
      sessions,
      audit,
      limiter,
      clock,
      register,
      loginCookie,
      seedAdmin,
      seedUser,
      seedApprovedUser,
      seedPendingUser,
      seedRejectedUser,
      seedSuspendedUser,
      close() {
        if (!closed && database.isOpen) {
          closed = true
          database.close()
        }
      },
    }
    return fixture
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
