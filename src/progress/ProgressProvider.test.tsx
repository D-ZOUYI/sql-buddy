import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { ProgressProvider, useProgress } from './ProgressProvider'
import type { StorageLike } from './types'

class MemoryStorage implements StorageLike {
  private readonly entries = new Map<string, string>()
  getItem(key: string) { return this.entries.get(key) ?? null }
  setItem(key: string, value: string) { this.entries.set(key, value) }
  removeItem(key: string) { this.entries.delete(key) }
}

const Probe = () => {
  const progress = useProgress()
  return <>
    <output data-testid="xp">{progress.state.xp}</output>
    <output data-testid="date">{progress.state.lastLearningDate ?? ''}</output>
    <output data-testid="warning">{String(progress.persistenceWarning)}</output>
    <button onClick={() => progress.actions.submit('filter-1', true)}>submit</button>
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
    expect(storage.getItem('sql-buddy-progress')).toContain('filter-1')

    await user.click(screen.getByRole('button', { name: 'reset' }))
    expect(screen.getByTestId('xp')).toHaveTextContent('0')
    expect(storage.getItem('sql-buddy-progress')).toBeNull()
  })
})
