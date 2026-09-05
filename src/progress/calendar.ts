import { addDays, isDate } from './growth/dates'
import type { ProgressState } from './types'

export type CalendarDayStatus =
  | 'learned'
  | 'frozen'
  | 'missed'
  | 'today-learned'
  | 'today-pending'
  | 'future'
  | 'unknown'

export interface CalendarCell {
  readonly date: string
  readonly day: number
  readonly inMonth: boolean
  readonly status: CalendarDayStatus
}

export interface CalendarMonth {
  readonly id: string
  readonly label: string
  readonly cells: readonly CalendarCell[]
  readonly canPrevious: boolean
  readonly canNext: boolean
}

const validMonth = (value: string): boolean => /^\d{4}-\d{2}$/.test(value)
  && isDate(`${value}-01`)

export const monthId = (date: string): string => {
  if (!isDate(date)) throw new Error('invalid-date')
  return date.slice(0, 7)
}

export const shiftMonth = (month: string, delta: -1 | 1): string => {
  if (!validMonth(month)) throw new Error('invalid-month')
  const [year, number] = month.split('-').map(Number)
  const shifted = new Date(Date.UTC(year, number - 1 + delta, 1))
  return shifted.toISOString().slice(0, 7)
}

const statusFor = (state: ProgressState, date: string, today: string): CalendarDayStatus => {
  const activity = state.activity[date]
  if (date === today) return activity?.kind === 'learned' ? 'today-learned' : 'today-pending'
  if (date > today) return 'future'
  if (activity?.kind === 'learned') return 'learned'
  if (activity?.kind === 'frozen') return 'frozen'
  if (date < state.activatedOn) return 'unknown'
  return 'missed'
}

export const buildCalendarMonth = (state: ProgressState, month: string, today: string): CalendarMonth => {
  if (!validMonth(month)) throw new Error('invalid-month')
  if (!isDate(today)) throw new Error('invalid-date')
  const currentMonth = monthId(today)
  if (month > currentMonth) throw new Error('future-month')
  const first = `${month}-01`
  const mondayOffset = (new Date(`${first}T00:00:00.000Z`).getUTCDay() + 6) % 7
  const gridStart = addDays(first, -mondayOffset)
  const cells: CalendarCell[] = Array.from({ length: 42 }, (_, index) => {
    const date = addDays(gridStart, index)
    return {
      date,
      day: Number(date.slice(8, 10)),
      inMonth: monthId(date) === month,
      status: statusFor(state, date, today),
    }
  })
  const trustworthyDates = [state.activatedOn, ...Object.keys(state.activity)].filter(isDate)
  const earliestMonth = monthId(trustworthyDates.reduce((earliest, date) => date < earliest ? date : earliest))
  const [year, number] = month.split('-').map(Number)
  return {
    id: month,
    label: `${year}年${number}月`,
    cells,
    canPrevious: month > earliestMonth,
    canNext: month < currentMonth,
  }
}
