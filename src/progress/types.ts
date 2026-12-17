import type { GrowthState, PurchaseResult, RewardReceipt } from './growth/types'

export type LocalDate = string

export interface QuestionProgress {
  readonly attempts: number
  readonly completed: boolean
  readonly firstCompletedOn: LocalDate | null
  /** XP permanently awarded by this question's first completion. */
  readonly earnedXp: 0 | 10 | 15
  /** Kept to establish whether a correction was the first answer on its calendar date. */
  readonly submissionsByDate: Readonly<Record<LocalDate, number>>
}

export interface ChallengeProgress {
  readonly completed: boolean
  readonly completedOn: LocalDate
}

export interface MistakeProgress {
  readonly status: 'pending' | 'mastered'
  readonly firstErrorOn: LocalDate
  readonly lastErrorOn: LocalDate
  readonly masteredOn: LocalDate | null
}

export interface LegacyProgressStateV1 {
  readonly version: 1
  readonly xp: number
  readonly streak: number
  readonly lastLearningDate: LocalDate | null
  readonly questions: Readonly<Record<string, QuestionProgress>>
  readonly challenges: Readonly<Record<string, ChallengeProgress>>
  readonly mistakes: Readonly<Record<string, MistakeProgress>>
  readonly lastRoute: string | null
}

export interface ProgressState extends GrowthState {
  readonly version: 2
  readonly revision: number
  readonly questions: Readonly<Record<string, QuestionProgress>>
  readonly challenges: Readonly<Record<string, ChallengeProgress>>
  readonly mistakes: Readonly<Record<string, MistakeProgress>>
  readonly lastRoute: string | null
}

export interface SubmissionEvent {
  readonly questionId: string
  readonly correct: boolean
  readonly localDate: LocalDate
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface ProgressPersistence {
  readonly state: ProgressState
  readonly persistent: boolean
}

export type ProgressWriteErrorCode = 'offline_readonly' | 'progress_conflict'

export class ProgressWriteError extends Error {
  readonly code: ProgressWriteErrorCode

  constructor(code: ProgressWriteErrorCode) {
    super(code)
    this.name = 'ProgressWriteError'
    this.code = code
  }
}

export type ProgressActionResult =
  | { readonly accepted: true; readonly state: ProgressState; readonly receipt: RewardReceipt | null }
  | { readonly accepted: false; readonly state: ProgressState; readonly reason: 'invalid-action' | 'clock-backward' }

export interface PurchaseActionResult extends PurchaseResult {
  readonly state: ProgressState
}
