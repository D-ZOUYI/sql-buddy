import { describe, expect, it } from 'vitest'
import { createApiApp } from './app'

describe('createApiApp', () => {
  it('returns the health payload for GET /api/health', async () => {
    const app = createApiApp()

    const response = await app(new Request('http://localhost/api/health'))

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      ok: true,
      service: 'sql-buddy-api',
    })
  })

  it('returns the exact not-found payload for unknown endpoints', async () => {
    const app = createApiApp()

    const response = await app(new Request('http://localhost/api/missing'))

    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toEqual({
      error: {
        code: 'not_found',
        message: '接口不存在',
      },
    })
  })
})
