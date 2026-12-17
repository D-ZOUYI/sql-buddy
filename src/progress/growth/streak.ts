import { addDays, isDate } from './dates'
import { appendEntry } from './ledger'
import type { GrowthState } from './types'

export const checkDate = (state: GrowthState, today: string): void => {
  if (!isDate(today)) throw new Error('invalid-date')
  if (today < state.lastObservedDate || today < state.activatedOn) throw new Error('clock-backward')
}

export const settleStreak = (state: GrowthState, today: string): GrowthState => {
  checkDate(state, today)
  const yesterday = addDays(today, -1)
  if (state.settledThrough === yesterday && state.lastObservedDate === today) return state
  if (state.settledThrough > yesterday) throw new Error('clock-backward')
  let next = state
  let date = addDays(state.settledThrough, 1)
  while (date <= yesterday && next.streak > 0) {
    const activity = next.activity[date]
    if (!activity) {
      if (next.freezes === 0) {
        next = { ...next, streak: 0, cycleId: null }
        break
      }
      next = appendEntry(next, { key: `freeze:${date}`, kind: 'freeze', date, xp: 0, gems: 0, freezes: -1 })
      next = { ...next, activity: { ...next.activity, [date]: { kind: 'frozen', source: 'v2' } } }
    }
    date = addDays(date, 1)
  }
  return { ...next, settledThrough: yesterday, lastObservedDate: today }
}

export const markLearningDay = (state: GrowthState, today: string): { state: GrowthState; newLearningDay: boolean } => {
  checkDate(state, today)
  if (state.settledThrough !== addDays(today, -1) || state.lastObservedDate !== today) throw new Error('unsettled-date')
  if (state.activity[today]?.kind === 'frozen') throw new Error('frozen-date')
  if (state.lastLearningDate === today || state.activity[today]?.kind === 'learned') {
    return { state, newLearningDay: false }
  }
  const streak = state.streak + 1
  if (!Number.isSafeInteger(streak)) throw new Error('invalid-streak')
  return {
    newLearningDay: true,
    state: {
      ...state, streak, cycleId: state.streak === 0 ? `cycle:${today}` : state.cycleId,
      lastLearningDate: today, activity: { ...state.activity, [today]: { kind: 'learned', source: 'v2' } },
    },
  }
}
