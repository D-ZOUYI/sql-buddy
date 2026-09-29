import { StrictMode, useEffect, useRef, useState } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ProgressProvider, useProgress, type ProgressContextValue } from './ProgressProvider'
import { createInitialProgress, submitProgress } from './rules'
import { PROGRESS_STORAGE_KEY } from './storage'
import type { ProgressActionResult, ProgressPersistence, StorageLike } from './types'
import type { ProgressCoordinator } from './transactions'

class MemoryStorage implements StorageLike {
  readonly entries = new Map<string, string>()
  getItem(key: string) { return this.entries.get(key) ?? null }
  setItem(key: string, value: string) { this.entries.set(key, value) }
  removeItem(key: string) { this.entries.delete(key) }
}

class ThrowingStorage implements StorageLike {
  getItem(_key: string): string | null { throw new Error('unavailable') }
  setItem(_key: string, _value: string): void { throw new Error('unavailable') }
  removeItem(_key: string): void { throw new Error('unavailable') }
}

class SpyStorage extends MemoryStorage {
  writeCount = 0
  removeCount = 0
  override setItem(key: string, value: string) { this.writeCount += 1; super.setItem(key, value) }
  override removeItem(key: string) { this.removeCount += 1; super.removeItem(key) }
}

class SaveThrowingStorage extends MemoryStorage {
  override setItem(_key: string, _value: string): void { throw new Error('save unavailable') }
}

const fakeCoordinator = (initial: ProgressPersistence) => {
  const run = vi.fn()
  const reset = vi.fn()
  const reload = vi.fn().mockResolvedValue(initial)
  const coordinator = { run, reset, reload } as unknown as ProgressCoordinator
  return { coordinator, run, reset, reload }
}

let capturedProgress: ProgressContextValue | null = null
const CapturingProbe = () => {
  capturedProgress = useProgress()
  return <>
    <output data-testid="injected-read-only">{String(capturedProgress.readOnly)}</output>
    <output data-testid="injected-action-error">{capturedProgress.actionError ?? ''}</output>
    <output data-testid="injected-revision">{capturedProgress.state.revision}</output>
  </>
}

const instant = (day: number) => new Date(`2026-09-${String(day).padStart(2, '0')}T04:00:00.000Z`)

const actionReferences: object[] = []
const IdentityProbe = () => {
  const progress = useProgress()
  const original = useRef(progress.actions)
  useEffect(() => { actionReferences.push(progress.actions) }, [progress.actions])
  return <>
    <output data-testid="actions-stable">{String(original.current === progress.actions)}</output>
    <button onClick={() => { void progress.actions.submit('filter-1', true) }}>identity submit</button>
  </>
}

const Probe = () => {
  const progress = useProgress()
  const [last, setLast] = useState<ProgressActionResult | null>(null)
  return <>
    <output data-testid="xp">{progress.state.xp}</output>
    <output data-testid="gems">{progress.state.gems}</output>
    <output data-testid="freezes">{progress.state.freezes}</output>
    <output data-testid="revision">{progress.state.revision}</output>
    <output data-testid="date">{progress.state.lastLearningDate ?? ''}</output>
    <output data-testid="settled">{progress.state.settledThrough}</output>
    <output data-testid="warning">{String(progress.persistenceWarning)}</output>
    <output data-testid="clock-warning">{String(progress.clockWarning)}</output>
    <output data-testid="persistent">{String(progress.persistent)}</output>
    <output data-testid="pending">{String(progress.persistencePending)}</output>
    <output data-testid="mistake">{progress.state.mistakes['filter-1']?.status ?? ''}</output>
    <output data-testid="challenge">{String(progress.state.challenges.filtering?.completed ?? false)}</output>
    <output data-testid="route">{progress.state.lastRoute ?? ''}</output>
    <output data-testid="receipt">{last?.accepted ? JSON.stringify(last.receipt) : last?.reason ?? ''}</output>
    <button onClick={async () => setLast(await progress.actions.submit('filter-1', true))}>submit</button>
    <button onClick={async () => setLast(await progress.actions.submit('filter-2', true))}>submit two</button>
    <button onClick={async () => setLast(await progress.actions.submit('filter-3', true))}>submit three</button>
    <button onClick={async () => setLast(await progress.actions.hint('filter-1'))}>hint</button>
    <button onClick={async () => setLast(await progress.actions.completeChallenge('filtering'))}>challenge</button>
    <button onClick={async () => setLast(await progress.actions.setLastRoute('/chapter/filtering'))}>route</button>
    <button onClick={async () => {
      const results = await Promise.all([
        progress.actions.submit('filter-1', true),
        progress.actions.submit('filter-2', true),
      ])
      setLast(results[1])
    }}>parallel</button>
    <button onClick={() => { void progress.reset() }}>reset</button>
  </>
}

