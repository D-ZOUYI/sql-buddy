import { isDate } from './dates'
import { appendEntry, hasEntry } from './ledger'
import { checkDate, markLearningDay, settleStreak } from './streak'
import type { CompletionFacts, CompletionResult, GrowthState, ZeroXpReason } from './types'

export const completeLearning = (state: GrowthState, facts: CompletionFacts): CompletionResult => {
  checkDate(state, facts.date)
  if ((facts.firstCompletedOn !== null && (!isDate(facts.firstCompletedOn) || facts.firstCompletedOn > facts.date))
    || !['lesson', 'challenge'].includes(facts.subject.kind) || !/^[a-z0-9-]+$/.test(facts.subject.id)) {
    throw new Error('invalid-completion-facts')
  }
  let next = settleStreak(state, facts.date)
  let xp = 0
  let dailyGems = 0
  let milestoneGems = 0
  let zeroXpReason: ZeroXpReason | null = null
  const first = facts.firstCompletedOn === null
  const canReward = first || (facts.firstCompletedOn !== null && facts.firstCompletedOn < facts.date)
  if (canReward) {
    const kind = first ? 'first' : 'review'
    const key = `${facts.subject.kind}:${kind}:${facts.subject.id}${first ? '' : `:${facts.date}`}`
    if (!hasEntry(next, key)) {
      xp = first ? facts.subject.kind === 'challenge' ? 20 : facts.firstTry ? 15 : 10 : 5
      next = appendEntry(next, { key, kind, date: facts.date, subject: facts.subject, xp, gems: 0, freezes: 0 })
    } else zeroXpReason = 'already-rewarded'
  } else zeroXpReason = 'first-completion-day'

  const activity = markLearningDay(next, facts.date)
  next = activity.state
  const dailyKey = `daily:${facts.date}`
  if (!hasEntry(next, dailyKey)) {
    dailyGems = 10
    next = appendEntry(next, { key: dailyKey, kind: 'daily', date: facts.date, xp: 0, gems: dailyGems, freezes: 0 })
  }
  if (activity.newLearningDay && next.streak > 0 && next.streak % 7 === 0) {
    if (!next.cycleId) throw new Error('invalid-streak-cycle')
    const key = `milestone:${next.cycleId}:${next.streak}`
    if (!hasEntry(next, key)) {
      milestoneGems = 20
      next = appendEntry(next, {
        key, kind: 'milestone', date: facts.date, xp: 0, gems: milestoneGems, freezes: 0,
        cycleId: next.cycleId, milestoneDays: next.streak,
      })
    }
  }
  return {
    state: next,
    receipt: {
      xp, dailyGems, milestoneGems, streakBefore: state.streak, streakAfter: next.streak,
      newLearningDay: activity.newLearningDay, zeroXpReason,
    },
  }
}
