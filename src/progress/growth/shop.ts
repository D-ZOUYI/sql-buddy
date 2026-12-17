import { appendEntry, hasEntry } from './ledger'
import { settleStreak } from './streak'
import type { GrowthState, PurchaseResult } from './types'

export const purchaseFreeze = (state: GrowthState, date: string, actionId: string): PurchaseResult => {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(actionId)) throw new Error('invalid-action-id')
  const next = settleStreak(state, date)
  const key = `purchase:${actionId}`
  if (hasEntry(next, key)) return { state: next, reason: 'already-processed' }
  if (next.freezes >= 2) return { state: next, reason: 'inventory-full' }
  if (next.gems < 50) return { state: next, reason: 'insufficient-gems' }
  return {
    state: appendEntry(next, { key, kind: 'purchase', date, xp: 0, gems: -50, freezes: 1 }),
    reason: 'purchased',
  }
}
