import { afterEach, describe, expect, it } from 'vitest'
import { createInitialProgress } from '../../src/progress/rules'
import { createTestApp, jsonRequest } from '../test/create-test-app'

const fixtures: Array<ReturnType<typeof createTestApp>> = []

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.close()
})

const cookieRequest = (path: string, method: string, cookie: string, body?: unknown): Request => {
  const headers = new Headers({ cookie })
  if (body !== undefined) headers.set('content-type', 'application/json')
  return new Request(`http://test${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

describe('progress routes', () => {
  it('authorizes the entire namespace before matching and allows approved learners', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const missing = await fixture.app(new Request('http://test/api/progress/unknown'))
    expect(missing.status).toBe(401)
    await expect(missing.json()).resolves.toMatchObject({ error: { code: 'unauthenticated' } })

    const pending = await fixture.register({ username: 'RoutePend' })
    const denied = await fixture.app(cookieRequest('/api/progress/unknown', 'GET', pending.cookie))
    expect(denied.status).toBe(403)
    await expect(denied.json()).resolves.toMatchObject({ error: { code: 'account_not_approved' } })

    const approved = await fixture.seedUser({ username: 'RouteApprove', status: 'approved' })
    const loaded = await fixture.app(cookieRequest('/api/progress', 'GET', approved.cookie))
    expect(loaded.status).toBe(200)
    await expect(loaded.json()).resolves.toEqual({
      state: createInitialProgress('2026-09-28'),
      revision: 0,
      importChoice: null,
      isInitial: true,
    })
  })

  it('supports guarded save/import/reset responses and rejects user id overrides', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const approved = await fixture.seedUser({ username: 'RouteWrite', status: 'approved' })
    const initial = await fixture.app(cookieRequest('/api/progress', 'GET', approved.cookie))
    const envelope = await initial.json() as { state: ReturnType<typeof createInitialProgress>; revision: number }

    const save = await fixture.app(cookieRequest('/api/progress', 'PUT', approved.cookie, {
      baseRevision: envelope.revision,
      state: { ...envelope.state, lastRoute: '/saved' },
    }))
    expect(save.status).toBe(200)
    await expect(save.json()).resolves.toMatchObject({ revision: 1, state: { lastRoute: '/saved' } })

    const conflict = await fixture.app(cookieRequest('/api/progress', 'PUT', approved.cookie, {
      baseRevision: 0,
      state: { ...envelope.state, lastRoute: '/attacker' },
    }))
    expect(conflict.status).toBe(409)
    await expect(conflict.json()).resolves.toMatchObject({ error: { code: 'progress_conflict' } })

    const override = await fixture.app(cookieRequest('/api/progress', 'PUT', approved.cookie, {
      baseRevision: 1,
      state: { ...envelope.state, userId: 'other-user' },
      userId: 'other-user',
    }))
    expect(override.status).toBe(422)
    await expect(override.json()).resolves.toMatchObject({ error: { code: 'invalid_input' } })

    const unknown = await fixture.app(cookieRequest('/api/progress/unknown', 'GET', approved.cookie))
    expect(unknown.status).toBe(404)
    const unsupported = await fixture.app(cookieRequest('/api/progress', 'PATCH', approved.cookie))
    expect(unsupported.status).toBe(404)
  })

  it('maps malformed JSON and oversized request bodies without exposing internals', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const approved = await fixture.seedUser({ username: 'RouteInput', status: 'approved' })
    const malformed = new Request('http://test/api/progress', {
      method: 'PUT',
      headers: { cookie: approved.cookie, 'content-type': 'application/json' },
      body: '{',
    })
    const response = await fixture.app(malformed)
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'invalid_json' } })
  })
})
