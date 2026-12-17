import { describe, expect, it, vi } from 'vitest'
import { createInitialProgress, submitProgress } from '../rules'
import { ApiError, type ApiTransport } from '../../api/client'
import {
  ProgressProtocolError,
  createProgressApi,
  isProgressEnvelope,
  type ProgressEnvelope,
} from './api'

const envelope = (state = createInitialProgress('2026-09-30')): ProgressEnvelope => ({
  state,
  revision: state.revision,
  importChoice: null,
  isInitial: state.revision === 0,
})

const transport = (request: unknown): ApiTransport => ({
  request: request as ApiTransport['request'],
  onAuthInvalidated: () => () => undefined,
})

describe('progress API', () => {
  it('uses exact progress routes and JSON request bodies', async () => {
    const state = submitProgress(createInitialProgress('2026-09-30'), {
      questionId: 'filter-1', correct: true, localDate: '2026-09-30',
    }).state
    const response = envelope(state)
    const request = vi.fn(async (path: string, init?: RequestInit) => {
      if (init?.method !== 'GET') expect(init?.headers).toEqual({ 'Content-Type': 'application/json' })
      if (path === '/api/progress') return response
      if (path === '/api/progress/import') return response
      if (path === '/api/progress/reset') return response
      throw new Error(`unexpected path ${path}`)
    })
    const api = createProgressApi(transport(request))

    await api.load()
    await api.save(0, state)
    await api.decideImport('local', state)
    await api.decideImport('cloud')
    await api.reset(0)

    expect(request).toHaveBeenNthCalledWith(1, '/api/progress', { method: 'GET' })
    expect(request).toHaveBeenNthCalledWith(2, '/api/progress', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ baseRevision: 0, state }),
    }))
    expect(request).toHaveBeenNthCalledWith(3, '/api/progress/import', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ choice: 'local', state }),
    }))
    expect(request).toHaveBeenNthCalledWith(4, '/api/progress/import', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ choice: 'cloud' }),
    }))
    expect(request).toHaveBeenNthCalledWith(5, '/api/progress/reset', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ baseRevision: 0 }),
    }))
  })

  it('rejects foreign envelope metadata and incoherent revisions', async () => {
    const state = createInitialProgress('2026-09-30')
    const request = vi.fn(async () => ({
      state,
      revision: 7,
      importChoice: null,
      isInitial: true,
    }))
    const api = createProgressApi(transport(request))

    await expect(api.load()).rejects.toBeInstanceOf(ProgressProtocolError)
    expect(isProgressEnvelope({ ...envelope(), foreign: true })).toBe(false)
  })

  it('rejects malformed nested state instead of trusting isProgressStateV2 metadata', async () => {
    const state = createInitialProgress('2026-09-30')
    const response = {
      ...envelope(state),
      state: { ...state, ledger: { 'welcome:v2': { ...state.ledger['welcome:v2'], foreign: true } } },
    }
    const api = createProgressApi(transport(async () => response))

    await expect(api.load()).rejects.toMatchObject({ code: 'invalid_progress_response' })
  })

  it('preserves typed server errors from the shared transport', async () => {
    const failure = new ApiError(409, 'progress_conflict', 'progress_conflict')
    const api = createProgressApi(transport(async () => { throw failure }))

    await expect(api.save(0, createInitialProgress('2026-09-30'))).rejects.toBe(failure)
  })
})
