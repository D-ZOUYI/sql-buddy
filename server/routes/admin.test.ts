import { afterEach, describe, expect, it } from 'vitest'
import { createTestApp, jsonRequest } from '../test/create-test-app'

const readCookie = (response: Response): string => response.headers.get('set-cookie') ?? ''

const cookieRequest = (path: string, method: string, cookie: string, body?: unknown): Request => {
  const headers = new Headers({ cookie, origin: 'http://test.local' })
  if (body !== undefined) headers.set('content-type', 'application/json')
  return new Request(`http://test${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

describe('admin routes', () => {
  const fixtures: Array<ReturnType<typeof createTestApp>> = []

  afterEach(() => {
    for (const fixture of fixtures.splice(0)) fixture.close()
  })

  it('rejects stale admin identity without performing actions as the new administrator', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const first = await fixture.seedAdmin({ username: 'BoundAdminA' })
    const second = await fixture.seedAdmin({ username: 'BoundAdminB' })
    const learner = await fixture.register({ username: 'BoundPending' })
    const requests = [
      cookieRequest('/api/admin/users', 'GET', second.cookie),
      cookieRequest(`/api/admin/users/${learner.user.id}`, 'GET', second.cookie),
      cookieRequest(`/api/admin/users/${learner.user.id}/approve`, 'POST', second.cookie),
    ]
    for (const request of requests) {
      request.headers.set('x-sql-buddy-user', first.user.id)
      const response = await fixture.app(request)
      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toMatchObject({ error: { code: 'account_changed' } })
    }
    const current = cookieRequest(`/api/admin/users/${learner.user.id}`, 'GET', second.cookie)
    current.headers.set('x-sql-buddy-user', second.user.id)
    const response = await fixture.app(current)
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({ user: { status: 'pending' }, audit: [{ action: 'applied' }] })
  })

  it('requires an approved administrator session and can review a learner', async () => {
    const test = createTestApp()
    fixtures.push(test)
    const admin = await test.seedAdmin()
    const registered = await test.app(jsonRequest('/api/auth/register', 'POST', {
      username: 'SQL学员1',
      password: '12345678',
      confirmPassword: '12345678',
      reason: '学习查询',
    }))
    const userId = (await registered.clone().json()).user.id as string

    const noSession = await test.app(new Request('http://test/api/admin/users'))
    expect(noSession.status).toBe(401)
    await expect(noSession.json()).resolves.toMatchObject({ error: { code: 'unauthenticated' } })

    const listed = await test.app(cookieRequest('/api/admin/users?status=pending', 'GET', admin.cookie))
    expect(listed.status).toBe(200)
    await expect(listed.json()).resolves.toMatchObject({ users: [{ id: userId, status: 'pending' }] })
  })

  it('approves, rejects with a reason, suspends and restores through fixed actions', async () => {
    const test = createTestApp()
    fixtures.push(test)
    const admin = await test.seedAdmin()
    const registered = await test.app(jsonRequest('/api/auth/register', 'POST', {
      username: 'SQL学员2',
      password: '12345678',
      confirmPassword: '12345678',
      reason: '学习查询',
    }))
    const userId = (await registered.clone().json()).user.id as string

    const approved = await test.app(cookieRequest(`/api/admin/users/${encodeURIComponent(userId)}/approve`, 'POST', admin.cookie))
    expect(approved.status).toBe(200)
    await expect(approved.json()).resolves.toMatchObject({ user: { id: userId, status: 'approved' } })

    const suspended = await test.app(cookieRequest(`/api/admin/users/${encodeURIComponent(userId)}/suspend`, 'POST', admin.cookie, { reason: '  暂停核查  ' }))
    expect(suspended.status).toBe(200)
    await expect(suspended.json()).resolves.toMatchObject({ user: { status: 'suspended', rejectionReason: '暂停核查' } })

    const restored = await test.app(cookieRequest(`/api/admin/users/${encodeURIComponent(userId)}/restore`, 'POST', admin.cookie))
    expect(restored.status).toBe(200)
    await expect(restored.json()).resolves.toMatchObject({ user: { status: 'approved', rejectionReason: null } })

    const detail = await test.app(cookieRequest(`/api/admin/users/${encodeURIComponent(userId)}`, 'GET', admin.cookie))
    await expect(detail.json()).resolves.toMatchObject({ audit: [
      { action: 'applied' },
      { action: 'approved' },
      { action: 'suspended', reason: '暂停核查' },
      { action: 'restored', reason: null },
    ] })
  })

  it('rejects malformed filters, ids, and reasons with stable errors', async () => {
    const test = createTestApp()
    fixtures.push(test)
    const admin = await test.seedAdmin()

    const invalidStatus = await test.app(cookieRequest('/api/admin/users?status=other', 'GET', admin.cookie))
    const repeatedStatus = await test.app(cookieRequest('/api/admin/users?status=pending&status=approved', 'GET', admin.cookie))
    const missing = await test.app(cookieRequest('/api/admin/users/missing/approve', 'POST', admin.cookie))
    const badReason = await test.app(cookieRequest('/api/admin/users/missing/reject', 'POST', admin.cookie, {}))

    expect(invalidStatus.status).toBe(422)
    expect(repeatedStatus.status).toBe(422)
    expect(missing.status).toBe(404)
    expect(badReason.status).toBe(404)
    await expect(invalidStatus.json()).resolves.toMatchObject({ error: { code: 'invalid_status' } })
  })

  it('does not authorize a learner or a non-approved administrator', async () => {
    const test = createTestApp()
    fixtures.push(test)
    const learner = await test.register({ username: 'SQL学员3' })
    const pendingAdmin = await test.seedAdmin({ username: 'AdminPending', status: 'pending' })

    const learnerResponse = await test.app(cookieRequest('/api/admin/users', 'GET', learner.cookie))
    const pendingResponse = await test.app(cookieRequest('/api/admin/users', 'GET', pendingAdmin.cookie))

    expect(learnerResponse.status).toBe(403)
    expect(pendingResponse.status).toBe(403)
    await expect(learnerResponse.json()).resolves.toMatchObject({ error: { code: 'admin_forbidden' } })
  })

  it('does not expose session secrets in list or detail responses', async () => {
    const test = createTestApp()
    fixtures.push(test)
    const admin = await test.seedAdmin()
    const list = await test.app(cookieRequest('/api/admin/users', 'GET', admin.cookie))
    const body = JSON.stringify(await list.json())
    expect(body).not.toContain('passwordHash')
    expect(body).not.toContain('passwordSalt')
    expect(body).not.toContain('usernameKey')
  })

  it('authenticates the whole admin namespace before matching unknown paths', async () => {
    const test = createTestApp()
    fixtures.push(test)

    const noSession = await test.app(new Request('http://test/api/admin/unknown'))
    expect(noSession.status).toBe(401)
    await expect(noSession.json()).resolves.toMatchObject({ error: { code: 'unauthenticated' } })

    const learner = await test.register({ username: 'SQL学员4' })
    const learnerUnknown = await test.app(cookieRequest('/api/admin/unknown', 'GET', learner.cookie))
    expect(learnerUnknown.status).toBe(403)
    await expect(learnerUnknown.json()).resolves.toMatchObject({ error: { code: 'admin_forbidden' } })

    const pendingAdmin = await test.seedAdmin({ username: 'AdminPending2', status: 'pending' })
    const pendingUnsupported = await test.app(cookieRequest('/api/admin/users', 'POST', pendingAdmin.cookie))
    expect(pendingUnsupported.status).toBe(403)
    await expect(pendingUnsupported.json()).resolves.toMatchObject({ error: { code: 'admin_forbidden' } })
  })

  it('lets approved admins fall through to exact 404s while outside namespace is unchanged', async () => {
    const test = createTestApp()
    fixtures.push(test)
    const admin = await test.seedAdmin({ username: 'AdminKnown2' })

    const unknown = await test.app(cookieRequest('/api/admin', 'GET', admin.cookie))
    const unsupported = await test.app(cookieRequest('/api/admin/users', 'POST', admin.cookie))
    const outside = await test.app(new Request('http://test/api/administrator/users'))

    for (const response of [unknown, unsupported, outside]) {
      expect(response.status).toBe(404)
      await expect(response.json()).resolves.toEqual({
        error: { code: 'not_found', message: '接口不存在' },
      })
    }
  })
})
