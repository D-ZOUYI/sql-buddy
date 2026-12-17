import { addDays, isDate } from './dates'
import { appendEntry } from './ledger'
import type { ActivityDay, GrowthState, LegacyGrowthSeed } from './types'

export const createGrowthState = (today: string, legacy?: LegacyGrowthSeed): GrowthState => {
  if (!isDate(today)) throw new Error('invalid-date')
  const xp = legacy?.xp ?? 0
  const previousStreak = legacy?.streak ?? 0
  const lastLearningDate = legacy?.lastLearningDate ?? null
  if (!Number.isSafeInteger(xp) || xp < 0 || xp % 5 !== 0
    || !Number.isSafeInteger(previousStreak) || previousStreak < 0) throw new Error('invalid-legacy-seed')
  if (lastLearningDate !== null && !isDate(lastLearningDate)) throw new Error('invalid-date')
  const dates = [...(legacy?.provenLearnedDates ?? []), ...(lastLearningDate ? [lastLearningDate] : [])]
  if (dates.some((date) => !isDate(date))) throw new Error('invalid-date')
  if (dates.some((date) => date > today)) throw new Error('clock-backward')
  const yesterday = addDays(today, -1)
  const streak = lastLearningDate === today || lastLearningDate === yesterday ? previousStreak : 0
  const activity: Record<string, ActivityDay> = Object.fromEntries(
    [...new Set(dates)].map((date) => [date, { kind: 'learned', source: 'legacy' }]),
  )
  const state: GrowthState = {
    legacyXp: xp, xp, gems: 0, freezes: 0, ledger: {}, activity,
    streak, cycleId: streak > 0 ? `legacy:${today}` : null, lastLearningDate,
    activatedOn: today, lastObservedDate: today, settledThrough: yesterday,
  }
  return appendEntry(state, { key: 'welcome:v2', kind: 'welcome', date: today, xp: 0, gems: 0, freezes: 1 })
}
