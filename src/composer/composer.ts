import type { ClauseKind, SqlTokenDefinition, TokenKind } from '../course'
import type {
  DisplayGroup,
  SemanticSlot,
  SemanticSlotState,
  SlotFillResult,
  SqlAnswer,
  StoredSqlTokenDefinition,
  TokenPlacement,
} from './types'

type TokenSnapshotSource = {
  id: string
  label: string
  kind: TokenKind
  startsClause?: ClauseKind
  slots?: readonly { id: string; accepts: readonly TokenKind[] }[]
  distractor?: boolean
}

const snapshotSlot = (slot: { id: string; accepts: readonly TokenKind[] }): SemanticSlot => Object.freeze({
  id: slot.id,
  accepts: Object.freeze([...slot.accepts]),
})

const snapshotToken = (token: TokenSnapshotSource): StoredSqlTokenDefinition => Object.freeze({
  id: token.id,
  label: token.label,
  kind: token.kind,
  ...(token.startsClause ? { startsClause: token.startsClause } : {}),
  ...(token.slots ? { slots: Object.freeze(token.slots.map(snapshotSlot)) } : {}),
  ...(token.distractor === undefined ? {} : { distractor: token.distractor }),
})

const snapshotPlacement = (placement: TokenPlacement): TokenPlacement => Object.freeze({
  id: placement.id,
  token: snapshotToken(placement.token),
})

const snapshotSlotState = (slotState: SemanticSlotState): SemanticSlotState => Object.freeze({
  semanticPlacementId: slotState.semanticPlacementId,
  slot: snapshotSlot(slotState.slot),
  value: slotState.value ? snapshotToken(slotState.value) : null,
})

const createAnswer = (
  placements: readonly TokenPlacement[],
  semanticSlots: readonly SemanticSlotState[],
  nextPlacementId: number,
): SqlAnswer => Object.freeze({
  placements: Object.freeze(placements.map(snapshotPlacement)),
  semanticSlots: Object.freeze(semanticSlots.map(snapshotSlotState)),
  nextPlacementId,
})

const nextAvailablePlacementId = (answer: SqlAnswer): number => {
  const existingIds = new Set(answer.placements.map((placement) => placement.id))
  let candidate = Math.max(1, answer.nextPlacementId)
  while (existingIds.has(`placement-${candidate}`)) candidate += 1
  return candidate
}

export const emptyAnswer = (): SqlAnswer => createAnswer([], [], 1)

const insertToken = (answer: SqlAnswer, token: SqlTokenDefinition, index: number): SqlAnswer => {
  const placementNumber = nextAvailablePlacementId(answer)
  const placementId = `placement-${placementNumber}`
  const tokenSnapshot = snapshotToken(token)
  const placement: TokenPlacement = { id: placementId, token: tokenSnapshot }
  const newSlots: SemanticSlotState[] = tokenSnapshot.kind === 'semantic'
    ? (tokenSnapshot.slots ?? []).map((slot) => ({ semanticPlacementId: placementId, slot, value: null }))
    : []

  return createAnswer(
    [...answer.placements.slice(0, index), placement, ...answer.placements.slice(index)],
    [...answer.semanticSlots, ...newSlots],
    placementNumber + 1,
  )
}

export const addToken = (answer: SqlAnswer, token: SqlTokenDefinition): SqlAnswer =>
  insertToken(answer, token, answer.placements.length)

export const addTokenToClause = (answer: SqlAnswer, token: SqlTokenDefinition, clauseId: string | null): SqlAnswer => {
  if (clauseId === null || token.startsClause) return addToken(answer, token)
  const clauseIndex = answer.placements.findIndex((placement) => placement.id === clauseId && placement.token.startsClause !== undefined)
  if (clauseIndex === -1) return addToken(answer, token)
  const nextClauseIndex = answer.placements.findIndex((placement, index) => index > clauseIndex && placement.token.startsClause !== undefined)
  return insertToken(answer, token, nextClauseIndex === -1 ? answer.placements.length : nextClauseIndex)
}

export const removePlacement = (answer: SqlAnswer, placementId: string): SqlAnswer => createAnswer(
  answer.placements.filter((placement) => placement.id !== placementId),
  answer.semanticSlots.filter((slot) => slot.semanticPlacementId !== placementId),
  answer.nextPlacementId,
)

export const reorderPlacement = (answer: SqlAnswer, placementId: string, beforePlacementId: string | null): SqlAnswer => {
  const fromIndex = answer.placements.findIndex((placement) => placement.id === placementId)
  if (fromIndex === -1 || beforePlacementId === placementId) return answer

  const remaining = answer.placements.filter((placement) => placement.id !== placementId)
  const insertIndex = beforePlacementId === null
    ? remaining.length
    : remaining.findIndex((placement) => placement.id === beforePlacementId)
  if (insertIndex === -1 || insertIndex === fromIndex) return answer

  const placements = [...remaining]
  placements.splice(insertIndex, 0, answer.placements[fromIndex])
  return createAnswer(placements, answer.semanticSlots, answer.nextPlacementId)
}

export const fillSemanticSlot = (
  answer: SqlAnswer,
  semanticPlacementId: string,
  slotId: string,
  value: SqlTokenDefinition,
): SlotFillResult => {
  const slotState = answer.semanticSlots.find(
    (slot) => slot.semanticPlacementId === semanticPlacementId && slot.slot.id === slotId,
  )
  if (!slotState) {
    return { accepted: false, answer, reason: 'unknown-semantic-slot' }
  }
  if (!slotState.slot.accepts.includes(value.kind)) {
    return {
      accepted: false,
      answer,
      reason: 'incompatible-token-kind',
      allowedKinds: slotState.slot.accepts,
    }
  }

  return {
    accepted: true,
    answer: createAnswer(
      answer.placements,
      answer.semanticSlots.map((slot) =>
        slot === slotState ? { ...slot, value: snapshotToken(value) } : slot,
      ),
      answer.nextPlacementId,
    ),
  }
}

export const groupForDisplay = (answer: SqlAnswer): readonly DisplayGroup[] => {
  const groups: Array<{ kind: ClauseKind | 'ungrouped'; placements: TokenPlacement[] }> = []

  for (const placement of answer.placements) {
    if (placement.token.startsClause) {
      groups.push({ kind: placement.token.startsClause, placements: [placement] })
      continue
    }

    const currentGroup = groups.at(-1)
    if (currentGroup) {
      currentGroup.placements.push(placement)
    } else {
      groups.push({ kind: 'ungrouped', placements: [placement] })
    }
  }

  return Object.freeze(groups.map((group) => Object.freeze({
    kind: group.kind,
    placements: Object.freeze([...group.placements]),
  })))
}
