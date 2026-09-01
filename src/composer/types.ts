import type { ClauseKind, SqlTokenDefinition, TokenKind } from '../course'

export type SemanticSlot = NonNullable<SqlTokenDefinition['slots']>[number]

export interface TokenPlacement {
  id: string
  token: SqlTokenDefinition
}

export interface SemanticSlotState {
  semanticPlacementId: string
  slot: SemanticSlot
  value: SqlTokenDefinition | null
}

export interface SqlAnswer {
  placements: TokenPlacement[]
  semanticSlots: SemanticSlotState[]
  nextPlacementId: number
}

export interface DisplayGroup {
  kind: ClauseKind | 'ungrouped'
  placements: TokenPlacement[]
}

export interface AcceptedSlotFill {
  accepted: true
  answer: SqlAnswer
}

export interface RejectedSlotFill {
  accepted: false
  answer: SqlAnswer
  reason: 'incompatible-token-kind' | 'unknown-semantic-slot'
  allowedKinds?: TokenKind[]
}

export type SlotFillResult = AcceptedSlotFill | RejectedSlotFill
