export type LearningSubject =
  | { readonly kind: 'lesson'; readonly id: string }
  | { readonly kind: 'challenge'; readonly id: string }

export type LedgerKind = 'first' | 'review' | 'daily' | 'milestone' | 'welcome' | 'freeze' | 'purchase' | 'quest'

export interface LedgerEntry {
  readonly key: string
  readonly kind: LedgerKind
  readonly date: string
  readonly xp: number
  readonly gems: number
  readonly freezes: number
  readonly subject?: LearningSubject
  readonly cycleId?: string
  readonly milestoneDays?: number
}

export interface ActivityDay {
  readonly kind: 'learned' | 'frozen'
  readonly source: 'legacy' | 'v2'
}

export interface GrowthState {
  readonly legacyXp: number
  readonly xp: number
  readonly gems: number
  readonly freezes: number
  readonly ledger: Readonly<Record<string, LedgerEntry>>
  readonly activity: Readonly<Record<string, ActivityDay>>
  readonly streak: number
  readonly cycleId: string | null
  readonly lastLearningDate: string | null
  readonly activatedOn: string
  readonly lastObservedDate: string
  readonly settledThrough: string
}

export interface LegacyGrowthSeed {
  readonly xp: number
  readonly streak: number
  readonly lastLearningDate: string | null
  /** Only dates proven by first completion, challenge completion or last actual learning. */
  readonly provenLearnedDates: readonly string[]
}

export interface CompletionFacts {
  /** The storage/action adapter must verify subject identity and chapter unlock first. */
  readonly subject: LearningSubject
  readonly date: string
  /** Null only for a genuinely uncompleted project in the latest persisted snapshot. */
  readonly firstCompletedOn: string | null
  /** For lessons only; true if there were zero previous submissions, regardless of hints. */
  readonly firstTry: boolean
}

export type ZeroXpReason = 'already-rewarded' | 'first-completion-day'

export interface RewardReceipt {
  readonly xp: number
  readonly dailyGems: number
  readonly milestoneGems: number
  readonly streakBefore: number
  readonly streakAfter: number
  readonly newLearningDay: boolean
  readonly zeroXpReason: ZeroXpReason | null
}

export interface CompletionResult {
  readonly state: GrowthState
  readonly receipt: RewardReceipt
}

export type PurchaseReason = 'purchased' | 'already-processed' | 'inventory-full' | 'insufficient-gems'
export interface PurchaseResult {
  readonly state: GrowthState
  readonly reason: PurchaseReason
}
