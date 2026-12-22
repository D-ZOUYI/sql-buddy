import { afterEach, describe, expect, it } from 'vitest'
import { createInitialProgress, recordSubmission } from '../../src/progress/rules'
import { createTestApp, jsonRequest } from '../test/create-test-app'

const fixtures: Array<ReturnType<typeof createTestApp>> = []

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.close()
})

const cookieRequest = (path: string, method: string, cookie: string, body?: unknown): Request => {
  const headers = new Headers({ cookie, origin: 'http://test.local' })
  if (body !== undefined) headers.set('content-type', 'application/json')
  return new Request(`http://test${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

describe('progress routes', () => {
  it('rejects stale account-bound requests before loading or mutating another account', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const first = await fixture.seedApprovedUser({ username: 'BoundFirst' })
    const second = await fixture.seedApprovedUser({ username: 'BoundSecond' })
    const initial = createInitialProgress('2026-09-28')
    const candidate = recordSubmission(initial, { questionId: 'filter-1', correct: true, localDate: '2026-09-28' })
    const requests = [
      cookieRequest('/api/progress', 'GET', second.cookie),
      cookieRequest('/api/progress', 'PUT', second.cookie, { baseRevision: 0, state: candidate }),
      cookieRequest('/api/progress/import', 'POST', second.cookie, { choice: 'local', state: candidate }),
      cookieRequest('/api/progress/reset', 'POST', second.cookie, { baseRevision: 0 }),
    ]
    for (const request of requests) {
      request.headers.set('x-sql-buddy-user', first.user.id)
      const response = await fixture.app(request)
      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toMatchObject({ error: { code: 'account_changed' } })
    }
    const current = cookieRequest('/api/progress', 'GET', second.cookie)
    current.headers.set('x-sql-buddy-user', second.user.id)
    const response = await fixture.app(current)
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({ revision: 0, state: initial, importChoice: null })
  })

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

    const rejected = await fixture.seedRejectedUser({ username: 'RouteReject' })
    const rejectedResponse = await fixture.app(cookieRequest('/api/progress', 'GET', rejected.cookie))
    expect(rejectedResponse.status).toBe(403)
    await expect(rejectedResponse.json()).resolves.toEqual({
      error: { code: 'account_not_approved', message: 'account_not_approved' },
    })

    const suspended = await fixture.seedSuspendedUser({ username: 'RouteSuspend' })
    const suspendedResponse = await fixture.app(cookieRequest('/api/progress', 'GET', suspended.cookie))
    expect(suspendedResponse.status).toBe(403)
    await expect(suspendedResponse.json()).resolves.toMatchObject({ error: { code: 'account_not_approved' } })

    const approved = await fixture.seedUser({ username: 'RouteApprove', status: 'approved' })
    const loaded = await fixture.app(cookieRequest('/api/progress', 'GET', approved.cookie))
    expect(loaded.status).toBe(200)
    const loadedBody = await loaded.json()
    expect(loadedBody).toEqual({
      state: createInitialProgress('2026-09-28'),
      revision: 0,
      importChoice: null,
      isInitial: true,
    })
    const serialized = JSON.stringify(loadedBody)
    for (const forbidden of ['payload_json', 'schema_version', 'password', 'passwordHash', 'passwordSalt', 'token', 'tokenHash', 'salt']) {
      expect(serialized).not.toContain(forbidden)
    }
    const queryOverride = await fixture.app(cookieRequest('/api/progress?userId=other-user', 'GET', approved.cookie))
    expect(queryOverride.status).toBe(200)
    await expect(queryOverride.json()).resolves.toEqual(loadedBody)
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

  it.each(['pending', 'rejected', 'suspended'] as const)('denies progress mutations for %s accounts', async (status) => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const user = await fixture.seedUser({ username: `Denied${status}`, status })
    const state = createInitialProgress('2026-09-28')
    const requests = [
      cookieRequest('/api/progress', 'PUT', user.cookie, { baseRevision: 0, state }),
      cookieRequest('/api/progress/import', 'POST', user.cookie, { choice: 'local', state }),
      cookieRequest('/api/progress/reset', 'POST', user.cookie, { baseRevision: 0 }),
    ]

    for (const request of requests) {
      const response = await fixture.app(request)
      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toMatchObject({ error: { code: 'account_not_approved' } })
    }
    expect(fixture.progressRepository.findByUser(user.user.id)).toBeNull()
  })

  it('rejects account metadata added to the root state and leaves the snapshot unchanged', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const user = await fixture.seedApprovedUser({ username: 'RouteRootMetadata' })
    const initialResponse = await fixture.app(cookieRequest('/api/progress', 'GET', user.cookie))
    const initial = await initialResponse.json() as {
      readonly state: ReturnType<typeof createInitialProgress>
      readonly revision: number
    }

    const response = await fixture.app(cookieRequest('/api/progress', 'PUT', user.cookie, {
      baseRevision: initial.revision,
      state: { ...initial.state, userId: 'identity-secret', role: 'admin' },
    }))
    expect(response.status).toBe(422)
    await expect(response.json()).resolves.toEqual({
      error: { code: 'invalid_progress_state', message: 'invalid_progress_state' },
    })

    const unchanged = await fixture.app(cookieRequest('/api/progress', 'GET', user.cookie))
    await expect(unchanged.json()).resolves.toEqual(initial)
  })

  it('rejects account metadata hidden in ledger, question, and activity records', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const user = await fixture.seedApprovedUser({ username: 'RouteNestedMetadata' })
    const initialResponse = await fixture.app(cookieRequest('/api/progress', 'GET', user.cookie))
    const initial = await initialResponse.json() as {
      readonly state: ReturnType<typeof createInitialProgress>
      readonly revision: number
    }
    const state = recordSubmission(initial.state, {
      questionId: 'filter-1',
      correct: true,
      localDate: '2026-09-28',
    })
    const ledgerKey = Object.keys(state.ledger).find((key) => key.includes('filter-1'))
    if (!ledgerKey) throw new Error('test_ledger_entry_missing')
    const badStates = [
      {
        ...state,
        ledger: { ...state.ledger, [ledgerKey]: { ...state.ledger[ledgerKey], role: 'admin' } },
      },
      {
        ...state,
        questions: { ...state.questions, 'filter-1': { ...state.questions['filter-1'], userId: 'identity-secret' } },
      },
      {
        ...state,
        activity: { ...state.activity, '2026-09-28': { ...state.activity['2026-09-28'], accountId: 'identity-secret' } },
      },
    ]

    for (const badState of badStates) {
      const response = await fixture.app(cookieRequest('/api/progress', 'PUT', user.cookie, {
        baseRevision: initial.revision,
        state: badState,
      }))
      expect(response.status).toBe(422)
      await expect(response.json()).resolves.toMatchObject({ error: { code: 'invalid_progress_state' } })
    }

    const unchanged = await fixture.app(cookieRequest('/api/progress', 'GET', user.cookie))
    await expect(unchanged.json()).resolves.toEqual(initial)
  })

  it('returns complete local and cloud import envelopes and permits exactly one decision', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)

    const localUser = await fixture.seedApprovedUser({ username: 'RouteLocal' })
    const localInitialResponse = await fixture.app(cookieRequest('/api/progress', 'GET', localUser.cookie))
    const localInitial = await localInitialResponse.json() as {
      readonly state: ReturnType<typeof createInitialProgress>
      readonly revision: number
    }
    const localState = recordSubmission(localInitial.state, {
      questionId: 'filter-1',
      correct: true,
      localDate: '2026-09-28',
    })
    const localImport = await fixture.app(cookieRequest('/api/progress/import', 'POST', localUser.cookie, {
      choice: 'local',
      state: localState,
    }))
    expect(localImport.status).toBe(200)
    await expect(localImport.json()).resolves.toEqual({
      state: { ...localState, revision: 1 },
      revision: 1,
      importChoice: 'local',
      isInitial: false,
    })
    const repeatedLocal = await fixture.app(cookieRequest('/api/progress/import', 'POST', localUser.cookie, {
      choice: 'cloud',
    }))
    expect(repeatedLocal.status).toBe(409)
    await expect(repeatedLocal.json()).resolves.toMatchObject({ error: { code: 'import_already_decided' } })

    const cloudUser = await fixture.seedApprovedUser({ username: 'RouteCloud' })
    const cloudInitialResponse = await fixture.app(cookieRequest('/api/progress', 'GET', cloudUser.cookie))
    const cloudInitial = await cloudInitialResponse.json() as {
      readonly state: ReturnType<typeof createInitialProgress>
    }
    const cloudImport = await fixture.app(cookieRequest('/api/progress/import', 'POST', cloudUser.cookie, {
      choice: 'cloud',
    }))
    expect(cloudImport.status).toBe(200)
    await expect(cloudImport.json()).resolves.toEqual({
      state: cloudInitial.state,
      revision: 0,
      importChoice: 'cloud',
      isInitial: true,
    })
    const repeatedCloud = await fixture.app(cookieRequest('/api/progress/import', 'POST', cloudUser.cookie, {
      choice: 'cloud',
    }))
    expect(repeatedCloud.status).toBe(409)
    await expect(repeatedCloud.json()).resolves.toMatchObject({ error: { code: 'import_already_decided' } })
  })

  it('resets through HTTP with a guarded revision and preserves the import decision', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const user = await fixture.seedApprovedUser({ username: 'RouteReset' })
    const initialResponse = await fixture.app(cookieRequest('/api/progress', 'GET', user.cookie))
    const initial = await initialResponse.json() as {
      readonly state: ReturnType<typeof createInitialProgress>
      readonly revision: number
    }
    const imported = recordSubmission(initial.state, {
      questionId: 'filter-1',
      correct: true,
      localDate: '2026-09-28',
    })
    const importResponse = await fixture.app(cookieRequest('/api/progress/import', 'POST', user.cookie, {
      choice: 'local',
      state: imported,
    }))
    expect(importResponse.status).toBe(200)

    const reset = await fixture.app(cookieRequest('/api/progress/reset', 'POST', user.cookie, { baseRevision: 1 }))
    expect(reset.status).toBe(200)
    await expect(reset.json()).resolves.toEqual({
      state: { ...createInitialProgress('2026-09-28'), revision: 2 },
      revision: 2,
      importChoice: 'local',
      isInitial: false,
    })
    const staleReset = await fixture.app(cookieRequest('/api/progress/reset', 'POST', user.cookie, { baseRevision: 1 }))
    expect(staleReset.status).toBe(409)
    await expect(staleReset.json()).resolves.toMatchObject({ error: { code: 'progress_conflict' } })
  })

  it('maps request and stored snapshot size limits to safe errors without mutation or leakage', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const user = await fixture.seedApprovedUser({ username: 'RouteLimits' })
    const initialResponse = await fixture.app(cookieRequest('/api/progress', 'GET', user.cookie))
    const initial = await initialResponse.json()

    const oversizedBody = new Request('http://test/api/progress', {
      method: 'PUT',
      headers: { cookie: user.cookie, origin: fixture.config.allowedOrigin, 'content-type': 'application/json' },
      body: 'x'.repeat(1_100_001),
    })
    const bodyTooLarge = await fixture.app(oversizedBody)
    expect(bodyTooLarge.status).toBe(413)
    await expect(bodyTooLarge.json()).resolves.toMatchObject({ error: { code: 'body_too_large' } })

    const stateTooLarge = await fixture.app(cookieRequest('/api/progress', 'PUT', user.cookie, {
      baseRevision: 0,
      state: { ...(initial as { state: ReturnType<typeof createInitialProgress> }).state, lastRoute: 'x'.repeat(1_050_000) },
    }))
    expect(stateTooLarge.status).toBe(413)
    await expect(stateTooLarge.json()).resolves.toMatchObject({ error: { code: 'progress_too_large' } })
    const unchanged = await fixture.app(cookieRequest('/api/progress', 'GET', user.cookie))
    await expect(unchanged.json()).resolves.toEqual(initial)
  })

  it('returns a generic error for corrupted stored snapshots without payload or SQL details', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const user = await fixture.seedApprovedUser({ username: 'RouteCorrupt' })
    fixture.database.prepare(`
      INSERT INTO progress_snapshots(user_id, schema_version, revision, payload_json, import_choice, import_decided_at, updated_at)
      VALUES (?, ?, ?, ?, NULL, NULL, ?)
    `).run(user.user.id, 2, 0, '{corrupted-payload-json', fixture.clock.now().toISOString())

    const response = await fixture.app(cookieRequest('/api/progress', 'GET', user.cookie))
    expect(response.status).toBe(500)
    const body = await response.json()
    expect(body).toEqual({ error: { code: 'internal_error', message: '服务器暂时不可用' } })
    const serialized = JSON.stringify(body)
    for (const forbidden of ['payload_json', 'progress_snapshots', 'corrupted-payload-json', 'invalid_progress_snapshot', 'server/progress']) {
      expect(serialized).not.toContain(forbidden)
    }
  })

  it('maps valid-looking snapshots with root or nested metadata to a generic error', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const cases = [
      { username: 'RouteCorruptRoot', corrupt: (state: ReturnType<typeof createInitialProgress>) => ({ ...state, userId: 'identity-secret' }) },
      {
        username: 'RouteCorruptNested',
        corrupt: (state: ReturnType<typeof createInitialProgress>) => ({
          ...state,
          ledger: { ...state.ledger, 'welcome:v2': { ...state.ledger['welcome:v2'], role: 'admin' } },
        }),
      },
    ]

    for (const item of cases) {
      const user = await fixture.seedApprovedUser({ username: item.username })
      const initial = createInitialProgress('2026-09-28')
      fixture.database.prepare(`
        INSERT INTO progress_snapshots(user_id, schema_version, revision, payload_json, import_choice, import_decided_at, updated_at)
        VALUES (?, ?, ?, ?, NULL, NULL, ?)
      `).run(user.user.id, 2, 0, JSON.stringify(item.corrupt(initial)), fixture.clock.now().toISOString())

      const response = await fixture.app(cookieRequest('/api/progress', 'GET', user.cookie))
      expect(response.status).toBe(500)
      const body = await response.json()
      expect(body).toEqual({ error: { code: 'internal_error', message: '服务器暂时不可用' } })
      const serialized = JSON.stringify(body)
      for (const forbidden of ['payload_json', 'progress_snapshots', 'identity-secret', 'role', 'server/progress']) {
        expect(serialized).not.toContain(forbidden)
      }
    }
  })

  it('maps malformed JSON and oversized request bodies without exposing internals', async () => {
    const fixture = createTestApp()
    fixtures.push(fixture)
    const approved = await fixture.seedUser({ username: 'RouteInput', status: 'approved' })
    const malformed = new Request('http://test/api/progress', {
      method: 'PUT',
      headers: { cookie: approved.cookie, origin: fixture.config.allowedOrigin, 'content-type': 'application/json' },
      body: '{',
    })
    const response = await fixture.app(malformed)
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'invalid_json' } })
  })
})
