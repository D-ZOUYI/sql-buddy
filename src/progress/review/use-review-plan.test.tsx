import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProgressProvider, type ProgressProviderResources } from '../ProgressProvider'
import { createInitialProgress, recordSubmission } from '../rules'
import { useReviewPlan } from './use-review-plan'

const state = recordSubmission(createInitialProgress('2026-10-01'), {
  questionId: 'filter-1', correct: true, localDate: '2026-10-01',
})
const resources: ProgressProviderResources = {
  initial: { state, persistent: true }, writable: false,
  coordinator: {
    run: async () => { throw new Error('read-only-review-must-not-write') },
    reload: async () => ({ state, persistent: true }),
    reset: async () => { throw new Error('read-only-review-must-not-reset') },
  },
}
const Probe = () => {
  const { plan, today } = useReviewPlan()
  return <><output aria-label="review date">{today}</output><output aria-label="due count">{plan.due.length}</output></>
}
const mount = () => render(<ProgressProvider resources={resources}><Probe /></ProgressProvider>)

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('review date boundary', () => {
  it('updates at Beijing midnight without mutating a read-only cache', async () => {
    vi.setSystemTime(new Date('2026-10-01T15:59:59.500Z'))
    const before = structuredClone(state)
    mount()
    expect(screen.getByLabelText('due count')).toHaveTextContent('0')
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    expect(screen.getByLabelText('review date')).toHaveTextContent('2026-10-02')
    expect(screen.getByLabelText('due count')).toHaveTextContent('1')
    expect(state).toEqual(before)
  })

  it('refreshes the date when a background page becomes visible', () => {
    vi.setSystemTime(new Date('2026-10-01T12:00:00Z'))
    mount()
    vi.setSystemTime(new Date('2026-10-02T12:00:00Z'))
    act(() => window.document.dispatchEvent(new Event('visibilitychange')))
    expect(screen.getByLabelText('review date')).toHaveTextContent('2026-10-02')
    expect(screen.getByLabelText('due count')).toHaveTextContent('1')
  })

  it('reschedules on pageshow without accumulating timers and cleans up on unmount', () => {
    vi.setSystemTime(new Date('2026-10-01T12:00:00Z'))
    const { unmount } = mount()
    const timers = vi.getTimerCount()
    act(() => {
      window.dispatchEvent(new Event('pageshow'))
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(vi.getTimerCount()).toBe(timers)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
