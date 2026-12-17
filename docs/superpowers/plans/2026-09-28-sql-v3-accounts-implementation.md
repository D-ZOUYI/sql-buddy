# SQL 搭子第三版账号系统 Implementation Plan

## 执行结果（2026-09-30）

任务 1–13 已实现并通过规格审查、代码质量审查和最终回归。采用已批准的 Node.js + SQLite 方案，未引入 Supabase。

- `npm test`：前端 430 项、服务端 163 项通过。
- `npm run build`：前后端类型检查及构建通过。
- `npm run coverage`：通过；行覆盖率前端 95.52%、服务端 87.15%。
- `npm run e2e`：桌面及 390px 手机端 39 项通过；1 项手机专用测试在桌面端按设计跳过。
- 已构建生产服务冒烟验证通过：页面与健康接口 200，未登录进度接口 401 且禁止缓存。
- SQLite 关闭后备份/恢复演练通过，账号、审核记录与学习进度保持一致。
- 终审发现的跨标签账号串写、管理员身份重挂载、请求超时、账号响应缓存和启动失败退出状态问题均已修复并加入回归测试。

运行和初始化管理员步骤见 `README.md`。原有视觉计划、默认 Playwright 配置及未跟踪视觉测试未纳入本版提交。当前保留 `feature/sql-learning-mvp` 分支，尚未合并或推送。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为现有 SQL 学习网站加入 Node.js + SQLite 真实账号、人工审核、跨设备进度与受保护管理后台。

**Architecture:** React 前端继续负责现有做题交互；同仓库 Node.js 服务提供同源 `/api`、生产静态文件和 SQLite 持久化。最外层 `AuthProvider` 先恢复会话，只有 `approved` 用户才挂载学习与远程 `ProgressProvider`；进度写入使用修订号乐观锁，旧 localStorage 只在用户明确选择后导入。

**Tech Stack:** React 19、TypeScript 5.9、Vite 8、Node.js 22.22+ 内置 `node:http` / `node:crypto` / `node:sqlite`、Vitest 4、Testing Library、Playwright。

---

## File map

新增服务端文件按职责拆分，禁止将路由、SQL 和密码逻辑堆进一个入口：

- `server/index.ts`：启动 API 与生产静态服务。
- `server/app.ts`：组合路由、中间件和错误映射，返回可直接测试的 Fetch 风格 handler。
- `server/config.ts`：环境配置与生产约束。
- `server/http/`：Node 适配器、JSON、Cookie、Origin 与限流工具。
- `server/db/`：SQLite 连接、迁移和 users/sessions/progress/audit 仓储。
- `server/auth/`：用户名、密码、会话与认证服务。
- `server/admin/`：审核状态转换服务。
- `server/routes/`：auth、admin、progress API。
- `server/scripts/create-admin.ts`：交互式初始化管理员。
- `src/api/`：统一 JSON 请求、错误映射和会话失效通知。
- `src/auth/`：前端 API、Provider、账号卡、状态页、账号菜单。
- `src/admin/`：审核表格、详情与操作对话框。
- `src/progress/remote/`：进度 API、云端协调器、缓存和首次导入。

现有 `src/progress/` 规则保持纯函数；服务端快照校验复用现有 `isProgressStateV2`，不复制奖励公式。当前工作树已有未提交的 `playwright.config.ts`、`e2e/visual-refresh.spec.ts` 和视觉计划改动；执行时只能增量修改重叠文件，不能覆盖或清理这些改动。

### Task 1: Add the Node server toolchain and health endpoint

**Files:**
- Modify: `package.json`
- Modify: `vite.config.ts`
- Modify: `.gitignore`
- Create: `tsconfig.server.json`
- Create: `vitest.server.config.ts`
- Create: `server/config.ts`
- Create: `server/app.ts`
- Create: `server/index.ts`
- Create: `server/http/node-adapter.ts`
- Test: `server/app.test.ts`

- [x] **Step 1: Write the failing server smoke test**

```ts
// server/app.test.ts
import { describe, expect, it } from 'vitest'
import { createApiApp } from './app'

describe('API app', () => {
  it('reports a JSON health result', async () => {
    const response = await createApiApp()(new Request('http://localhost/api/health'))
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ ok: true, service: 'sql-buddy-api' })
  })

  it('does not expose unknown endpoints', async () => {
    const response = await createApiApp()(new Request('http://localhost/api/missing'))
    expect(response.status).toBe(404)
  })
})
```

- [x] **Step 2: Run the test and verify the missing module failure**

Run: `npx vitest run --config vitest.server.config.ts server/app.test.ts`

Expected: FAIL because `vitest.server.config.ts` and `server/app.ts` do not exist.

- [x] **Step 3: Install only the development tooling needed to run and bundle TypeScript server code**

Run: `npm install --save-dev @types/node concurrently tsx tsup`

Update scripts to keep the original commands recognizable:

```json
{
  "scripts": {
    "dev": "concurrently -k -n web,api \"npm:dev:web -- --host 127.0.0.1\" \"npm:dev:api\"",
    "dev:web": "vite",
    "dev:api": "tsx watch server/index.ts",
    "build": "tsc -b && tsc -p tsconfig.server.json --noEmit && vite build && tsup server/index.ts --format esm --platform node --out-dir dist-server --clean",
    "start": "node dist-server/index.js",
    "test": "npm run test:client && npm run test:server",
    "test:client": "vitest run",
    "test:server": "vitest run --config vitest.server.config.ts",
    "test:watch": "vitest",
    "coverage": "npm run coverage:client && npm run coverage:server",
    "coverage:client": "vitest run --coverage --coverage.reportsDirectory=coverage/client",
    "coverage:server": "vitest run --config vitest.server.config.ts --coverage --coverage.reportsDirectory=coverage/server",
    "e2e": "playwright test"
  }
}
```

- [x] **Step 4: Add the minimal server configuration, handler and Node adapter**

```ts
// server/config.ts
import { resolve } from 'node:path'

export interface ServerConfig {
  readonly host: string
  readonly port: number
  readonly databasePath: string
  readonly allowedOrigin: string
  readonly production: boolean
}

export const readServerConfig = (env: NodeJS.ProcessEnv = process.env): ServerConfig => {
  const port = Number(env.SQL_BUDDY_PORT ?? 8787)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('invalid_server_port')
  const allowedOrigin = env.SQL_BUDDY_ALLOWED_ORIGIN ?? 'http://127.0.0.1:5173'
  if (new URL(allowedOrigin).origin !== allowedOrigin) throw new Error('invalid_allowed_origin')
  return {
    host: env.SQL_BUDDY_HOST ?? '127.0.0.1',
    port,
    databasePath: resolve(env.SQL_BUDDY_DB_PATH ?? 'data/sql-buddy.sqlite'),
    allowedOrigin,
    production: env.NODE_ENV === 'production',
  }
}
```

```ts
// server/app.ts
export type ApiApp = (request: Request) => Promise<Response>

const json = (body: unknown, status = 200): Response => Response.json(body, { status })

export const createApiApp = (): ApiApp => async (request) => {
  const { pathname } = new URL(request.url)
  if (request.method === 'GET' && pathname === '/api/health') {
    return json({ ok: true, service: 'sql-buddy-api' })
  }
  return json({ error: { code: 'not_found', message: '接口不存在' } }, 404)
}
```

```ts
// server/http/node-adapter.ts
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import type { ApiApp } from '../app.js'

export const handleNodeRequest = async (
  app: ApiApp,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> => {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`)
  const body = request.method === 'GET' || request.method === 'HEAD'
    ? undefined
    : Readable.toWeb(request) as ReadableStream<Uint8Array>
  const webRequest = new Request(url, {
    method: request.method,
    headers: request.headers as HeadersInit,
    body,
    duplex: body ? 'half' : undefined,
  } as RequestInit)
  const webResponse = await app(webRequest)
  response.statusCode = webResponse.status
  webResponse.headers.forEach((value, name) => response.setHeader(name, value))
  response.end(Buffer.from(await webResponse.arrayBuffer()))
}
```

```ts
// server/index.ts
import { createServer } from 'node:http'
import { createApiApp } from './app.js'
import { readServerConfig } from './config.js'
import { handleNodeRequest } from './http/node-adapter.js'

