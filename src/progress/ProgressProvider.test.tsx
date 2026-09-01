import { StrictMode, useEffect, useRef } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ProgressProvider, useProgress } from './ProgressProvider'
import type { StorageLike } from './types'

class MemoryStorage implements StorageLike {
  private readonly entries = new Map<string, string>()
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

  override setItem(key: string, value: string) {
    this.writeCount += 1
    super.setItem(key, value)
  }

  override removeItem(key: string) {
    this.removeCount += 1
    super.removeItem(key)
  }
}

class SaveThrowingStorage extends MemoryStorage {
  override setItem(_key: string, _value: string): void { throw new Error('save unavailable') }
}

const actionReferences: object[] = []
const IdentityProbe = () => {
  const progress = useProgress()
  const original = useRef(progress.actions)
  useEffect(() => { actionReferences.push(progress.actions) }, [progress.actions])
  return <>
    <output data-testid="actions-stable">{String(original.current === progress.actions)}</output>
    <button onClick={() => progress.actions.submit('filter-1', true)}>identity submit</button>
  </>
}

const Probe = () => {
  const progress = useProgress()
  return <>
    <output data-testid="xp">{progress.state.xp}</output>
    <output data-testid="date">{progress.state.lastLearningDate ?? ''}</output>
    <output data-testid="warning">{String(progress.persistenceWarning)}</output>
    <output data-testid="persistent">{String(progress.persistent)}</output>
    <output data-testid="mistake">{progress.state.mistakes['filter-1']?.status ?? ''}</output>
    <output data-testid="challenge">{String(progress.state.challenges.filtering?.completed ?? false)}</output>
    <output data-testid="route">{progress.state.lastRoute ?? ''}</output>
    <button onClick={() => progress.actions.submit('filter-1', true)}>submit</button>
    <button onClick={() => progress.actions.submit('filter-2', true)}>submit two</button>
    <button onClick={() => progress.actions.submit('filter-3', true)}>submit three</button>
    <button onClick={() => progress.actions.hint('filter-1')}>hint</button>
    <button onClick={() => progress.actions.completeChallenge('filtering')}>challenge</button>
    <button onClick={() => progress.actions.setLastRoute('/chapter/filtering')}>route</button>
    <button onClick={() => progress.reset()}>reset</button>
  </>
}

