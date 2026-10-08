import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { ProgressProvider, useProgress } from '../ProgressProvider'
import { isProgressStateV2 } from '../migrations'
import { createInitialProgress, recordSubmission } from '../rules'
import { createRemoteProgressCoordinator } from '../remote/coordinator'
import type { ProgressApi, ProgressEnvelope } from '../remote/api'
import type { ProgressState } from '../types'
import { claimDailyQuests, type DailyQuestClaimResult } from './daily-quests'

const today = '2026-10-08'
const clock = () => new Date(`${today}T04:00:00Z`)
const ready = () => ['filter-1', 'filter-2'].reduce((state, questionId) => recordSubmission(state, { questionId, correct: true, localDate: today }), createInitialProgress(today))
const envelope = (state: ProgressState): ProgressEnvelope => ({ state, revision: state.revision, isInitial: state.revision === 0, importChoice: null })

const setup = (initial = ready(), writable = true, injectedSave?: ProgressApi['save']) => {
  let stored = initial
  const save = vi.fn(injectedSave ?? (async (revision: number, candidate: ProgressState) => {
    if (revision !== stored.revision) throw new ApiError(409, 'progress_conflict', 'progress_conflict')
    if (!isProgressStateV2(candidate)) throw new Error('invalid_progress_state')
    stored = candidate
    return envelope(stored)
  }))
  const api: ProgressApi = {
    load: vi.fn(async () => envelope(stored)), save,
    decideImport: vi.fn(async () => envelope(stored)), reset: vi.fn(async () => envelope(stored)),
  }
  const cache = vi.fn()
  const coordinator = createRemoteProgressCoordinator(api, initial, cache)
  const hook = renderHook(() => useProgress(), { wrapper: ({ children }) => <ProgressProvider clock={clock} resources={{ initial: { state: initial, persistent: true }, coordinator, writable }}>{children}</ProgressProvider> })
  return { ...hook, save, api, cache, coordinator, stored: () => stored, replace: (state: ProgressState) => { stored = state } }
}

describe('daily task claim transactions', () => {
  it('publishes a reward only after the cloud save completes', async () => {
    let release: ((value: ProgressEnvelope) => void) | undefined
    let candidate: ProgressState | undefined
    const fixture = setup(ready(), true, async (_revision, state) => {
      candidate = state
      return await new Promise<ProgressEnvelope>((resolve) => { release = resolve })
    })
    await waitFor(() => expect(fixture.result.current.persistencePending).toBe(false))
    let promise!: Promise<DailyQuestClaimResult>
    act(() => { promise = fixture.result.current.actions.claimDailyQuests() })
    await waitFor(() => expect(fixture.save).toHaveBeenCalledTimes(1))
    expect(fixture.result.current.state.gems).toBe(10)
    expect(fixture.result.current.persistencePending).toBe(true)
    await act(async () => { release!(envelope(candidate!)); await promise })
    expect(fixture.result.current.state.gems).toBe(15)
    expect(fixture.result.current.state.revision).toBe(1)
    expect(fixture.result.current.state.xp).toBe(30)
    expect(fixture.cache).toHaveBeenCalledTimes(1)
  })

  it('serializes simultaneous claims and persists only one bonus', async () => {
    const fixture = setup()
    await waitFor(() => expect(fixture.result.current.persistencePending).toBe(false))
    const actions = fixture.result.current.actions
    let results!: DailyQuestClaimResult[]
    await act(async () => { results = await Promise.all([actions.claimDailyQuests(), actions.claimDailyQuests()]) })
    expect(results.map(({ reason }) => reason)).toEqual(['claimed', 'already-claimed'])
    expect(fixture.save).toHaveBeenCalledTimes(1)
    expect(fixture.stored().gems).toBe(15)
    expect(fixture.result.current.actions).toBe(actions)
  })

  it('rejects offline claims before any coordinator or cache operation', async () => {
    const fixture = setup(ready(), false)
    await act(async () => { await expect(fixture.result.current.actions.claimDailyQuests()).rejects.toMatchObject({ code: 'offline_readonly' }) })
    expect(fixture.save).not.toHaveBeenCalled()
    expect(fixture.cache).not.toHaveBeenCalled()
    expect(fixture.result.current.state.gems).toBe(10)
  })

  it('keeps the original state and surfaces a failed save so a claim can be retried', async () => {
    const fixture = setup(ready(), true, async () => { throw new TypeError('Failed to fetch') })
    await waitFor(() => expect(fixture.result.current.persistencePending).toBe(false))
    await act(async () => { await expect(fixture.result.current.actions.claimDailyQuests()).rejects.toThrow('Failed to fetch') })
    expect(fixture.result.current.state.gems).toBe(10)
    expect(fixture.result.current.state.ledger[`quest:${today}`]).toBeUndefined()
    expect(fixture.result.current.actionError).toBe('Failed to fetch')
    expect(fixture.cache).not.toHaveBeenCalled()
  })

  it('replays against another device already claiming without a second bonus write', async () => {
    const fixture = setup()
    await waitFor(() => expect(fixture.result.current.persistencePending).toBe(false))
    const elsewhere = { ...claimDailyQuests(ready(), today).state, revision: 1 }
    fixture.replace(elsewhere)
    let result!: DailyQuestClaimResult
    await act(async () => { result = await fixture.result.current.actions.claimDailyQuests() })
    expect(result.reason).toBe('already-claimed')
    expect(result.gems).toBe(0)
    expect(fixture.save).toHaveBeenCalledTimes(1)
    expect(fixture.api.load).toHaveBeenCalledTimes(1)
    expect(fixture.result.current.state).toEqual(elsewhere)
  })

  it('disposes an in-flight old-account claim before it can publish', async () => {
    let release: ((value: ProgressEnvelope) => void) | undefined
    let candidate: ProgressState | undefined
    const fixture = setup(ready(), true, async (_revision, state) => {
      candidate = state
      return await new Promise<ProgressEnvelope>((resolve) => { release = resolve })
    })
    await waitFor(() => expect(fixture.result.current.persistencePending).toBe(false))
    let promise!: Promise<DailyQuestClaimResult>
    act(() => { promise = fixture.result.current.actions.claimDailyQuests() })
    await waitFor(() => expect(fixture.save).toHaveBeenCalledTimes(1))
    await act(async () => {
      fixture.coordinator.dispose()
      release!(envelope(candidate!))
      await expect(promise).rejects.toMatchObject({ code: 'disposed' })
    })
    expect(fixture.cache).not.toHaveBeenCalled()
    expect(fixture.result.current.state.gems).toBe(10)
  })

  it('refuses to claim with a clock older than the confirmed account date', async () => {
    const fixture = setup({ ...ready(), lastObservedDate: '2026-10-09' })
    await waitFor(() => expect(fixture.result.current.persistencePending).toBe(false))
    await act(async () => { expect(await fixture.result.current.actions.claimDailyQuests()).toMatchObject({ reason: 'clock-backward', gems: 0 }) })
    expect(fixture.result.current.clockWarning).toBe(true)
    expect(fixture.save).not.toHaveBeenCalled()
    expect(fixture.result.current.state.gems).toBe(10)
  })
})