const config = readServerConfig()
const app = createApiApp()
const server = createServer((request, response) => {
  void handleNodeRequest(app, request, response).catch(() => {
    response.statusCode = 500
    response.end(JSON.stringify({ error: { code: 'internal_error', message: '服务器暂时不可用' } }))
  })
})
server.listen(config.port, config.host)
```

Add `server.proxy['/api'] = 'http://127.0.0.1:8787'` to `vite.config.ts`; configure `vitest.server.config.ts` with `environment: 'node'`, `globals: true`, and `include: ['server/**/*.test.ts']`. Configure `tsconfig.server.json` with strict ES2023/Bundler type checking over `server/**/*.ts`. Add `data/`, `.env`, and `dist-server/` to `.gitignore`.

- [x] **Step 5: Run smoke tests and type/build checks**

Run: `npm run test:server -- server/app.test.ts`

Expected: 2 tests PASS.

Run: `npm run build`

Expected: client and server type checks pass; `dist/` and `dist-server/index.js` are created.

- [x] **Step 6: Commit the server skeleton**

```powershell
git add package.json package-lock.json vite.config.ts .gitignore tsconfig.server.json vitest.server.config.ts server
git commit -m "feat: add lightweight node server"
```

### Task 2: Create the SQLite schema and repositories

**Files:**
- Create: `server/db/database.ts`
- Create: `server/db/migrations.ts`
- Create: `server/db/types.ts`
- Create: `server/db/users.ts`
- Create: `server/db/sessions.ts`
- Create: `server/db/audit.ts`
- Test: `server/db/database.test.ts`
- Test: `server/db/users.test.ts`

- [x] **Step 1: Write failing repository tests**

```ts
// server/db/users.test.ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type SqlBuddyDatabase } from './database'
import { migrateDatabase } from './migrations'
import { createUserRepository } from './users'

describe('user repository', () => {
  let database: SqlBuddyDatabase
  beforeEach(() => { database = openDatabase(':memory:'); migrateDatabase(database) })
  afterEach(() => database.close())

  it('persists one unique normalized username', () => {
    const users = createUserRepository(database)
    users.insert({
      id: 'user-1', usernameDisplay: 'Sql搭子1', usernameKey: 'sql搭子1',
      passwordSalt: 'salt', passwordHash: 'hash', role: 'learner', status: 'pending',
      applicationReason: '我想系统练习 SQL', now: '2026-09-28T08:00:00.000Z',
    })
    expect(users.findByUsernameKey('sql搭子1')?.usernameDisplay).toBe('Sql搭子1')
    expect(() => users.insert({
      id: 'user-2', usernameDisplay: 'sql搭子1', usernameKey: 'sql搭子1',
      passwordSalt: 'salt', passwordHash: 'hash', role: 'learner', status: 'pending',
      applicationReason: '重复账号', now: '2026-09-28T08:01:00.000Z',
    })).toThrow()
  })
})
```

- [x] **Step 2: Run the repository test and verify it fails**

Run: `npm run test:server -- server/db/users.test.ts`

Expected: FAIL because the database modules do not exist.

- [x] **Step 3: Implement migrations and focused repositories**

```ts
// server/db/database.ts
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type SqlBuddyDatabase = DatabaseSync

export const openDatabase = (path: string): SqlBuddyDatabase => {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const database = new DatabaseSync(path)
  database.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  if (path !== ':memory:') database.exec('PRAGMA journal_mode = WAL;')
  return database
}
```

```ts
// server/db/migrations.ts
import type { SqlBuddyDatabase } from './database.js'

export const migrateDatabase = (database: SqlBuddyDatabase): void => database.exec(`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username_display TEXT NOT NULL,
    username_key TEXT NOT NULL UNIQUE,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('learner', 'admin')),
    status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')),
    application_reason TEXT NOT NULL,
    rejection_reason TEXT,
    created_at TEXT NOT NULL,
    application_submitted_at TEXT NOT NULL,
    status_updated_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT
  );
  CREATE TABLE IF NOT EXISTS progress_snapshots (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    schema_version INTEGER NOT NULL,
    revision INTEGER NOT NULL,
    payload_json TEXT NOT NULL,
    import_choice TEXT CHECK (import_choice IN ('local', 'cloud')),
    import_decided_at TEXT,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS review_audit (
    id TEXT PRIMARY KEY,
    actor_user_id TEXT NOT NULL REFERENCES users(id),
    target_user_id TEXT NOT NULL REFERENCES users(id),
    action TEXT NOT NULL CHECK (action IN ('applied', 'resubmitted', 'approved', 'rejected', 'suspended', 'restored')),
    reason TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS review_audit_target_idx ON review_audit(target_user_id, created_at);
  INSERT OR IGNORE INTO schema_migrations(version, applied_at)
  VALUES (1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
`)
```

Define `UserRole`, `UserStatus`, `UserRecord`, `SessionRecord`, and `AuditRecord` in `server/db/types.ts`. Implement repository methods with prepared, parameterized statements only:

```ts
export interface UserRepository {
  insert(input: NewUserRecord): void
  findById(id: string): UserRecord | null
  findByUsernameKey(usernameKey: string): UserRecord | null
  listByStatus(status?: UserStatus): readonly UserRecord[]
  updateApplication(id: string, reason: string, now: string): boolean
  transition(id: string, from: readonly UserStatus[], to: UserStatus, reason: string | null, now: string): boolean
}
```

Implement sessions as `insert`, `findActiveByTokenHash`, `revoke`, and `revokeAllForUser`; implement audit as `append` and `listForTarget`. Each row mapper must enumerate known columns instead of returning unchecked SQLite objects.

- [x] **Step 4: Run database tests**

Run: `npm run test:server -- server/db/database.test.ts server/db/users.test.ts`

Expected: schema creation, unique username and repository round trips PASS.

- [x] **Step 5: Commit database foundations**

```powershell
git add server/db
git commit -m "feat: add sqlite account schema"
```

### Task 3: Implement username and password security

**Files:**
- Create: `server/auth/username.ts`
- Create: `server/auth/password.ts`
- Test: `server/auth/username.test.ts`
- Test: `server/auth/password.test.ts`

- [x] **Step 1: Write failing domain tests**

```ts
// server/auth/username.test.ts
import { describe, expect, it } from 'vitest'
import { normalizeUsername } from './username'

describe('normalizeUsername', () => {
  it.each(['张三', 'SQL搭子2026', 'abc123'])('accepts %s', (value) => {
    expect(normalizeUsername(value).display).toBe(value)
  })
  it('uses a case-insensitive ASCII key', () => {
    expect(normalizeUsername('SQL搭子').key).toBe('sql搭子')
  })
  it.each(['A', '有 空格', 'name_', '🙂用户', '用户！'])('rejects %s', (value) => {
    expect(() => normalizeUsername(value)).toThrow('invalid_username')
  })
})
```

```ts
// server/auth/password.test.ts
import { describe, expect, it } from 'vitest'
import { hashPassword, validatePassword, verifyPassword } from './password'

describe('password security', () => {
  it('requires at least eight characters without composition rules', () => {
    expect(() => validatePassword('1234567')).toThrow('invalid_password')
    expect(validatePassword('12345678')).toBe('12345678')
    expect(validatePassword('纯中文密码也可以')).toBe('纯中文密码也可以')
  })
  it('hashes with a random salt and verifies without storing plaintext', async () => {
    const stored = await hashPassword('simple-pass')
    expect(stored.hash).not.toContain('simple-pass')
    await expect(verifyPassword('simple-pass', stored)).resolves.toBe(true)
    await expect(verifyPassword('wrong-pass', stored)).resolves.toBe(false)
  })
})
```

- [x] **Step 2: Verify both suites fail**

Run: `npm run test:server -- server/auth/username.test.ts server/auth/password.test.ts`

Expected: FAIL because both modules are missing.

- [x] **Step 3: Implement strict username normalization and scrypt hashing**

```ts
// server/auth/username.ts
const allowed = /^[\p{Script=Han}A-Za-z0-9]+$/u
const asciiLower = (value: string): string => value.replace(/[A-Z]/g, (letter) => letter.toLowerCase())

export interface NormalizedUsername { readonly display: string; readonly key: string }