describe('ProgressProvider', () => {
  it('gets the local date at the UI boundary, applies pure transitions, and persists them', async () => {
    const user = userEvent.setup()
    const storage = new MemoryStorage()
    render(<ProgressProvider storage={storage} clock={() => new Date(2026, 8, 1)}><Probe /></ProgressProvider>)

    await user.click(screen.getByRole('button', { name: 'submit' }))

    expect(screen.getByTestId('xp')).toHaveTextContent('15')
    expect(screen.getByTestId('date')).toHaveTextContent('2026-09-01')
    expect(screen.getByTestId('warning')).toHaveTextContent('false')
    expect(JSON.parse(storage.getItem('sql-buddy-progress') ?? '{}').questions['filter-1'].completed).toBe(true)

    await user.click(screen.getByRole('button', { name: 'reset' }))
    expect(screen.getByTestId('xp')).toHaveTextContent('0')
    expect(storage.getItem('sql-buddy-progress')).toBeNull()
  })

  it('delegates hint creation and persists its pending mistake using the injected date', async () => {
    const user = userEvent.setup()
    const storage = new MemoryStorage()
    render(<ProgressProvider storage={storage} clock={() => new Date(2026, 8, 1)}><Probe /></ProgressProvider>)

    await user.click(screen.getByRole('button', { name: 'hint' }))

    expect(screen.getByTestId('mistake')).toHaveTextContent('pending')
    expect(JSON.parse(storage.getItem('sql-buddy-progress') ?? '{}').mistakes['filter-1']).toEqual({
      status: 'pending', firstErrorOn: '2026-09-01', lastErrorOn: '2026-09-01', masteredOn: null,
    })
  })

  it('completes an unlocked challenge with the injected date and persists its streak effect', async () => {
    const user = userEvent.setup()
    const storage = new MemoryStorage()
    let currentDate = new Date(2026, 8, 1)
    render(<ProgressProvider storage={storage} clock={() => currentDate}><Probe /></ProgressProvider>)

    await user.click(screen.getByRole('button', { name: 'submit' }))
    await user.click(screen.getByRole('button', { name: 'submit two' }))
    await user.click(screen.getByRole('button', { name: 'submit three' }))
    currentDate = new Date(2026, 8, 2)
    await user.click(screen.getByRole('button', { name: 'challenge' }))

    expect(screen.getByTestId('challenge')).toHaveTextContent('true')
    expect(screen.getByTestId('date')).toHaveTextContent('2026-09-02')
    const persisted = JSON.parse(storage.getItem('sql-buddy-progress') ?? '{}')
    expect(persisted.challenges.filtering).toEqual({ completed: true, completedOn: '2026-09-02' })
    expect(persisted.streak).toBe(2)
  })

  it('persists lastRoute and safely accepts a repeated route update', async () => {
    const user = userEvent.setup()
    const storage = new MemoryStorage()
    render(<ProgressProvider storage={storage} clock={() => new Date(2026, 8, 1)}><Probe /></ProgressProvider>)

    await user.click(screen.getByRole('button', { name: 'route' }))
    await user.click(screen.getByRole('button', { name: 'route' }))

    expect(screen.getByTestId('route')).toHaveTextContent('/chapter/filtering')
    expect(JSON.parse(storage.getItem('sql-buddy-progress') ?? '{}').lastRoute).toBe('/chapter/filtering')
  })

  it('remains usable in memory and displays its nonblocking persistence warning when storage throws', async () => {
    const user = userEvent.setup()
    render(<ProgressProvider storage={new ThrowingStorage()} clock={() => new Date(2026, 8, 1)}><Probe /></ProgressProvider>)

    expect(screen.getByTestId('persistent')).toHaveTextContent('false')
    expect(screen.getByTestId('warning')).toHaveTextContent('true')
    await user.click(screen.getByRole('button', { name: 'submit' }))
    await user.click(screen.getByRole('button', { name: 'route' }))

    expect(screen.getByTestId('xp')).toHaveTextContent('15')
    expect(screen.getByTestId('route')).toHaveTextContent('/chapter/filtering')
    expect(screen.getByTestId('persistent')).toHaveTextContent('false')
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

  it('persists one committed submit in StrictMode without initial or reset writes', async () => {
    const user = userEvent.setup()
    const storage = new SpyStorage()
    render(<StrictMode><ProgressProvider storage={storage} clock={() => new Date(2026, 8, 1)}><Probe /></ProgressProvider></StrictMode>)

    expect(storage.writeCount).toBe(0)
    await user.click(screen.getByRole('button', { name: 'submit' }))
    await waitFor(() => expect(storage.writeCount).toBe(1))
    expect(screen.getByTestId('xp')).toHaveTextContent('15')

    await user.click(screen.getByRole('button', { name: 'reset' }))
    expect(storage.removeCount).toBe(1)
    expect(storage.writeCount).toBe(1)
  })

  it('keeps action identities stable after an update', async () => {
    const user = userEvent.setup()
    actionReferences.length = 0
    render(<ProgressProvider storage={new MemoryStorage()} clock={() => new Date(2026, 8, 1)}><IdentityProbe /></ProgressProvider>)

    await user.click(screen.getByRole('button', { name: 'identity submit' }))

    expect(screen.getByTestId('actions-stable')).toHaveTextContent('true')
    expect(new Set(actionReferences).size).toBe(1)
  })

  it('retains the committed in-memory update and surfaces a warning when an effect save fails', async () => {
    const user = userEvent.setup()
    render(<ProgressProvider storage={new SaveThrowingStorage()} clock={() => new Date(2026, 8, 1)}><Probe /></ProgressProvider>)

    await user.click(screen.getByRole('button', { name: 'submit' }))

    await waitFor(() => expect(screen.getByTestId('warning')).toHaveTextContent('true'))
    expect(screen.getByTestId('xp')).toHaveTextContent('15')
    expect(screen.getByTestId('persistent')).toHaveTextContent('false')
  })
})
