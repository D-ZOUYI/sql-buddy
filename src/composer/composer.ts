import type { SqlTokenDefinition } from '../course'
import type { DisplayGroup, SlotFillResult, SqlAnswer } from './types'

export const emptyAnswer = (): SqlAnswer => ({
  placements: [],
  semanticSlots: [],
  nextPlacementId: 1,
})

export const addToken = (answer: SqlAnswer, token: SqlTokenDefinition): SqlAnswer => ({
  ...answer,
  placements: [...answer.placements, { id: `placement-${answer.nextPlacementId}`, token }],
  semanticSlots: [
    ...answer.semanticSlots,
    ...(token.kind === 'semantic'
      ? (token.slots ?? []).map((slot) => ({
          semanticPlacementId: `placement-${answer.nextPlacementId}`,
          slot,
          value: null,
        }))
      : []),
  ],
  nextPlacementId: answer.nextPlacementId + 1,
})

export const removePlacement = (answer: SqlAnswer, placementId: string): SqlAnswer => ({
  ...answer,
  placements: answer.placements.filter((placement) => placement.id !== placementId),
  semanticSlots: answer.semanticSlots.filter((slot) => slot.semanticPlacementId !== placementId),
})

export const movePlacement = (answer: SqlAnswer, placementId: string, direction: -1 | 1): SqlAnswer => {
  const index = answer.placements.findIndex((placement) => placement.id === placementId)
  const targetIndex = index + direction
  if (index === -1 || targetIndex < 0 || targetIndex >= answer.placements.length) return answer

  const placements = [...answer.placements]
  ;[placements[index], placements[targetIndex]] = [placements[targetIndex], placements[index]]
  return { ...answer, placements }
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
    answer: {
      ...answer,
      semanticSlots: answer.semanticSlots.map((slot) =>
        slot === slotState ? { ...slot, value } : slot,
      ),
    },
  }
}

export const groupForDisplay = (answer: SqlAnswer): DisplayGroup[] => {
  const groups: DisplayGroup[] = []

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

  return groups
}