export const normalizeUsername = (input: string): NormalizedUsername => {
  const display = input.normalize('NFKC')
  const length = Array.from(display).length
  if (length < 2 || length > 20 || !allowed.test(display)) throw new Error('invalid_username')
  return { display, key: asciiLower(display) }
}
```

```ts
// server/auth/password.ts
import { randomBytes, scrypt as callbackScrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(callbackScrypt)
const keyLength = 64
export interface StoredPassword { readonly salt: string; readonly hash: string }

export const validatePassword = (password: string): string => {
  if (Array.from(password).length < 8) throw new Error('invalid_password')
  return password
}

export const hashPassword = async (password: string): Promise<StoredPassword> => {
  validatePassword(password)
  const salt = randomBytes(16)
  const key = await scrypt(password, salt, keyLength) as Buffer
  return { salt: salt.toString('base64url'), hash: key.toString('base64url') }
}

export const verifyPassword = async (password: string, stored: StoredPassword): Promise<boolean> => {
  const actual = await scrypt(password, Buffer.from(stored.salt, 'base64url'), keyLength) as Buffer
  const expected = Buffer.from(stored.hash, 'base64url')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
```

- [x] **Step 4: Run focused and full server tests**

Run: `npm run test:server -- server/auth/username.test.ts server/auth/password.test.ts`

Expected: all username and password tests PASS.

- [x] **Step 5: Commit credential primitives**

```powershell
git add server/auth
git commit -m "feat: secure account credentials"
```

### Task 4: Add registration, login, logout and reapplication APIs

**Files:**
- Create: `server/http/json.ts`
- Create: `server/http/cookies.ts`
- Create: `server/auth/session.ts`
- Create: `server/auth/service.ts`
- Create: `server/routes/auth.ts`
- Create: `server/test/create-test-app.ts`
- Modify: `server/app.ts`
- Modify: `server/index.ts`
- Test: `server/routes/auth.test.ts`

- [x] **Step 1: Write the failing auth API flow**

```ts
// server/routes/auth.test.ts
import { describe, expect, it } from 'vitest'
import { createTestApp, jsonRequest } from '../test/create-test-app'

describe('auth routes', () => {
  it('registers pending, logs in, exposes session and logs out', async () => {
    const test = createTestApp()
    const registered = await test.app(jsonRequest('/api/auth/register', 'POST', {
      username: 'SQL学员1', password: '12345678', confirmPassword: '12345678', reason: '想练习查询',
    }))
    expect(registered.status).toBe(201)
    expect((await registered.json()).user.status).toBe('pending')
    const pendingCookie = registered.headers.get('set-cookie') ?? ''
    expect(pendingCookie).toContain('sql_buddy_session=')

    const pendingSession = await test.app(new Request('http://test/api/auth/session', { headers: { cookie: pendingCookie } }))
    expect((await pendingSession.json()).user.status).toBe('pending')
    await test.app(new Request('http://test/api/auth/logout', {
      method: 'POST', headers: { cookie: pendingCookie, origin: test.config.allowedOrigin },
    }))

    const login = await test.app(jsonRequest('/api/auth/login', 'POST', {
      username: 'sql学员1', password: '12345678',
    }))
    expect(login.status).toBe(200)
    const cookie = login.headers.get('set-cookie') ?? ''
    expect(cookie).toContain('sql_buddy_session=')
    expect(cookie).toContain('HttpOnly')

    const session = await test.app(new Request('http://test/api/auth/session', { headers: { cookie } }))
    expect((await session.json()).user.username).toBe('SQL学员1')

    const logout = await test.app(new Request('http://test/api/auth/logout', { method: 'POST', headers: { cookie } }))
    expect(logout.status).toBe(204)
    test.close()
  })

  it('returns the same error for an unknown user and a wrong password', async () => {
    const test = createTestApp()
    const response = await test.app(jsonRequest('/api/auth/login', 'POST', { username: '不存在', password: '12345678' }))
    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'invalid_credentials' } })
    test.close()
  })
})
```

- [x] **Step 2: Run the auth route test and verify it fails**

Run: `npm run test:server -- server/routes/auth.test.ts`

Expected: FAIL because the route and test factory modules are missing.

- [x] **Step 3: Implement opaque sessions and auth service**

```ts
// server/auth/session.ts
import { createHash, randomBytes, randomUUID } from 'node:crypto'

export const SESSION_COOKIE = 'sql_buddy_session'
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const hashSessionToken = (token: string): string => createHash('sha256').update(token).digest('base64url')
export const createSessionMaterial = (now: Date) => {
  const token = randomBytes(32).toString('base64url')
  return {
    id: randomUUID(), token, tokenHash: hashSessionToken(token),
    createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
  }
}
```

Define `AuthService` with exact methods and keep HTTP concerns outside it:

```ts
export interface AuthService {
  register(input: { username: string; password: string; confirmPassword: string; reason: string }): Promise<{ user: PublicUser; token: string; expiresAt: string }>
  login(input: { username: string; password: string }): Promise<{ user: PublicUser; token: string; expiresAt: string }>
  authenticate(token: string | null): { readonly user: PublicUser; readonly expiresAt: string } | null
  logout(token: string | null): void
  resubmit(userId: string, reason: string): PublicUser
}
```

Registration trims and requires a 1–500 character reason, rejects password mismatch with `password_mismatch`, hashes the password, inserts `role = learner/status = pending`, appends `applied` audit, and creates the pending user's 7-day session so refresh retains the waiting page. Login normalizes the username, verifies scrypt, uses one `invalid_credentials` error for both failure modes, and inserts a 7-day session. Authentication rejects expired/revoked sessions.

Add bounded JSON parsing in `server/http/json.ts` and exact Cookie serialization/parsing in `server/http/cookies.ts`. `Set-Cookie` must be `HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`, with `Secure` only when `config.production` is true.

- [x] **Step 4: Wire routes and test application dependencies**

`createApiApp` now accepts the dependencies available in this task:

```ts
export interface AppDependencies {
  readonly config: ServerConfig
  readonly auth: AuthService
}
```

Task 5 extends this interface with `admin: AdminService`, Task 6 adds `progress: ProgressService`, and Task 7 adds `limiter: RequestLimiter`. Each extension lands with the module that defines its type, so every intermediate commit type-checks.

`POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session`, and `PATCH /api/auth/application` delegate to `authRoutes`. The session response is `{ user: PublicUser | null, expiresAt: string | null }`; `PublicUser` contains only `id`, `username`, `role`, `status`, `applicationReason`, and `rejectionReason`.

`server/test/create-test-app.ts` opens `:memory:`, migrates it, builds real repositories/services with a fixed clock, and returns `{ app, database, config, auth, close }`; later tasks extend this fixture with `admin`, `progress`, seeded users and login helpers. `jsonRequest` sets `content-type: application/json` and the allowed `origin`.

The production branch in `server/index.ts` now opens the configured database, runs migrations, constructs repositories/services, and passes them to `createApiApp`. `SIGINT` and `SIGTERM` stop accepting requests, close the HTTP server, then close SQLite. No route imports a global database singleton.

- [x] **Step 5: Run auth, server and existing client tests**

Run: `npm run test:server -- server/routes/auth.test.ts`

Expected: auth flow, generic error, validation, logout and rejected-user resubmission PASS.

Run: `npm test`

Expected: existing client suite and new server suite PASS.

- [x] **Step 6: Commit auth APIs**

```powershell
git add server/app.ts server/index.ts server/http server/auth server/routes/auth.ts server/test
git commit -m "feat: add account registration and login"
```

### Task 5: Implement administrator review and bootstrap

**Files:**
- Create: `server/admin/service.ts`
- Create: `server/routes/admin.ts`
- Create: `server/scripts/create-admin.ts`
- Modify: `server/app.ts`
- Modify: `package.json`
- Test: `server/admin/service.test.ts`
- Test: `server/routes/admin.test.ts`

- [x] **Step 1: Write failing legal-transition and permission tests**

```ts
// server/admin/service.test.ts
it('requires a rejection reason and allows rejected users to return to pending', async () => {
  const test = createTestApp()
  const learner = await test.register('待审核用户')
  expect(() => test.admin.reject(test.adminUser.id, learner.id, '  ')).toThrow('reason_required')
  expect(test.admin.reject(test.adminUser.id, learner.id, '资料说明不足').status).toBe('rejected')
  expect(test.auth.resubmit(learner.id, '补充后的申请理由').status).toBe('pending')
  expect(test.audit.listForTarget(learner.id).map((row) => row.action)).toEqual(['applied', 'rejected', 'resubmitted'])
})
```

```ts
// server/routes/admin.test.ts
it('forbids learners and lets an admin approve a pending account', async () => {
  const test = createTestApp()
  const learner = await test.register('普通学员')
  const learnerCookie = await test.loginCookie('普通学员')
  expect((await test.app(new Request('http://test/api/admin/users', { headers: { cookie: learnerCookie } }))).status).toBe(403)
  const response = await test.app(new Request(`http://test/api/admin/users/${learner.id}/approve`, {
    method: 'POST', headers: { cookie: test.adminCookie, origin: test.config.allowedOrigin },
  }))
  expect(response.status).toBe(200)
  expect((await response.json()).user.status).toBe('approved')
  test.close()
})
```

- [x] **Step 2: Run both tests and verify failure**

Run: `npm run test:server -- server/admin/service.test.ts server/routes/admin.test.ts`

Expected: FAIL because admin services and routes are missing.

- [x] **Step 3: Implement explicit status transitions in transactions**

```ts
export interface AdminUser extends PublicUser {
  readonly createdAt: string
  readonly applicationSubmittedAt: string
  readonly statusUpdatedAt: string
}

