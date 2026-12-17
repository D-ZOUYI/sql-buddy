import { describe, expect, it } from 'vitest'
import { createTestApp } from '../test/create-test-app'

describe('authenticated API response caching', () => {
  it('never caches session, progress, review list or review details across accounts', async () => {
    const fixture = createTestApp()
    try {
      const admin = await fixture.seedAdmin()
      const learner = await fixture.seedApprovedUser()
      for (const [path, cookie] of [
        ['/api/auth/session', learner.cookie],
        ['/api/progress', learner.cookie],
        ['/api/admin/users', admin.cookie],
        [`/api/admin/users/${learner.id}`, admin.cookie],
      ]) {
        const response = await fixture.app(new Request(`http://test.local${path}`, { headers: { cookie } }))
        expect(response.status, path).toBe(200)
        expect(response.headers.get('cache-control'), path).toBe('no-store')
      }
    } finally {
      fixture.close()
    }
  })
})
