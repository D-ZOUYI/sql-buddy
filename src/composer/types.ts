import type { ClauseKind, SqlTokenDefinition, TokenKind } from '../course'

export type SemanticSlot = Readonly<Omit<NonNullable<SqlTokenDefinition['slots']>[number], 'accepts'>> & {
  readonly accepts: readonly TokenKind[]
}

export interface StoredSqlTokenDefinition {
  readonly id: string
  readonly label: string
  readonly kind: TokenKind
  readonly startsClause?: ClauseKind
  readonly slots?: readonly SemanticSlot[]
  readonly distractor?: boolean
}

export interface TokenPlacement {
  readonly id: string
  readonly token: StoredSqlTokenDefinition
}

export interface SemanticSlotState {
  readonly semanticPlacementId: string
  readonly slot: SemanticSlot
  readonly value: StoredSqlTokenDefinition | null
}

export interface SqlAnswer {
  readonly placements: readonly TokenPlacement[]
  readonly semanticSlots: readonly SemanticSlotState[]
  readonly nextPlacementId: number
}

export interface DisplayGroup {
  readonly kind: ClauseKind | 'ungrouped'
  readonly placements: readonly TokenPlacement[]
}

export interface AcceptedSlotFill {
  readonly accepted: true
  readonly answer: SqlAnswer
}

export interface RejectedSlotFill {
  readonly accepted: false
  readonly answer: SqlAnswer
  readonly reason: 'incompatible-token-kind' | 'unknown-semantic-slot'
  readonly allowedKinds?: readonly TokenKind[]
}

export type SlotFillResult = AcceptedSlotFill | RejectedSlotFill
