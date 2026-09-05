import { describe, expect, it } from 'vitest'
import { createInitialProgress } from './rules'
import { buildCalendarMonth, shiftMonth } from './calendar'
import type { ProgressState } from './types'

describe('learning calendar model', () => {
  it('builds a Monday-first six-week grid across month boundaries', () => {
    const state = createInitialProgress('2026-09-15')
    const month = buildCalendarMonth(state, '2026-09', '2026-09-15')

    expect(month).toMatchObject({ id: '2026-09', label: '2026年9月' })
    expect(month.cells).toHaveLength(42)
    expect(month.cells[0]).toMatchObject({ date: '2026-08-31', inMonth: false })
    expect(month.cells[1]).toMatchObject({ date: '2026-09-01', day: 1, inMonth: true })
    expect(month.cells[41]).toMatchObject({ date: '2026-10-11', inMonth: false })
  })

  it('handles leap years and year-crossing month shifts', () => {
    const state = createInitialProgress('2024-02-29')
    const february = buildCalendarMonth(state, '2024-02', '2024-02-29')

    expect(february.cells.find((cell) => cell.date === '2024-02-29')).toMatchObject({ day: 29, inMonth: true })
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
  })

  it('classifies reliable activity, protected days, absence, today, future and unknown history', () => {
    const initial = createInitialProgress('2026-09-03')
    const state = {
      ...initial,
      activatedOn: '2026-09-03',
      lastObservedDate: '2026-09-06',
      settledThrough: '2026-09-05',
      activity: {
        '2026-09-01': { kind: 'learned' as const, source: 'legacy' as const },
        '2026-09-03': { kind: 'learned' as const, source: 'v2' as const },
        '2026-09-04': { kind: 'frozen' as const, source: 'v2' as const },
        '2026-09-06': { kind: 'learned' as const, source: 'v2' as const },
      },
    }
    const cells = buildCalendarMonth(state, '2026-09', '2026-09-06').cells
    const status = (date: string) => cells.find((cell) => cell.date === date)?.status

    expect(status('2026-09-01')).toBe('learned')
    expect(status('2026-09-02')).toBe('unknown')
    expect(status('2026-09-03')).toBe('learned')
    expect(status('2026-09-04')).toBe('frozen')
    expect(status('2026-09-05')).toBe('missed')
    expect(status('2026-09-06')).toBe('today-learned')
    expect(status('2026-09-07')).toBe('future')

    const pendingState: ProgressState = {
      ...state,
      activity: Object.fromEntries(Object.entries(state.activity).filter(([date]) => date !== '2026-09-06')),
    }
    const pending = buildCalendarMonth(pendingState, '2026-09', '2026-09-06')
    expect(pending.cells.find((cell) => cell.date === '2026-09-06')?.status).toBe('today-pending')
  })

  it('uses the earliest trustworthy date for previous navigation and blocks future months', () => {
    const initial = createInitialProgress('2026-09-03')
    const state = {
      ...initial,
      activity: { '2026-07-28': { kind: 'learned' as const, source: 'legacy' as const } },
    }

    expect(buildCalendarMonth(state, '2026-07', '2026-09-03')).toMatchObject({ canPrevious: false, canNext: true })
    expect(buildCalendarMonth(state, '2026-08', '2026-09-03')).toMatchObject({ canPrevious: true, canNext: true })
    expect(buildCalendarMonth(state, '2026-09', '2026-09-03')).toMatchObject({ canPrevious: true, canNext: false })
  })

  it('rejects malformed month IDs and attempts to render a future month', () => {
    const state = createInitialProgress('2026-09-03')
    expect(() => buildCalendarMonth(state, '2026-13', '2026-09-03')).toThrow('invalid-month')
    expect(() => buildCalendarMonth(state, '2026-10', '2026-09-03')).toThrow('future-month')
    expect(() => shiftMonth('bad', 1)).toThrow('invalid-month')
  })
})