export interface AdminService {
  list(status?: UserStatus): readonly AdminUser[]
  detail(userId: string): { readonly user: AdminUser; readonly audit: readonly AuditRecord[] }
  approve(actorId: string, userId: string): AdminUser
  reject(actorId: string, userId: string, reason: string): AdminUser
  suspend(actorId: string, userId: string, reason: string): AdminUser
  restore(actorId: string, userId: string): AdminUser
}
```

Allowed transitions are `pending → approved`, `pending → rejected`, `approved → suspended`, and `suspended → approved`. `reject` and `suspend` require trimmed 1–500 character reasons. Each transition and audit append run inside one `database.exec('BEGIN IMMEDIATE')` / commit / rollback boundary. Admin middleware requires both `role = admin` and `status = approved`; role is never accepted from a request body.

- [x] **Step 4: Add admin routes and interactive bootstrap command**

Routes use fixed action names and parameterized IDs. Add script:

```json
"admin:create": "tsx server/scripts/create-admin.ts",
"build": "tsc -b && tsc -p tsconfig.server.json --noEmit && vite build && tsup server/index.ts server/scripts/create-admin.ts --format esm --platform node --out-dir dist-server --clean"
```

`create-admin.ts` uses `node:readline/promises` for the username and a local `readSecret(prompt)` helper that temporarily enables raw TTY input, prints `*` per character, restores the original raw-mode state in `finally`, and handles Ctrl+C. It asks for the password twice, calls the same username/password helpers, inserts `role = admin/status = approved`, and refuses to overwrite an existing username. Password input must not be echoed or printed to logs; after creation print only the username and database path.

- [x] **Step 5: Run focused and full server tests**

Run: `npm run test:server -- server/admin/service.test.ts server/routes/admin.test.ts`

Expected: transition, audit, reason and permission tests PASS.

- [x] **Step 6: Commit administrator workflow**

```powershell
git add package.json server/admin server/routes/admin.ts server/scripts/create-admin.ts server/app.ts
git commit -m "feat: add administrator account review"
```

### Task 6: Add revision-safe progress and import APIs

**Files:**
- Create: `server/db/progress.ts`
- Create: `server/progress/service.ts`
- Create: `server/routes/progress.ts`
- Modify: `server/app.ts`
- Test: `server/progress/service.test.ts`
- Test: `server/routes/progress.test.ts`

- [x] **Step 1: Write failing progress concurrency tests**

```ts
// server/progress/service.test.ts
it('accepts one revision and rejects a stale device without overwriting', () => {
  const test = createApprovedTestUser()
  const first = test.progress.load(test.user.id)
  const next = { ...first.state, lastRoute: '#/stats' }
  const saved = test.progress.save(test.user.id, first.revision, next)
  expect(saved.revision).toBe(first.revision + 1)
  expect(() => test.progress.save(test.user.id, first.revision, { ...next, lastRoute: '#/learn' }))
    .toThrow('progress_conflict')
  expect(test.progress.load(test.user.id).state.lastRoute).toBe('#/stats')
})

it('records exactly one explicit import decision', () => {
  const test = createApprovedTestUser()
  const local = submitProgress(createInitialProgress('2026-09-28'), {
    questionId: 'filter-1', correct: true, localDate: '2026-09-28',
  }).state
  expect(test.progress.decideImport(test.user.id, 'local', local).importChoice).toBe('local')
  expect(() => test.progress.decideImport(test.user.id, 'cloud')).toThrow('import_already_decided')
})
```

- [x] **Step 2: Run and verify the missing service failure**

Run: `npm run test:server -- server/progress/service.test.ts server/routes/progress.test.ts`

Expected: FAIL because progress repository, service and routes are missing.

- [x] **Step 3: Implement snapshot validation and optimistic updates**

```ts
export interface ProgressEnvelope {
  readonly state: ProgressState
  readonly revision: number
  readonly importChoice: 'local' | 'cloud' | null
  readonly isInitial: boolean
}

export interface ProgressService {
  load(userId: string): ProgressEnvelope
  save(userId: string, baseRevision: number, candidate: unknown): ProgressEnvelope
  decideImport(userId: string, choice: 'local' | 'cloud', candidate?: unknown): ProgressEnvelope
  reset(userId: string, baseRevision: number): ProgressEnvelope
}
```

Use `isProgressStateV2` before every write. Reject JSON over 1 MiB. Inside `BEGIN IMMEDIATE`, re-read the current row, require `baseRevision === current.revision`, construct `{ ...candidate, revision: current.revision + 1 }`, validate again, and update with a guarded `WHERE user_id = ? AND revision = ?`. `load` lazily inserts `createInitialProgress(beijingDate(now()))` for approved users. `decideImport` requires `import_choice IS NULL`; local choice additionally requires an initial cloud row and a valid local snapshot.

- [x] **Step 4: Add approved-only API routes**

Implement:

```text
GET  /api/progress
PUT  /api/progress          { baseRevision, state }
POST /api/progress/import   { choice: "local", state } | { choice: "cloud" }
POST /api/progress/reset    { baseRevision }
```

Authentication must return `403 account_not_approved` for pending, rejected or suspended users. Conflict responses use `409` with `progress_conflict` or `import_already_decided`, never an unconditional last-write-wins update.

- [x] **Step 5: Run progress API and full server tests**

Run: `npm run test:server -- server/progress/service.test.ts server/routes/progress.test.ts`

Expected: load, import, reset, stale revision and authorization tests PASS.

- [x] **Step 6: Commit progress APIs**

```powershell
git add server/db/progress.ts server/progress server/routes/progress.ts server/app.ts
git commit -m "feat: add revision-safe cloud progress"
```

### Task 7: Harden HTTP boundaries and production serving

**Files:**
- Create: `server/http/origin.ts`
- Create: `server/http/rate-limit.ts`
- Create: `server/http/static.ts`
- Modify: `server/http/node-adapter.ts`
- Modify: `server/app.ts`
- Modify: `server/index.ts`
- Test: `server/http/security.test.ts`
- Test: `server/http/static.test.ts`

- [x] **Step 1: Write failing security tests**

```ts
it('rejects a state-changing request from another origin', async () => {
  const test = createTestApp()
  const response = await test.app(new Request('http://test/api/auth/register', {
    method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
    body: JSON.stringify({ username: '安全用户', password: '12345678', confirmPassword: '12345678', reason: '学习' }),
  }))
  expect(response.status).toBe(403)
  await expect(response.json()).resolves.toMatchObject({ error: { code: 'origin_forbidden' } })
  test.close()
})

it('rate limits repeated login attempts for one normalized username', async () => {
  const test = createTestApp({ loginLimit: 2 })
  await test.login('限流用户', '错误密码')
  await test.login('限流用户', '错误密码')
  expect((await test.login('限流用户', '错误密码')).status).toBe(429)
  test.close()
})
```

- [x] **Step 2: Run the security suite and verify failure**

Run: `npm run test:server -- server/http/security.test.ts server/http/static.test.ts`

Expected: FAIL because Origin, limiter and static helpers are absent.

- [x] **Step 3: Implement Origin, bounded bodies, request IDs and rate limiting**

```ts
export interface RequestLimiter {
  consume(bucket: 'login' | 'register', clientIp: string, usernameKey: string): boolean
}

