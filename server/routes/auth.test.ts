import { afterEach, describe, expect, it } from 'vitest'
import { createTestApp, jsonRequest } from '../test/create-test-app'
import { createAuthService } from '../auth/service'

const registration = (overrides: Record<string, unknown> = {}) => ({
  username: 'SQL学员1',
  password: '12345678',
  confirmPassword: '12345678',
  reason: '想系统练习查询',
  ...overrides,
})

const readCookie = (response: Response): string => response.headers.get('set-cookie') ?? ''

const cookieRequest = (path: string, method: string, cookie: string, config: { allowedOrigin: string }, body?: unknown): Request => {
  const headers = new Headers({ cookie })
  if (method !== 'GET') headers.set('origin', config.allowedOrigin)
  if (body !== undefined) {
    headers.set('content-type', 'application/json')
    return new Request(`http://test${path}`, { method, headers, body: JSON.stringify(body) })
  }
  return new Request(`http://test${path}`, { method, headers })
}

describe('auth routes', () => {
  const fixtures: Array<ReturnType<typeof createTestApp>> = []

  afterEach(() => {
    for (const fixture of fixtures.splice(0)) fixture.close()
  })

  it('rejects old-tab logout and resubmission without changing the new account', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const first = await fixture.seedRejectedUser({ username: 'BoundAuthA' })
    const second = await fixture.seedRejectedUser({ username: 'BoundAuthB' })
    for (const request of [
      cookieRequest('/api/auth/logout', 'POST', second.cookie, fixture.config),
      cookieRequest('/api/auth/application', 'PATCH', second.cookie, fixture.config, { reason: '来自旧账号的理由' }),
    ]) {
      request.headers.set('x-sql-buddy-user', first.user.id)
      const response = await fixture.app(request)
      expect(response.status).toBe(403)
      expect(response.headers.get('set-cookie')).toBeNull()
      await expect(response.json()).resolves.toMatchObject({ error: { code: 'account_changed' } })
    }
    const unchanged = await fixture.app(cookieRequest('/api/auth/session', 'GET', second.cookie, fixture.config))
    await expect(unchanged.json()).resolves.toMatchObject({ user: second.user })
    const matching = cookieRequest('/api/auth/application', 'PATCH', second.cookie, fixture.config, { reason: '当前账号的理由' })
    matching.headers.set('x-sql-buddy-user', second.user.id)
    const updated = await fixture.app(matching)
    expect(updated.status).toBe(200)
    await expect(updated.json()).resolves.toMatchObject({ user: { id: second.user.id, status: 'pending' } })
  })

  it('registers pending, exposes the session, and logs out with a cleared cookie', async () => {
    const test = createTestApp()
    fixtures.push(test)

    const registered = await test.app(jsonRequest('/api/auth/register', 'POST', registration()))

    expect(registered.status).toBe(201)
    const registeredBody = await registered.json()
    expect(registeredBody).toEqual({
      user: {
        id: expect.any(String),
        username: 'SQL学员1',
        role: 'learner',
        status: 'pending',
        applicationReason: '想系统练习查询',
        rejectionReason: null,
      },
      expiresAt: '2026-10-05T08:00:00.000Z',
    })
    expect(JSON.stringify(registeredBody)).not.toContain('token')

    const cookie = readCookie(registered)
    expect(cookie).toMatch(/^sql_buddy_session=[A-Za-z0-9_-]+; HttpOnly; SameSite=Lax; Path=\/; Max-Age=604800$/)
    const token = cookie.slice('sql_buddy_session='.length).split(';', 1)[0]
    expect(token).toHaveLength(43)
    const sessionRow = test.database.prepare('SELECT token_hash FROM sessions').get() as { token_hash: string }
    expect(sessionRow.token_hash).not.toBe(token)
    expect(JSON.stringify(sessionRow)).not.toContain(token)

    const session = await test.app(cookieRequest('/api/auth/session', 'GET', cookie, test.config))
    expect(session.status).toBe(200)
    await expect(session.json()).resolves.toEqual({
      user: registeredBody.user,
      expiresAt: '2026-10-05T08:00:00.000Z',
    })

    const logout = await test.app(cookieRequest('/api/auth/logout', 'POST', cookie, test.config))
    expect(logout.status).toBe(204)
    expect(await logout.text()).toBe('')
    expect(readCookie(logout)).toBe('sql_buddy_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0')

    const afterLogout = await test.app(cookieRequest('/api/auth/session', 'GET', cookie, test.config))
    await expect(afterLogout.json()).resolves.toEqual({ user: null, expiresAt: null })
  })

  it('logs in with normalized username and preserves its display spelling', async () => {
    const test = createTestApp()
    fixtures.push(test)

    await test.app(jsonRequest('/api/auth/register', 'POST', registration()))
    const login = await test.app(jsonRequest('/api/auth/login', 'POST', {
      username: 'sql学员1',
      password: '12345678',
    }))

    expect(login.status).toBe(200)
    const body = await login.json()
    expect(body.user.username).toBe('SQL学员1')
    expect(body).not.toHaveProperty('token')
    expect(readCookie(login)).toContain('HttpOnly')
  })

  it('uses one invalid-credentials error shape for unknown and wrong passwords', async () => {
    const test = createTestApp()
    fixtures.push(test)

    const unknown = await test.app(jsonRequest('/api/auth/login', 'POST', {
      username: '不存在',
      password: '12345678',
    }))
    await test.app(jsonRequest('/api/auth/register', 'POST', registration()))
    const wrong = await test.app(jsonRequest('/api/auth/login', 'POST', {
      username: 'sql学员1',
      password: '87654321',
    }))

    expect(unknown.status).toBe(401)
    expect(wrong.status).toBe(401)
    const unknownBody = await unknown.json()
    const wrongBody = await wrong.json()
    expect(unknownBody).toEqual({ error: { code: 'invalid_credentials', message: expect.any(String) } })
    expect(wrongBody).toEqual({ error: { code: 'invalid_credentials', message: expect.any(String) } })
  })

  it('rejects duplicate normalized usernames without a partial registration', async () => {
    const test = createTestApp()
    fixtures.push(test)

    await test.app(jsonRequest('/api/auth/register', 'POST', registration()))
    const duplicate = await test.app(jsonRequest('/api/auth/register', 'POST', registration({ username: 'sql学员1' })))

    expect(duplicate.status).toBe(409)
    await expect(duplicate.json()).resolves.toMatchObject({ error: { code: 'username_taken' } })
    expect(test.database.prepare('SELECT COUNT(*) AS count FROM users').get()).toEqual({ count: 1 })
    expect(test.database.prepare('SELECT COUNT(*) AS count FROM review_audit').get()).toEqual({ count: 1 })
    expect(test.database.prepare('SELECT COUNT(*) AS count FROM sessions').get()).toEqual({ count: 1 })
  })

  it.each([
    ['password mismatch', { confirmPassword: '87654321' }, 'password_mismatch'],
    ['invalid username', { username: 'a' }, 'invalid_username'],
    ['invalid password', { password: 'short', confirmPassword: 'short' }, 'invalid_password'],
    ['invalid reason', { reason: '   ' }, 'invalid_application_reason'],
  ])('rejects %s before writing any rows', async (_name, overrides, code) => {
    const test = createTestApp()
    fixtures.push(test)

    const response = await test.app(jsonRequest('/api/auth/register', 'POST', registration(overrides)))

    expect(response.status).toBe(422)
    await expect(response.json()).resolves.toMatchObject({ error: { code } })
    expect(test.database.prepare('SELECT COUNT(*) AS count FROM users').get()).toEqual({ count: 0 })
    expect(test.database.prepare('SELECT COUNT(*) AS count FROM review_audit').get()).toEqual({ count: 0 })
    expect(test.database.prepare('SELECT COUNT(*) AS count FROM sessions').get()).toEqual({ count: 0 })
  })

  it('expires at the exact boundary and makes logout idempotent', async () => {
    const test = createTestApp()
    fixtures.push(test)

    const registered = await test.app(jsonRequest('/api/auth/register', 'POST', registration()))
    const cookie = readCookie(registered)
    test.clock.set('2026-10-05T08:00:00.000Z')
    const expired = await test.app(cookieRequest('/api/auth/session', 'GET', cookie, test.config))
    await expect(expired.json()).resolves.toEqual({ user: null, expiresAt: null })

    const first = await test.app(cookieRequest('/api/auth/logout', 'POST', cookie, test.config))
    const second = await test.app(cookieRequest('/api/auth/logout', 'POST', cookie, test.config))
    expect(first.status).toBe(204)
    expect(second.status).toBe(204)
  })

  it('resubmits only rejected applications and appends a self audit', async () => {
    const test = createTestApp()
    fixtures.push(test)

    const registered = await test.app(jsonRequest('/api/auth/register', 'POST', registration()))
    const cookie = readCookie(registered)
    const userId = (await registered.clone().json()).user.id as string
    expect(test.users.transition(userId, ['pending'], 'rejected', '资料不足', '2026-09-29T08:00:00.000Z')).toBe(true)
    test.clock.set('2026-09-29T09:00:00.000Z')

    const resubmitted = await test.app(cookieRequest('/api/auth/application', 'PATCH', cookie, test.config, {
      reason: '补充了学习计划',
    }))

    expect(resubmitted.status).toBe(200)
    await expect(resubmitted.json()).resolves.toMatchObject({
      user: {
        id: userId,
        status: 'pending',
        applicationReason: '补充了学习计划',
        rejectionReason: null,
      },
    })
    expect(test.audit.listForTarget(userId).map((entry) => entry.action)).toEqual(['applied', 'resubmitted'])

    const forbidden = await test.app(cookieRequest('/api/auth/application', 'PATCH', cookie, test.config, {
      reason: '再次提交',
    }))
    await expect(forbidden.json()).resolves.toMatchObject({ error: { code: 'application_not_rejected' } })
    expect(forbidden.status).toBe(403)
  })

  it('requires a session for reapplication', async () => {
    const test = createTestApp()
    fixtures.push(test)

    const response = await test.app(jsonRequest('/api/auth/application', 'PATCH', { reason: '补充' }))

    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'unauthenticated' } })
  })

  it('returns stable errors for invalid, missing, and oversized JSON bodies', async () => {
    const test = createTestApp()
    fixtures.push(test)

    const invalid = await test.app(new Request('http://test/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: test.config.allowedOrigin },
      body: '{',
    }))
    const missingType = await test.app(new Request('http://test/api/auth/register', {
      method: 'POST',
      headers: { origin: test.config.allowedOrigin },
      body: JSON.stringify(registration()),
    }))
    const oversized = await test.app(new Request('http://test/api/auth/register', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: test.config.allowedOrigin,
        'content-length': '1100001',
      },
      body: 'x'.repeat(1_100_001),
    }))

    expect(invalid.status).toBe(400)
    expect(missingType.status).toBe(400)
    expect(oversized.status).toBe(413)
    await expect(invalid.json()).resolves.toMatchObject({ error: { code: 'invalid_json' } })
    await expect(missingType.json()).resolves.toMatchObject({ error: { code: 'invalid_json' } })
    await expect(oversized.json()).resolves.toMatchObject({ error: { code: 'body_too_large' } })
  })

  it('adds Secure only for production session cookies', async () => {
    const test = createTestApp({ production: true })
    fixtures.push(test)

    const registered = await test.app(jsonRequest('/api/auth/register', 'POST', registration()))

    expect(readCookie(registered)).toContain('; Secure')
    expect(readCookie(registered)).toContain('Max-Age=604800')
  })

  it('rolls back the user when the audit write fails', async () => {
    const test = createTestApp()
    fixtures.push(test)
    const failingAudit = {
      ...test.audit,
      append: () => {
        throw new Error('controlled audit failure')
      },
    }
    const auth = createAuthService({
      database: test.database,
      users: test.users,
      sessions: test.sessions,
      audit: failingAudit,
      clock: test.clock,
    })

    await expect(auth.register(registration())).rejects.toMatchObject({ code: 'internal_error' })
    expect(test.database.prepare('SELECT COUNT(*) AS count FROM users').get()).toEqual({ count: 0 })
    expect(test.database.prepare('SELECT COUNT(*) AS count FROM review_audit').get()).toEqual({ count: 0 })
    expect(test.database.prepare('SELECT COUNT(*) AS count FROM sessions').get()).toEqual({ count: 0 })
  })
})