describe('ProgressProvider', () => {
  it('uses injected resources and rejects every mutation before coordinator or reducer work when read-only', async () => {
    const initial = { state: createInitialProgress('2026-09-28'), persistent: true }
    const { coordinator, run, reset, reload } = fakeCoordinator(initial)
    const reducer = vi.fn()
    run.mockImplementation(async (_today: string, reduce: (state: typeof initial.state) => unknown) => {
      reducer()
      return { ...initial, result: reduce(initial.state) }
    })
    render(<ProgressProvider resources={{ initial, coordinator, writable: false }}><CapturingProbe /></ProgressProvider>)

    expect(screen.getByTestId('injected-read-only')).toHaveTextContent('true')
    await expect(capturedProgress?.actions.submit('filter-1', true)).rejects.toMatchObject({ code: 'offline_readonly' })
    await expect(capturedProgress?.actions.hint('filter-1')).rejects.toMatchObject({ code: 'offline_readonly' })
    await expect(capturedProgress?.actions.completeChallenge('filtering')).rejects.toMatchObject({ code: 'offline_readonly' })
    await expect(capturedProgress?.actions.purchaseFreeze('offline-test')).rejects.toMatchObject({ code: 'offline_readonly' })
    await expect(capturedProgress?.actions.setLastRoute('/chapter/filtering')).rejects.toMatchObject({ code: 'offline_readonly' })
    await expect(capturedProgress?.actions.settle()).rejects.toMatchObject({ code: 'offline_readonly' })
    await expect(capturedProgress?.reset()).rejects.toMatchObject({ code: 'offline_readonly' })

    expect(run).not.toHaveBeenCalled()
    expect(reset).not.toHaveBeenCalled()
    expect(reducer).not.toHaveBeenCalled()
    expect(screen.getByTestId('injected-revision')).toHaveTextContent('0')
    await waitFor(() => expect(screen.getByTestId('injected-action-error')).toHaveTextContent('offline_readonly'))
    expect(reload).not.toHaveBeenCalled()
  })

  it('allows reload while read-only and clears a previous write error without settling', async () => {
    const initial = { state: createInitialProgress('2026-09-28'), persistent: true }
    const refreshed = { ...initial, state: { ...initial.state, revision: 3, xp: 15 } }
    const { coordinator, run, reload } = fakeCoordinator(initial)
    reload.mockResolvedValue(refreshed)
    render(<ProgressProvider resources={{ initial, coordinator, writable: false }}><CapturingProbe /></ProgressProvider>)

    await expect(capturedProgress?.actions.submit('filter-1', true)).rejects.toMatchObject({ code: 'offline_readonly' })
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: PROGRESS_STORAGE_KEY })))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByTestId('injected-revision')).toHaveTextContent('3'))
    expect(screen.getByTestId('injected-action-error')).toHaveTextContent('')
    expect(run).not.toHaveBeenCalled()
  })

  it('does not settle on mount, focus, visibility, or midnight while read-only', async () => {
    vi.useFakeTimers()
    try {
      const initial = { state: createInitialProgress('2026-09-28'), persistent: true }
      const { coordinator, run } = fakeCoordinator(initial)
      render(<ProgressProvider resources={{ initial, coordinator, writable: false }}><CapturingProbe /></ProgressProvider>)
      act(() => {
        window.dispatchEvent(new Event('focus'))
        document.dispatchEvent(new Event('visibilitychange'))
        vi.runOnlyPendingTimers()
      })
      await act(async () => { await Promise.resolve() })
      expect(run).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('runs accepted writes through writable injected resources and exposes writable state', async () => {
    const initial = { state: createInitialProgress('2026-09-28'), persistent: true }
    const { coordinator, run } = fakeCoordinator(initial)
    run.mockImplementation(async (_today: string, reduce: (state: typeof initial.state) => { state: typeof initial.state; result: unknown }) => {
      const reduced = reduce(initial.state)
      return { ...initial, state: reduced.state, result: reduced.result }
    })
    render(<ProgressProvider resources={{ initial, coordinator, writable: true }}><CapturingProbe /></ProgressProvider>)

    expect(screen.getByTestId('injected-read-only')).toHaveTextContent('false')
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    run.mockClear()
    await act(async () => {
      await capturedProgress?.actions.submit('filter-1', true)
    })
    expect(run).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('injected-revision')).toHaveTextContent('0')
    expect(screen.getByTestId('injected-action-error')).toHaveTextContent('')
  })

  it('does not hot-swap injected resources during a rerender', async () => {
    const first = { state: createInitialProgress('2026-09-28'), persistent: true }
    const second = { state: { ...first.state, revision: 9 }, persistent: true }
    const firstResources = fakeCoordinator(first)
    const secondResources = fakeCoordinator(second)
    const view = render(<ProgressProvider resources={{ initial: first, coordinator: firstResources.coordinator, writable: false }}><CapturingProbe /></ProgressProvider>)

    view.rerender(<ProgressProvider resources={{ initial: second, coordinator: secondResources.coordinator, writable: true }}><CapturingProbe /></ProgressProvider>)
    expect(screen.getByTestId('injected-read-only')).toHaveTextContent('true')
    expect(screen.getByTestId('injected-revision')).toHaveTextContent('0')
    await expect(capturedProgress?.actions.submit('filter-1', true)).rejects.toMatchObject({ code: 'offline_readonly' })
    expect(secondResources.run).not.toHaveBeenCalled()
    expect(firstResources.run).not.toHaveBeenCalled()
  })

  it('clears a read-only write error after remounting writable resources and accepting a write', async () => {
    const initial = { state: createInitialProgress('2026-09-28'), persistent: true }
    const readOnlyResources = fakeCoordinator(initial)
    const writableResources = fakeCoordinator(initial)
    writableResources.run.mockImplementation(async (_today: string, reduce: (state: typeof initial.state) => { state: typeof initial.state; result: unknown }) => {
      const reduced = reduce(initial.state)
      return { ...initial, state: reduced.state, result: reduced.result }
    })
    const view = render(<ProgressProvider key="read-only" resources={{ initial, coordinator: readOnlyResources.coordinator, writable: false }}><CapturingProbe /></ProgressProvider>)

    await expect(capturedProgress?.actions.submit('filter-1', true)).rejects.toMatchObject({ code: 'offline_readonly' })
    await waitFor(() => expect(screen.getByTestId('injected-action-error')).toHaveTextContent('offline_readonly'))
    view.rerender(<ProgressProvider key="writable" resources={{ initial, coordinator: writableResources.coordinator, writable: true }}><CapturingProbe /></ProgressProvider>)
    await waitFor(() => expect(writableResources.run).toHaveBeenCalledTimes(1))
    writableResources.run.mockClear()
    await act(async () => { await capturedProgress?.actions.submit('filter-1', true) })
    expect(writableResources.run).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('injected-action-error')).toHaveTextContent('')
  })

  it('returns the saved first-completion receipt and publishes its Beijing-date state', async () => {
    const user = userEvent.setup()
    const storage = new MemoryStorage()
    render(<ProgressProvider storage={storage} clock={() => instant(1)}><Probe /></ProgressProvider>)
    await user.click(screen.getByRole('button', { name: 'submit' }))
    await waitFor(() => expect(screen.getByTestId('xp')).toHaveTextContent('15'))
    expect(screen.getByTestId('gems')).toHaveTextContent('10')
    expect(screen.getByTestId('date')).toHaveTextContent('2026-09-01')
    expect(screen.getByTestId('receipt')).toHaveTextContent('"xp":15')
    expect(screen.getByTestId('receipt')).toHaveTextContent('"dailyGems":10')
    expect(JSON.parse(storage.getItem(PROGRESS_STORAGE_KEY) ?? '{}').revision).toBe(1)
  })

  it('queues rapid actions without losing either update', async () => {
    const user = userEvent.setup()
    const storage = new MemoryStorage()
    render(<ProgressProvider storage={storage} clock={() => instant(1)}><Probe /></ProgressProvider>)
    await user.click(screen.getByRole('button', { name: 'parallel' }))
    await waitFor(() => expect(screen.getByTestId('revision')).toHaveTextContent('2'))
    const saved = JSON.parse(storage.getItem(PROGRESS_STORAGE_KEY) ?? '{}')
    expect(saved.xp).toBe(30)
    expect(Object.keys(saved.questions)).toEqual(expect.arrayContaining(['filter-1', 'filter-2']))
  })

  it('persists hints without creating a reward receipt', async () => {
    const user = userEvent.setup()
    const storage = new MemoryStorage()
    render(<ProgressProvider storage={storage} clock={() => instant(1)}><Probe /></ProgressProvider>)
    await user.click(screen.getByRole('button', { name: 'hint' }))
    await waitFor(() => expect(screen.getByTestId('mistake')).toHaveTextContent('pending'))
    expect(screen.getByTestId('receipt')).toHaveTextContent('null')
    expect(screen.getByTestId('xp')).toHaveTextContent('0')
  })

  it('returns the real challenge receipt after the chapter becomes unlocked', async () => {
    const user = userEvent.setup()
    const storage = new MemoryStorage()
    let now = instant(1)
    render(<ProgressProvider storage={storage} clock={() => now}><Probe /></ProgressProvider>)
    await user.click(screen.getByRole('button', { name: 'submit' }))
    await user.click(screen.getByRole('button', { name: 'submit two' }))
    await user.click(screen.getByRole('button', { name: 'submit three' }))
    now = instant(2)
    await user.click(screen.getByRole('button', { name: 'challenge' }))
    await waitFor(() => expect(screen.getByTestId('challenge')).toHaveTextContent('true'))
    expect(screen.getByTestId('receipt')).toHaveTextContent('"xp":20')
    expect(screen.getByTestId('date')).toHaveTextContent('2026-09-02')
  })

  it('settles only ended days when mounting and keeps the current day untouched', async () => {
    const storage = new MemoryStorage()
    const learned = submitProgress(createInitialProgress('2026-09-01'), {
      questionId: 'filter-1', correct: true, localDate: '2026-09-01',
    }).state
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(learned))
    render(<ProgressProvider storage={storage} clock={() => instant(3)}><Probe /></ProgressProvider>)
    await waitFor(() => expect(screen.getByTestId('settled')).toHaveTextContent('2026-09-02'))
    expect(screen.getByTestId('freezes')).toHaveTextContent('0')
    const saved = JSON.parse(storage.getItem(PROGRESS_STORAGE_KEY) ?? '{}')
    expect(saved.activity['2026-09-02']).toMatchObject({ kind: 'frozen' })
    expect(saved.activity['2026-09-03']).toBeUndefined()
  })

  it('reloads a newer snapshot after a storage event', async () => {
    const storage = new MemoryStorage()
    render(<ProgressProvider storage={storage} clock={() => instant(1)}><Probe /></ProgressProvider>)
    const external = submitProgress(createInitialProgress('2026-09-01'), {
      questionId: 'filter-1', correct: true, localDate: '2026-09-01',
    }).state
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ ...external, revision: 7 }))
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: PROGRESS_STORAGE_KEY })))
    await waitFor(() => expect(screen.getByTestId('revision')).toHaveTextContent('7'))
    expect(screen.getByTestId('xp')).toHaveTextContent('15')
  })

  it('rejects a backwards clock, preserves state, and clears the warning after recovery', async () => {
    const user = userEvent.setup()
    let now = instant(4)
    render(<ProgressProvider storage={new MemoryStorage()} clock={() => now}><Probe /></ProgressProvider>)
    now = instant(3)
    await user.click(screen.getByRole('button', { name: 'route' }))
    expect(screen.getByTestId('clock-warning')).toHaveTextContent('true')
    expect(screen.getByTestId('route')).toHaveTextContent('')
    now = instant(4)
    await user.click(screen.getByRole('button', { name: 'route' }))
    expect(screen.getByTestId('clock-warning')).toHaveTextContent('false')
    expect(screen.getByTestId('route')).toHaveTextContent('/chapter/filtering')
  })

  it('stays usable in memory and preserves a nonblocking warning after save failure', async () => {
    const user = userEvent.setup()
    render(<ProgressProvider storage={new SaveThrowingStorage()} clock={() => instant(1)}><Probe /></ProgressProvider>)
    await user.click(screen.getByRole('button', { name: 'submit' }))
    await waitFor(() => expect(screen.getByTestId('warning')).toHaveTextContent('true'))
    expect(screen.getByTestId('xp')).toHaveTextContent('15')
    expect(screen.getByTestId('persistent')).toHaveTextContent('false')
  })

  it('continues in memory when reading storage is unavailable', async () => {
    const user = userEvent.setup()
    render(<ProgressProvider storage={new ThrowingStorage()} clock={() => instant(1)}><Probe /></ProgressProvider>)
    await user.click(screen.getByRole('button', { name: 'submit' }))
    expect(screen.getByTestId('xp')).toHaveTextContent('15')
    expect(screen.getByTestId('warning')).toHaveTextContent('true')
  })

  it('writes each committed action exactly once in StrictMode and resets to a saved V2 snapshot', async () => {
    const user = userEvent.setup()
    const storage = new SpyStorage()
    render(<StrictMode><ProgressProvider storage={storage} clock={() => instant(1)}><Probe /></ProgressProvider></StrictMode>)
    expect(storage.writeCount).toBe(0)
    await user.click(screen.getByRole('button', { name: 'submit' }))
    await waitFor(() => expect(storage.writeCount).toBe(1))
    await user.click(screen.getByRole('button', { name: 'reset' }))
    await waitFor(() => expect(storage.writeCount).toBe(2))
    expect(storage.removeCount).toBe(0)
    expect(JSON.parse(storage.getItem(PROGRESS_STORAGE_KEY) ?? '{}')).toMatchObject({ version: 2, xp: 0 })
  })

  it('keeps action identities stable and removes lifecycle listeners on unmount', async () => {
    const user = userEvent.setup()
    actionReferences.length = 0
    const removeWindow = vi.spyOn(window, 'removeEventListener')
    const removeDocument = vi.spyOn(document, 'removeEventListener')
    const view = render(<ProgressProvider storage={new MemoryStorage()} clock={() => instant(1)}><IdentityProbe /></ProgressProvider>)
    await user.click(screen.getByRole('button', { name: 'identity submit' }))
    expect(screen.getByTestId('actions-stable')).toHaveTextContent('true')
    expect(new Set(actionReferences).size).toBe(1)
    view.unmount()
    expect(removeWindow).toHaveBeenCalledWith('focus', expect.any(Function))
    expect(removeWindow).toHaveBeenCalledWith('storage', expect.any(Function))
    expect(removeDocument).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
  })

  it('renders safely on the server without window or default storage', () => {
    vi.stubGlobal('window', undefined)
    try {
      const html = renderToString(<ProgressProvider><Probe /></ProgressProvider>)
      expect(html).toContain('data-testid="persistent">false')
      expect(html).toContain('data-testid="warning">true')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