export const createRequestLimiter = (limit: number, windowMs: number, now = Date.now): RequestLimiter => {
  const attempts = new Map<string, number[]>()
  return {
    consume(bucket, clientIp, usernameKey) {
      const key = `${bucket}:${clientIp}:${usernameKey}`
      const cutoff = now() - windowMs
      const recent = (attempts.get(key) ?? []).filter((time) => time > cutoff)
      if (recent.length >= limit) return false
      recent.push(now()); attempts.set(key, recent); return true
    },
  }
}
```

For `POST`, `PUT` and `PATCH`, require `Origin === config.allowedOrigin`; health and GET routes remain readable. Parse at most 1.1 MiB and return `413 body_too_large`. Generate a request ID with `randomUUID`, return it in `x-request-id`, and log only method/path/status/request ID—never body, Cookie, password, salt, hash or token.

The Node adapter passes `request.socket.remoteAddress ?? 'unknown'` in a non-user-controlled request context instead of trusting inbound forwarding headers.

- [x] **Step 4: Serve production assets without path traversal**

`server/http/static.ts` resolves files under `dist/`, rejects decoded paths escaping that root, maps known MIME types, serves `index.html` for `/`, and returns 404 for unknown assets. `server/index.ts` delegates `/api/*` to the API handler and other production requests to the static handler. Development remains Vite + API proxy.

- [x] **Step 5: Run all server tests and production smoke test**

Run: `npm run test:server`

Expected: auth, admin, progress, security and static suites PASS.

Run: `npm run build; $process = Start-Process node -ArgumentList 'dist-server/index.js' -PassThru -WindowStyle Hidden; try { Invoke-RestMethod http://127.0.0.1:8787/api/health } finally { Stop-Process -Id $process.Id }`

Expected: `{ ok: true, service: 'sql-buddy-api' }` and the helper process is stopped.

- [x] **Step 6: Commit hardened server delivery**

```powershell
git add server/http server/app.ts server/index.ts
git commit -m "feat: harden account api delivery"
```

### Task 8: Add the frontend auth client and provider

**Files:**
- Create: `src/api/client.ts`
- Test: `src/api/client.test.ts`
- Create: `src/auth/types.ts`
- Create: `src/auth/api.ts`
- Create: `src/auth/AuthProvider.tsx`
- Test: `src/auth/api.test.ts`
- Test: `src/auth/AuthProvider.test.tsx`

- [x] **Step 1: Write failing Provider tests with an injected fake client**

```tsx
it('restores a session before exposing authenticated content', async () => {
  const client = fakeAuthClient({ user: approvedUser })
  render(<AuthProvider client={client}><AuthProbe /></AuthProvider>)
  expect(screen.getByText('loading')).toBeInTheDocument()
  expect(await screen.findByText('approved:SQL学员')).toBeInTheDocument()
})

it('clears the user after logout', async () => {
  const client = fakeAuthClient({ user: approvedUser })
  render(<AuthProvider client={client}><AuthProbe /></AuthProvider>)
  await screen.findByText('approved:SQL学员')
  await userEvent.click(screen.getByRole('button', { name: '退出' }))
  expect(await screen.findByText('signed-out')).toBeInTheDocument()
})

it('uses an unexpired public profile cache only as an offline session', async () => {
  seedAccountCache({ user: approvedUser, expiresAt: '2026-10-01T00:00:00.000Z' })
  const client = failingAuthClient(new TypeError('Failed to fetch'))
  render(<AuthProvider client={client} now={() => new Date('2026-09-28T00:00:00.000Z')}><AuthProbe /></AuthProvider>)
  expect(await screen.findByText('approved:SQL学员:offline')).toBeInTheDocument()
})
```

- [x] **Step 2: Run and verify missing modules**

Run: `npm run test:client -- src/api/client.test.ts src/auth/api.test.ts src/auth/AuthProvider.test.tsx`

Expected: FAIL because `src/api/` and `src/auth/` do not exist.

- [x] **Step 3: Define stable client-side types and API error mapping**

```ts
export type AccountStatus = 'pending' | 'approved' | 'rejected' | 'suspended'
export type AccountRole = 'learner' | 'admin'
export interface AccountUser {
  readonly id: string
  readonly username: string
  readonly role: AccountRole
  readonly status: AccountStatus
  readonly applicationReason: string
  readonly rejectionReason: string | null
}
export type AuthState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'signed-out' }
  | { readonly kind: 'authenticated'; readonly user: AccountUser; readonly expiresAt: string; readonly offline: boolean }
  | { readonly kind: 'unavailable'; readonly message: string }
```

Create one shared transport and inject it into auth, admin and progress clients:

```ts
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message) }
  static fromResponse(status: number, value: unknown): ApiError {
    const error = typeof value === 'object' && value !== null && 'error' in value
      ? (value as { error?: { code?: unknown; message?: unknown } }).error
      : undefined
    const code = typeof error?.code === 'string' ? error.code : 'request_failed'
    const message = typeof error?.message === 'string' ? error.message : '请求失败，请稍后重试'
    return new ApiError(status, code, message)
  }
}

export interface ApiTransport {
  request<T>(path: string, init?: RequestInit): Promise<T>
  onAuthInvalidated(listener: (code: 'unauthorized' | 'account_not_approved') => void): () => void
}

export const createApiTransport = (fetcher: typeof fetch = fetch): ApiTransport => {
  const listeners = new Set<(code: 'unauthorized' | 'account_not_approved') => void>()
  return {
    async request<T>(path, init = {}) {
      const response = await fetcher(path, { ...init, credentials: 'same-origin' })
      const body = response.status === 204 ? null : await response.json()
      if (!response.ok) {
        const error = ApiError.fromResponse(response.status, body)
        if (error.code === 'unauthorized' || error.code === 'account_not_approved') {
          listeners.forEach((listener) => listener(error.code))
        }
        throw error
      }
      return body as T
    },
    onAuthInvalidated(listener) { listeners.add(listener); return () => listeners.delete(listener) },
  }
}
```

`createAuthApi(transport)` adds JSON content type for bodies and exposes `session`, `register`, `login`, `logout`, and `resubmit`.

- [x] **Step 4: Implement `AuthProvider` with no learning-state knowledge**

```ts
export interface AuthActions {
  register(input: RegisterInput): Promise<AccountUser>
  login(input: LoginInput): Promise<AccountUser>
  logout(): Promise<void>
  resubmit(reason: string): Promise<AccountUser>
  refresh(): Promise<void>
}

export interface AuthContextValue {
  readonly state: AuthState
  readonly actions: AuthActions
  readonly pending: boolean
  readonly error: string | null
}
```

On mount call `session()`. Each mutation serializes pending state, stores only the public user and expiry, and clears previous errors. Persist the last public session envelope under `sql-buddy-account-cache`; it contains no token or password. If startup fails only because the network is unavailable and the cached expiry is still in the future, restore it with `offline: true`; this permits the remote progress gate to show cached learning data read-only. A missing, malformed or expired cache remains signed out/unavailable.

Schedule a timeout for `expiresAt` that clears the authenticated state at expiry, and refresh the session when the browser returns online. Subscribe to the shared transport: `unauthorized` clears the session; `account_not_approved` refreshes the profile so a suspension or rejection replaces the learning UI. Logout clears the account cache, clears state, and calls `onSessionCleared(previousUserId)` in a `finally` block so stale in-memory progress and its per-user cache cannot survive a network error. `AuthProviderProps` defines `client`, `transport`, optional `onSessionCleared(userId)`, and injectable `now()` for expiry tests. Export `useAuth` with the same provider guard style as `useProgress`.

- [x] **Step 5: Run frontend auth tests and full client regression**

Run: `npm run test:client -- src/api/client.test.ts src/auth/api.test.ts src/auth/AuthProvider.test.tsx`

Expected: API mapping, bootstrap, login, resubmit and logout tests PASS.

Run: `npm run test:client`

Expected: all prior client tests remain PASS.

- [x] **Step 6: Commit auth state foundation**

```powershell
git add src/api src/auth
git commit -m "feat: add frontend account session state"
```

### Task 9: Add the centered auth card and route gate

**Files:**
- Create: `src/auth/AuthPage.tsx`
- Create: `src/auth/AuthForm.tsx`
- Create: `src/auth/AccountStatusPanel.tsx`
- Create: `src/auth/ApprovedApp.tsx`
- Modify: `src/app/hash-route.ts`
- Modify: `src/app/App.tsx`
- Modify: `src/app/accessibility.test.tsx`
- Modify: `src/styles/global.css`
- Test: `src/auth/AuthPage.test.tsx`
- Test: `src/app/hash-route.test.ts`
- Test: `src/app/App.test.tsx`

- [x] **Step 1: Write failing route and account-state tests**

```tsx
it('shows one card with login and registration tabs when signed out', async () => {
  renderAuthPage({ kind: 'signed-out' })
  expect(screen.getByRole('heading', { name: '登录 SQL 搭子' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('tab', { name: '注册' }))
  expect(screen.getByLabelText('申请理由')).toBeInTheDocument()
})

it('shows rejection reason and resubmission instead of learning content', () => {
  renderAuthPage({
    kind: 'authenticated',
    user: { ...learner, status: 'rejected', rejectionReason: '请补充学习目标' },
    expiresAt: '2026-10-01T00:00:00.000Z',
    offline: false,
  })
  expect(screen.getByText('请补充学习目标')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '重新提交申请' })).toBeInTheDocument()
  expect(screen.queryByText('学习路径')).not.toBeInTheDocument()
})
```

Extend hash-route tests with:

```ts
expect(parseHashRoute('#/auth')).toEqual({ kind: 'auth' })
expect(parseHashRoute('#/admin')).toEqual({ kind: 'admin' })
```

- [x] **Step 2: Run targeted tests and verify failure**

Run: `npm run test:client -- src/auth/AuthPage.test.tsx src/app/hash-route.test.ts src/app/App.test.tsx`

Expected: FAIL because account UI and new route kinds are absent.

- [x] **Step 3: Implement the approved route boundary**

```tsx
// src/auth/ApprovedApp.tsx
export const ApprovedApp = () => {
  const { state } = useAuth()
  if (state.kind === 'loading') return <main className="auth-loading" aria-live="polite">正在恢复账号…</main>
  if (state.kind === 'unavailable') return <AuthPage />
  if (state.kind === 'signed-out' || state.user.status !== 'approved') return <AuthPage />
  return <ProgressProvider><LearningRouter /></ProgressProvider>
}
```

Move the existing Router body into exported `LearningRouter`; wrap the root as `<AuthProvider><ApprovedApp /></AuthProvider>`. When signed out or not approved, never instantiate `ProgressProvider`. Add `auth` and `admin` to `AppRoute`; until the full admin page lands in Task 10, an approved admin route renders a real protected heading and “返回学习路径” action, while learners are redirected to `#/learn` with a status message.

`App` accepts an optional `authClient`/`transport` pair for tests and defaults to the real same-origin implementations in production. Update existing `App.test.tsx` and `accessibility.test.tsx` render helpers to inject one approved fake session with a future expiry; do not add a production auth bypass or environment-variable shortcut.

When a signed-out visitor requests a known protected hash, keep that parsed route in memory without placing arbitrary text in a URL parameter. After an approved login, restore it only if it is a learning route; restore `admin` only for an administrator. Otherwise navigate to `#/learn`. Add App tests for direct protected navigation, learner denial and administrator restoration.

- [x] **Step 4: Build the final single-card auth states**

The form fields are exactly `用户名`, `密码`, `确认密码`, and `申请理由`. Use `role="tablist"`, `aria-selected`, native labels, `aria-describedby` errors and a show/hide password button. Pending, rejected and suspended states render inside the same card; only rejected exposes editable reason and resubmit.

Add exact layout rules:

```css
.auth-screen { min-height: 100vh; display: grid; place-items: center; padding: var(--space-3); background: radial-gradient(circle at top, var(--brand-soft), var(--canvas) 48%); }
.auth-card { width: min(100%, 30rem); padding: var(--space-4); border: 1px solid var(--line); border-bottom: .45rem solid var(--brand-edge); border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-card); }
.auth-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; }
.auth-form { display: grid; gap: var(--space-2); margin-top: var(--space-3); }
.auth-form label { display: grid; gap: .35rem; color: var(--ink); font-weight: 700; }
.auth-form input, .auth-form textarea { width: 100%; min-height: 48px; padding: .7rem .8rem; border: 1px solid var(--line); border-radius: var(--radius-sm); color: var(--body); background: var(--surface); }
.auth-form textarea { min-height: 7rem; resize: vertical; }
```

- [x] **Step 5: Run account, accessibility and regression tests**

Run: `npm run test:client -- src/auth/AuthPage.test.tsx src/app/hash-route.test.ts src/app/App.test.tsx src/app/accessibility.test.tsx`

Expected: signed-out, four account states, route gating and accessible labels PASS.

- [x] **Step 6: Commit auth experience**

```powershell
git add src/auth src/app src/styles/global.css
git commit -m "feat: gate learning behind account approval"
```

### Task 10: Add account entry and administrator table UI

**Files:**
- Create: `src/auth/AccountMenu.tsx`
- Create: `src/admin/types.ts`
- Create: `src/admin/api.ts`
- Create: `src/admin/AdminPage.tsx`
- Create: `src/admin/ReviewDialog.tsx`
- Modify: `src/auth/ApprovedApp.tsx`
- Modify: `src/layout/AppShell.tsx`
- Modify: `src/styles/global.css`
- Test: `src/auth/AccountMenu.test.tsx`
- Test: `src/admin/AdminPage.test.tsx`
- Test: `src/layout/AppShell.test.tsx`

- [x] **Step 1: Write failing account-menu and review tests**

```tsx
it('shows username, admin link and logout for an administrator', async () => {
  render(<AuthProvider client={adminClient}><AccountMenu variant="desktop" /></AuthProvider>)
  expect(await screen.findByText('审核员')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '审核后台' })).toHaveAttribute('href', '#/admin')
  expect(screen.getByRole('button', { name: '退出登录' })).toBeInTheDocument()
})

it('requires a reason before rejecting an applicant', async () => {
  const api = fakeAdminApi([pendingApplicant])
  renderAdminPage(api)
  await userEvent.click(await screen.findByRole('button', { name: '驳回 待审核用户' }))
  await userEvent.click(screen.getByRole('button', { name: '确认驳回' }))
  expect(screen.getByText('请填写驳回理由')).toBeInTheDocument()
  expect(api.reject).not.toHaveBeenCalled()
})
```

- [x] **Step 2: Run targeted tests and verify missing components**

Run: `npm run test:client -- src/auth/AccountMenu.test.tsx src/admin/AdminPage.test.tsx src/layout/AppShell.test.tsx`

Expected: FAIL because menu and admin components do not exist.

- [x] **Step 3: Implement the account entry without disturbing existing growth cards**

Desktop `AccountMenu` is placed after the navigation at the bottom of `.app-shell__rail`; mobile variant is placed in the brand row. It displays the first username character as a text avatar, username, optional `审核后台`, and `退出登录`. It never overlaps `GrowthStatus`; focus mode keeps only the compact mobile entry.

Insert the exact component immediately after the existing desktop `Navigation` call:

```tsx
<AccountMenu variant="desktop" />
```

- [x] **Step 4: Implement the review table and guarded actions**

`createAdminApi` receives the shared `ApiTransport` and exposes `list`, `detail`, `approve`, `reject`, `suspend`, and `restore`. `AdminPage` shows status filters, username, submitted time, short reason, status and actions. Clicking a username opens full reason and audit history. Approval/restoration use confirmation; rejection/suspension require reason text.

Use a native `<table>` inside an overflow container on desktop and the same semantic table scrolls on narrow screens. After a successful action, replace the affected row from the API response and announce the result via `aria-live`; do not optimistically invent a state.

- [x] **Step 5: Run UI and routing tests**

Run: `npm run test:client -- src/auth/AccountMenu.test.tsx src/admin/AdminPage.test.tsx src/layout/AppShell.test.tsx src/app/App.test.tsx`

Expected: desktop/mobile entry, role visibility, admin table and action dialogs PASS.

- [x] **Step 6: Commit account and admin UI**

```powershell
git add src/auth/AccountMenu.tsx src/admin src/layout/AppShell.tsx src/styles/global.css
git commit -m "feat: add account menu and review dashboard"
```

### Task 11: Make `ProgressProvider` backend-injectable

**Files:**
- Modify: `src/progress/ProgressProvider.tsx`
- Modify: `src/progress/transactions.ts`
- Modify: `src/progress/types.ts`
- Test: `src/progress/ProgressProvider.test.tsx`
- Test: `src/progress/transactions.test.ts`

- [x] **Step 1: Write a failing injected-coordinator test**

```tsx
it('uses an injected coordinator and exposes read-only state', async () => {
  const initial = { state: createInitialProgress('2026-09-28'), persistent: true }
  const coordinator = fakeCoordinator(initial)
  render(<ProgressProvider resources={{ initial, coordinator, writable: false }}><Probe /></ProgressProvider>)
  expect(screen.getByTestId('read-only')).toHaveTextContent('true')
  await userEvent.click(screen.getByRole('button', { name: '提交' }))
  expect(coordinator.run).not.toHaveBeenCalled()
  expect(screen.getByTestId('action-error')).toHaveTextContent('offline_readonly')
})
```

- [x] **Step 2: Run the focused test and verify prop/type failure**

Run: `npm run test:client -- src/progress/ProgressProvider.test.tsx`

Expected: FAIL because `resources` and `readOnly` do not exist.

- [x] **Step 3: Introduce one stable Provider resource interface**

```ts
export interface ProgressProviderResources {
  readonly initial: ProgressPersistence
  readonly coordinator: ProgressCoordinator
  readonly writable: boolean
}

export interface ProgressContextValue {
  readonly state: ProgressState
  readonly actions: ProgressActions
  readonly reset: () => Promise<void>
  readonly persistent: boolean
  readonly persistencePending: boolean
  readonly persistenceWarning: boolean
  readonly clockWarning: boolean
  readonly readOnly: boolean
  readonly actionError: string | null
}
```

`ProgressProvider` accepts optional `resources`. Without it, construct the exact current local storage/coordinator path so existing tests and behavior remain unchanged. When `writable` is false, answer submission, hint recording, challenge completion, freeze purchase, reset and streak settlement reject before executing reducers with `ProgressWriteError('offline_readonly')`; `reload` remains allowed. Do not schedule midnight settlement while read-only. Add a `setWritable` path by remounting the remote resources key rather than mutating coordinator identity mid-action.

- [x] **Step 4: Run all progress tests**

Run: `npm run test:client -- src/progress`

Expected: injected resources and every existing local persistence/reward test PASS.

- [x] **Step 5: Commit the provider seam**

```powershell
git add src/progress
git commit -m "refactor: allow remote progress coordination"
```

### Task 12: Add cloud progress, explicit import and offline read-only mode

**Files:**
- Create: `src/progress/remote/api.ts`
- Create: `src/progress/remote/coordinator.ts`
- Create: `src/progress/remote/cache.ts`
- Create: `src/progress/remote/has-local-progress.ts`
- Create: `src/progress/remote/RemoteProgressGate.tsx`
- Create: `src/progress/remote/ImportProgressDialog.tsx`
- Modify: `src/auth/ApprovedApp.tsx`
- Modify: `src/auth/AuthProvider.tsx`
- Modify: `src/app/App.tsx`
- Modify: `src/app/App.test.tsx`
- Modify: `src/app/accessibility.test.tsx`
- Modify: `src/styles/global.css`
- Test: `src/progress/remote/coordinator.test.ts`
- Test: `src/progress/remote/RemoteProgressGate.test.tsx`

- [x] **Step 1: Write failing conflict, import and offline tests**

```ts
it('reloads and replays one pure action after a revision conflict', async () => {
  const api = conflictOnceProgressApi(remoteState)
  const coordinator = createRemoteProgressCoordinator(api, cachedState, saveCache)
  const outcome = await coordinator.run('2026-09-28', (latest) => {
    const result = submitProgress(latest, { questionId: 'filter-1', correct: true, localDate: '2026-09-28' })
    return { state: result.state, result }
  })
  expect(api.load).toHaveBeenCalledTimes(1)
  expect(api.save).toHaveBeenCalledTimes(2)
  expect(outcome.state.questions['filter-1'].completed).toBe(true)
})
```

```tsx
it('asks before importing a meaningful local snapshot into an empty cloud', async () => {
  renderRemoteGate({ local: learnedLocalState, remote: initialCloudEnvelope })
  expect(await screen.findByRole('heading', { name: '发现本机学习进度' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '导入本机进度' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '使用云端进度' })).toBeInTheDocument()
})

it('renders cached progress read-only while offline', async () => {
  renderRemoteGate({ loadError: new TypeError('Failed to fetch'), cached: learnedLocalState, online: false })
  expect(await screen.findByText('离线只读')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '检查答案' })).toBeDisabled()
})
```

- [x] **Step 2: Run the remote progress tests and verify failure**

Run: `npm run test:client -- src/progress/remote`

Expected: FAIL because the remote modules do not exist.

- [x] **Step 3: Implement the typed progress API and one-retry coordinator**

```ts
export interface ProgressApi {
  load(): Promise<ProgressEnvelope>
  save(baseRevision: number, state: ProgressState): Promise<ProgressEnvelope>
  decideImport(choice: 'local' | 'cloud', state?: ProgressState): Promise<ProgressEnvelope>
  reset(baseRevision: number): Promise<ProgressEnvelope>
}
```

`createRemoteProgressCoordinator` queues operations exactly like the local coordinator. On `progress_conflict`, call `load()`, re-run the supplied pure reducer once against the latest state, and save once more. Any second conflict is returned as `ProgressWriteError('progress_conflict')`. Update in-memory state and per-user cache only after a successful response; failed writes do not publish rewards.

- [x] **Step 4: Implement cache and import decision gate**

Cache keys are `sql-buddy-cloud-cache:<userId>` and hold `{ userId, state, cachedAt }`; validate with `isProgressStateV2` before use. `hasMeaningfulLocalProgress` returns true only for completed/attempted questions, completed challenges, mistake entries, nonzero XP/gems, learned/frozen dates or a nondefault route—not merely the welcome freeze.

`RemoteProgressGate` receives the same `ApiTransport` through `createProgressApi(transport)` and performs:

```text
load cloud → if successful, evaluate one-time import → mount ProgressProvider writable
auth is offline, or load fails + valid cache → mount ProgressProvider read-only with banner
load fails + no cache → show retry screen, do not mount learning UI
```

Import dialog shows local XP, gems, streak and completed question count. Both choices require an explicit button; closing is disabled until a choice succeeds. After logout, `AuthProvider` invokes a registered cleanup callback that clears the account cache and causes `RemoteProgressGate` to unmount.

`App` accepts an optional `progressApi` test dependency and passes it to `RemoteProgressGate`; production constructs the real API from the shared transport. Update App and accessibility helpers to inject an initial cloud envelope so existing route, lock and accessibility expectations continue to exercise the learning UI without any network bypass in production code.

- [x] **Step 5: Disable every mutation while read-only**

Use `readOnly` from `useProgress` to disable answer checking, hint recording, challenge completion, freeze purchase and reset controls. `LearningRouter` skips `setLastRoute` persistence while read-only, so route navigation and cached statistics remain readable without an unhandled rejected promise. Add one shared `OfflineReadOnlyBanner` with `role="status"`; never display a reward receipt for a rejected offline write. When an `online` event succeeds, remount writable resources, reload cloud state, and then run normal settlement.

- [x] **Step 6: Run remote, progress and page tests**

Run: `npm run test:client -- src/progress/remote src/progress src/pages src/exercise`

Expected: conflict replay, both import choices, cache validation, offline disabling and all existing learning flows PASS.

- [x] **Step 7: Commit cloud progress integration**

```powershell
git add src/progress src/auth/ApprovedApp.tsx src/auth/AuthProvider.tsx src/app/App.tsx src/app/App.test.tsx src/app/accessibility.test.tsx src/pages src/exercise src/ui src/styles/global.css
git commit -m "feat: sync approved user progress"
```

### Task 13: Add browser journeys, operational docs and final verification

**Files:**
- Create: `server/scripts/prepare-e2e.ts`
- Create: `e2e/global-setup.ts`
- Create: `e2e/fixtures.ts`
- Create: `e2e/auth-flow.spec.ts`
- Create: `playwright.v3.config.ts`
- Create: `README.md`
- Modify: `package.json`
- Modify: `e2e/learning-flow.spec.ts`
- Modify: `e2e/mobile-flow.spec.ts`
- Modify: `e2e/growth-learning-flow.spec.ts`
- Modify: `e2e/growth-mobile-flow.spec.ts`
- Modify: `e2e/icon-motion-learning-flow.spec.ts`
- Modify: `e2e/icon-motion-mobile-flow.spec.ts`

- [x] **Step 1: Add a deterministic E2E database preparer**

`prepare-e2e.ts` resolves only `test-results/sql-buddy-e2e.sqlite`, verifies the resolved path remains inside the repository `test-results` directory before deleting an old database, migrates a fresh database, and creates one approved admin plus separate approved desktop/mobile visual-test learners through the same services. It prints no password or token.

The destructive guard is exact and stays in one Node process:

```ts
const testResultsRoot = resolve('test-results')
const databasePath = resolve(testResultsRoot, 'sql-buddy-e2e.sqlite')
if (dirname(databasePath) !== testResultsRoot) throw new Error('unsafe_e2e_database_path')
rmSync(databasePath, { force: true })
rmSync(`${databasePath}-wal`, { force: true })
rmSync(`${databasePath}-shm`, { force: true })
```

Add scripts:

```json
"e2e:prepare": "tsx server/scripts/prepare-e2e.ts",
"e2e": "npm run e2e:prepare && playwright test --config playwright.v3.config.ts"
```

Do not modify the already-dirty `playwright.config.ts`. Create `playwright.v3.config.ts` with the same viewports and test patterns, `fullyParallel: false`, and a `webServer` that starts `npm run dev` with `SQL_BUDDY_DB_PATH=test-results/sql-buddy-e2e.sqlite` and the allowed origin. `e2e/global-setup.ts` logs in the two preseeded visual learners and writes separate desktop/mobile storage-state files under `test-results/`; each visual project uses its own file.

```ts
// playwright.v3.config.ts
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  globalSetup: './e2e/global-setup.ts',
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:5173', trace: 'retain-on-failure' },
  projects: [
    {
      name: 'desktop-chromium',
      testMatch: /(?:learning-flow|visual-refresh|auth-flow)\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1365, height: 768 }, storageState: 'test-results/visual-desktop-state.json' },
    },
    {
      name: 'mobile-chromium',
      testMatch: /(?:mobile-flow|visual-refresh|auth-flow)\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, storageState: 'test-results/visual-mobile-state.json' },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: false,
    env: {
      SQL_BUDDY_DB_PATH: 'test-results/sql-buddy-e2e.sqlite',
      SQL_BUDDY_ALLOWED_ORIGIN: 'http://127.0.0.1:5173',
      SQL_BUDDY_E2E_ADMIN_PASSWORD: 'e2e-admin-pass',
    },
  },
})
```

```ts
// e2e/global-setup.ts
import { request, type FullConfig } from '@playwright/test'

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0].use.baseURL as string
  const origin = new URL(baseURL).origin
  for (const [username, file] of [
    ['视觉桌面', 'test-results/visual-desktop-state.json'],
    ['视觉手机', 'test-results/visual-mobile-state.json'],
  ] as const) {
    const context = await request.newContext({ baseURL, extraHTTPHeaders: { origin } })
    const response = await context.post('/api/auth/login', { data: { username, password: 'e2e-visual-pass' } })
    if (!response.ok()) throw new Error(`E2E login failed for ${username}`)
    await context.storageState({ path: file })
    await context.dispose()
  }
}
```

Create `e2e/fixtures.ts` that derives a valid unique username from `workerIndex`, `retry` and a numeric hash of `testInfo.title`, registers it, uses an isolated admin API context to approve it, logs the page context into that user, then calls `use(page)`. Change the six tracked learning/growth/icon specs to import `test` and `expect` from `./fixtures`; this gives every test a fresh cloud progress row without touching the pre-existing untracked `e2e/visual-refresh.spec.ts`.

```ts
// e2e/fixtures.ts
import { expect, request as createRequest, test as base } from '@playwright/test'

const adminPassword = process.env.SQL_BUDDY_E2E_ADMIN_PASSWORD ?? 'e2e-admin-pass'
const numericHash = (value: string): number => Array.from(value)
  .reduce((hash, character) => (hash * 31 + character.codePointAt(0)!) >>> 0, 7)

export const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    const baseURL = testInfo.project.use.baseURL as string
    const origin = new URL(baseURL).origin
    const username = `学员${testInfo.workerIndex}${testInfo.retry}${numericHash(testInfo.title)}`.slice(0, 20)
    await page.context().clearCookies()
    const registered = await page.request.post('/api/auth/register', {
      headers: { origin },
      data: { username, password: '12345678', confirmPassword: '12345678', reason: '自动化学习流程' },
    })
    expect(registered.status()).toBe(201)

    const admin = await createRequest.newContext({ baseURL, extraHTTPHeaders: { origin } })
    expect((await admin.post('/api/auth/login', { data: { username: '审核员', password: adminPassword } })).ok()).toBe(true)
    const list = await (await admin.get('/api/admin/users?status=pending')).json() as { users: Array<{ id: string; username: string }> }
    const learner = list.users.find((candidate) => candidate.username === username)
    expect(learner).toBeTruthy()
    expect((await admin.post(`/api/admin/users/${learner!.id}/approve`)).ok()).toBe(true)
    await admin.dispose()

    await page.goto('/#/learn')
    await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()
    await use(page)
  },
})

export { expect }
```

- [x] **Step 2: Write full browser journeys**

```ts
// e2e/auth-flow.spec.ts
import { expect, test, type Page } from '@playwright/test'

const login = async (page: Page, username: string, password: string) => {
  await page.goto('/#/auth')
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码').fill(password)
  await page.getByRole('button', { name: '登录' }).click()
}

test('registration approval and first login import', async ({ page }, testInfo) => {
  await page.context().clearCookies()
  const username = `学员${Date.now()}${testInfo.workerIndex}`.slice(0, 20)
  await page.goto('/#/auth')
  await page.getByRole('tab', { name: '注册' }).click()
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码', { exact: true }).fill('12345678')
  await page.getByLabel('确认密码').fill('12345678')
  await page.getByLabel('申请理由').fill('希望系统学习 SQL')
  await page.getByRole('button', { name: '提交注册申请' }).click()
  await expect(page.getByText('等待管理员审核')).toBeVisible()

  await page.getByRole('button', { name: '退出登录' }).click()
  await login(page, '审核员', process.env.SQL_BUDDY_E2E_ADMIN_PASSWORD ?? 'e2e-admin-pass')
  await page.goto('/#/admin')
  await page.getByRole('button', { name: `通过 ${username}` }).click()
  await page.getByRole('button', { name: '确认通过' }).click()
  await page.getByRole('button', { name: '退出登录' }).click()

  await login(page, username, '12345678')
  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()
})
```

Add explicit test bodies for rejected reason → resubmit, suspended account losing access, ordinary user denied admin, cloud revision conflict notice, local import/cloud choice, logout clearing learning UI, and 390px account menu layout. Each test clears cookies first, uses a unique valid username, and asserts by role/name rather than CSS internals.

- [x] **Step 3: Write setup, backup and recovery documentation**

`README.md` must include exact commands:

```powershell
npm install
npm run dev
npm run admin:create
npm test
npm run build
npm start
```

Document `SQL_BUDDY_HOST`, `SQL_BUDDY_PORT`, `SQL_BUDDY_DB_PATH`, `SQL_BUDDY_ALLOWED_ORIGIN`, `NODE_ENV=production`, HTTPS requirement, persistent disk requirement, copying the SQLite file only after checkpointing/closing the process, and restoring a backup to the configured path. State clearly that there is no password recovery in version 3.

- [x] **Step 4: Run the complete verification matrix**

Run: `npm test`

Expected: all client and server tests PASS.

Run: `npm run coverage`

Expected: coverage command exits 0; critical auth, transition and conflict branches are exercised.

Run: `npm run build`

Expected: client type check, server type check, Vite build and server bundle all PASS.

Run: `npm run e2e`

Expected: existing desktop/mobile learning journeys, visual refresh checks and new account journeys all PASS.

Run: `git status --short`

Expected: only the pre-existing unrelated visual-refresh changes remain unstaged; `data/`, `.env`, `dist/`, `dist-server/`, coverage and test artifacts are not tracked.

- [x] **Step 5: Commit delivery evidence without staging unrelated visual-refresh work**

Commit only version-3 delivery files, preserving the existing modified default Playwright config and untracked visual test:

```powershell
git add README.md package.json package-lock.json playwright.v3.config.ts server/scripts/prepare-e2e.ts e2e/global-setup.ts e2e/fixtures.ts e2e/auth-flow.spec.ts e2e/learning-flow.spec.ts e2e/mobile-flow.spec.ts e2e/growth-learning-flow.spec.ts e2e/growth-mobile-flow.spec.ts e2e/icon-motion-learning-flow.spec.ts e2e/icon-motion-mobile-flow.spec.ts
git commit -m "test: verify v3 account journeys"
```

- [x] **Step 6: Request final code review**

Use `superpowers:requesting-code-review` against the full version-3 commit range. Resolve every correctness or security issue, rerun the affected focused tests, then rerun `npm test`, `npm run build`, and `npm run e2e` before claiming completion.
