export type LocalDate = string

export interface QuestionProgress {
  readonly attempts: number
  readonly completed: boolean
  readonly firstCompletedOn: LocalDate | null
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

export interface ProgressState {
  readonly version: 1
  readonly xp: number
  readonly streak: number
  readonly lastLearningDate: LocalDate | null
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
