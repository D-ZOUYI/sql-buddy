import { isDate } from './dates'
import type { GrowthState, LedgerEntry } from './types'

const nonnegative = (value: number) => Number.isSafeInteger(value) && value >= 0
const owns = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key)

export const hasEntry = (state: GrowthState, key: string): boolean => owns(state.ledger, key)

export const validEntry = (entry: LedgerEntry): boolean => {
  if (!isDate(entry.date) || ![entry.xp, entry.gems, entry.freezes].every(Number.isSafeInteger)) return false
  if (entry.kind !== 'first' && entry.kind !== 'review' && entry.subject !== undefined) return false
  if (entry.kind !== 'milestone' && (entry.cycleId !== undefined || entry.milestoneDays !== undefined)) return false
  switch (entry.kind) {
    case 'first':
    case 'review': {
      const subject = entry.subject
      if (!subject || !/^[a-z0-9-]+$/.test(subject.id)) return false
      if (subject.kind !== 'lesson' && subject.kind !== 'challenge') return false
      const key = `${subject.kind}:${entry.kind}:${subject.id}${entry.kind === 'review' ? `:${entry.date}` : ''}`
      const correctXp = entry.kind === 'review' ? entry.xp === 5
        : subject.kind === 'challenge' ? entry.xp === 20 : entry.xp === 10 || entry.xp === 15
      return entry.key === key && correctXp && entry.gems === 0 && entry.freezes === 0
    }
    case 'daily':
      return entry.key === `daily:${entry.date}` && entry.xp === 0 && entry.gems === 10 && entry.freezes === 0
    case 'quest':
      return entry.key === `quest:${entry.date}` && entry.xp === 0 && entry.gems === 5 && entry.freezes === 0
    case 'milestone':
      return typeof entry.cycleId === 'string' && /^(cycle|legacy):\d{4}-\d{2}-\d{2}$/.test(entry.cycleId)
        && isDate(entry.cycleId.slice(entry.cycleId.indexOf(':') + 1))
        && typeof entry.milestoneDays === 'number' && nonnegative(entry.milestoneDays)
        && entry.milestoneDays > 0 && entry.milestoneDays % 7 === 0
        && entry.key === `milestone:${entry.cycleId}:${entry.milestoneDays}`
        && entry.xp === 0 && entry.gems === 20 && entry.freezes === 0
    case 'welcome':
      return entry.key === 'welcome:v2' && entry.xp === 0 && entry.gems === 0 && entry.freezes === 1
    case 'freeze':
      return entry.key === `freeze:${entry.date}` && entry.xp === 0 && entry.gems === 0 && entry.freezes === -1
    case 'purchase':
      return /^purchase:[a-zA-Z0-9_-]{1,128}$/.test(entry.key) && entry.xp === 0 && entry.gems === -50 && entry.freezes === 1
    default:
      return false
  }
}

export const totals = (state: GrowthState): { xp: number; gems: number; freezes: number } =>
  Object.values(state.ledger).reduce((sum, entry) => ({
    xp: sum.xp + entry.xp, gems: sum.gems + entry.gems, freezes: sum.freezes + entry.freezes,
  }), { xp: state.legacyXp, gems: 0, freezes: 0 })

export const assertBalances = (state: GrowthState): void => {
  if (![state.legacyXp, state.xp, state.gems, state.freezes].every(nonnegative)
    || state.freezes > 2 || state.legacyXp % 5 !== 0) throw new Error('invalid-balance')
  if (!Object.entries(state.ledger).every(([key, entry]) => key === entry.key && validEntry(entry))) {
    throw new Error('invalid-ledger-entry')
  }
  const sum = totals(state)
  if (sum.xp !== state.xp || sum.gems !== state.gems || sum.freezes !== state.freezes) throw new Error('balance-mismatch')
}

export const appendEntry = (state: GrowthState, entry: LedgerEntry): GrowthState => {
  if (!validEntry(entry)) throw new Error('invalid-ledger-entry')
  if (hasEntry(state, entry.key)) {
    const old = state.ledger[entry.key]
    if (old.date !== entry.date || old.kind !== entry.kind || old.xp !== entry.xp
      || old.gems !== entry.gems || old.freezes !== entry.freezes
      || old.subject?.kind !== entry.subject?.kind || old.subject?.id !== entry.subject?.id
      || old.cycleId !== entry.cycleId || old.milestoneDays !== entry.milestoneDays) {
      throw new Error('ledger-key-collision')
    }
    return state
  }
  const next: GrowthState = {
    ...state, xp: state.xp + entry.xp, gems: state.gems + entry.gems,
    freezes: state.freezes + entry.freezes, ledger: { ...state.ledger, [entry.key]: entry },
  }
  assertBalances(next)
  return next
}
