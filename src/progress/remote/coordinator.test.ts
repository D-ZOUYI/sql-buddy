import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { createInitialProgress, submitProgress } from '../rules'
import { ProgressWriteError, type ProgressState } from '../types'
import { createRemoteProgressCoordinator } from './coordinator'
import type { ProgressApi, ProgressEnvelope } from './api'

const makeEnvelope = (state: ProgressState, importChoice: 'local' | 'cloud' | null = null): ProgressEnvelope => ({
  state, revision: state.revision, importChoice, isInitial: state.revision === 0,
})

const lesson = (questionId: string) => (latest: ProgressState) => {
  const result = submitProgress(latest, { questionId, correct: true, localDate: '2026-09-30' })
  return { state: result.state, result }
}

const apiFrom = (initial: ProgressState, save: ProgressApi['save']): ProgressApi => ({
  load: vi.fn(async () => makeEnvelope(initial)),
  save,
  decideImport: vi.fn(async (_choice, state = initial) => makeEnvelope(state)),
  reset: vi.fn(async (revision) => makeEnvelope({ ...createInitialProgress('2026-09-30'), revision: revision + 1 })),
})

describe('remote progress coordinator', () => {
  it('reloads and replays one pure action after a revision conflict', async () => {
    const initial = createInitialProgress('2026-09-30')
    const remote = {
      ...submitProgress(initial, { questionId: 'filter-2', correct: true, localDate: '2026-09-30' }).state,
      revision: 1,
    }
    const save = vi.fn()
      .mockRejectedValueOnce(new ApiError(409, 'progress_conflict', 'progress_conflict'))
      .mockResolvedValueOnce(makeEnvelope({ ...remote, ...submitProgress(remote, {
      questionId: 'filter-1', correct: true, localDate: '2026-09-30',
      }).state, revision: 2 }))
    const api = apiFrom(initial, save)
    ;(api.load as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeEnvelope(remote))
    const coordinator = createRemoteProgressCoordinator(api, initial, vi.fn())

    const outcome = await coordinator.run('2026-09-30', lesson('filter-1'))

    expect(api.load).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledTimes(2)
    expect(outcome.state.questions['filter-1']?.completed).toBe(true)
    expect(outcome.state.questions['filter-2']?.completed).toBe(true)
  })

  it('stops after the second conflict without publishing a failed candidate', async () => {
    const initial = createInitialProgress('2026-09-30')
    const save = vi.fn().mockRejectedValue(new ApiError(409, 'progress_conflict', 'progress_conflict'))
    const cache = vi.fn()
    const coordinator = createRemoteProgressCoordinator(apiFrom(initial, save), initial, cache)

    await expect(coordinator.run('2026-09-30', lesson('filter-1'))).rejects.toMatchObject({
      code: 'progress_conflict',
    })
    expect(save).toHaveBeenCalledTimes(2)
    expect(cache).not.toHaveBeenCalled()
  })

  it('preserves no-op semantics and serializes queued saves', async () => {
    const initial = createInitialProgress('2026-09-30')
    const deferred: Array<() => void> = []
    const save = vi.fn((_revision: number, state: ProgressState) => new Promise<ProgressEnvelope>((resolve) => {
      deferred.push(() => resolve(makeEnvelope(state)))
    }))
    const api = apiFrom(initial, save)
    const coordinator = createRemoteProgressCoordinator(api, initial, vi.fn())

    const noOp = await coordinator.run('2026-09-30', (latest) => ({ state: latest, result: 'same' }))
    expect(noOp.state).toBe(initial)
    expect(save).not.toHaveBeenCalled()
    const first = coordinator.run('2026-09-30', lesson('filter-1'))
    const second = coordinator.run('2026-09-30', lesson('filter-2'))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    deferred.shift()?.()
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    deferred.shift()?.()
    await expect(first).resolves.toMatchObject({ state: { revision: 1 } })
    await expect(second).resolves.toMatchObject({ state: { revision: 2 } })
  })

  it('does not publish cache or memory after a failed write', async () => {
    const initial = createInitialProgress('2026-09-30')
    const save = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const cache = vi.fn()
    const api = apiFrom(initial, save)
    const coordinator = createRemoteProgressCoordinator(api, initial, cache)

    await expect(coordinator.run('2026-09-30', lesson('filter-1'))).rejects.toThrow('Failed to fetch')
    expect(cache).not.toHaveBeenCalled()
    await expect(coordinator.reload('2026-09-30')).resolves.toMatchObject({ state: initial })
  })

  it('surfaces reset conflicts without reloading and retrying an erase', async () => {
    const initial = createInitialProgress('2026-09-30')
    const api = apiFrom(initial, vi.fn())
    ;(api.reset as ReturnType<typeof vi.fn>).mockRejectedValue(new ApiError(409, 'progress_conflict', 'progress_conflict'))
    const coordinator = createRemoteProgressCoordinator(api, initial, vi.fn())

    await expect(coordinator.reset('2026-09-30')).rejects.toEqual(expect.objectContaining({ code: 'progress_conflict' }))
    expect(api.load).not.toHaveBeenCalled()
    expect(api.reset).toHaveBeenCalledTimes(1)
  })

  it('disposes queued and in-flight operations before they can publish cache', async () => {
    const initial = createInitialProgress('2026-09-30')
    let resolveSave: ((value: ProgressEnvelope) => void) | undefined
    const save = vi.fn(() => new Promise<ProgressEnvelope>((resolve) => { resolveSave = resolve }))
    const cache = vi.fn()
    const api = apiFrom(initial, save)
    const coordinator = createRemoteProgressCoordinator(api, initial, cache)
    const first = coordinator.run('2026-09-30', lesson('filter-1'))
    const second = coordinator.run('2026-09-30', lesson('filter-2'))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    coordinator.dispose()
    resolveSave?.(makeEnvelope({ ...initial, revision: 1 }))
    await expect(first).rejects.toMatchObject({ code: 'disposed' })
    await expect(second).rejects.toMatchObject({ code: 'disposed' })
    expect(save).toHaveBeenCalledTimes(1)
    expect(cache).not.toHaveBeenCalled()
  })
})
