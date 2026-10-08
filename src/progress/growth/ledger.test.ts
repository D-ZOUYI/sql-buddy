import { describe, expect, it } from 'vitest'
import { appendEntry, assertBalances, totals, validEntry } from './ledger'
import type { GrowthState, LedgerEntry } from './types'

const empty = (): GrowthState => ({
  legacyXp: 25, xp: 25, gems: 0, freezes: 0, ledger: {}, activity: {},
  streak: 0, cycleId: null, lastLearningDate: null,
  activatedOn: '2026-09-03', lastObservedDate: '2026-09-03', settledThrough: '2026-09-02',
})
const welcome: LedgerEntry = {
  key: 'welcome:v2', kind: 'welcome', date: '2026-09-03', xp: 0, gems: 0, freezes: 1,
}

describe('growth ledger', () => {
  it('recognizes only a fixed, date-keyed 5-gem daily quest bonus', () => {
    const quest = { key: 'quest:2026-09-03', kind: 'quest', date: '2026-09-03', xp: 0, gems: 5, freezes: 0 } as LedgerEntry
    expect(validEntry(quest)).toBe(true)
    const claimed = appendEntry(empty(), quest)
    expect(claimed.gems).toBe(5)
    expect(appendEntry(claimed, quest)).toBe(claimed)
    for (const invalid of [{ gems: 10 }, { xp: 5 }, { freezes: 1 }, { key: 'quest:2026-09-04' }, { subject: { kind: 'lesson', id: 'filter-1' } }]) {
      expect(validEntry({ ...quest, ...invalid } as LedgerEntry)).toBe(false)
    }
  })
  it('adds one welcome gift and retains the legacy XP baseline', () => {
    const before = empty()
    const after = appendEntry(before, welcome)
    expect(after.freezes).toBe(1)
    expect(after.xp).toBe(25)
    expect(before.freezes).toBe(0)
    expect(appendEntry(after, welcome)).toBe(after)
    expect(totals(after)).toEqual({ xp: 25, gems: 0, freezes: 1 })
    expect(() => assertBalances(after)).not.toThrow()
  })
  it('rejects a ledger key reused for a different entry', () => {
    const state = appendEntry(empty(), welcome)
    expect(() => appendEntry(state, { ...welcome, date: '2026-09-04' })).toThrow('ledger-key-collision')
  })
  it('rejects arbitrary pricing, overdraft, overflow and mismatched balances', () => {
    expect(() => appendEntry(empty(), { ...welcome, freezes: 2 })).toThrow('invalid-ledger-entry')
    expect(() => appendEntry(empty(), {
      key: 'purchase:p1', kind: 'purchase', date: '2026-09-03', xp: 0, gems: -50, freezes: 1,
    })).toThrow('invalid-balance')
    expect(() => assertBalances({ ...empty(), xp: 30 })).toThrow('balance-mismatch')
    expect(() => assertBalances({ ...empty(), xp: Number.MAX_SAFE_INTEGER + 1 })).toThrow('invalid-balance')
  })
})
