import type { ClauseKind, SqlQuestion, SqlTokenDefinition } from '../course'
import type { SqlAnswer, StoredSqlTokenDefinition, TokenPlacement } from '../composer/types'

export type ClauseStatus = 'correct' | 'missing' | 'extra' | 'token' | 'order'

export interface ValidationResult {
  correct: boolean
  matchedPatternIndex: number | null
  clauses: Array<{
    kind: ClauseKind
    status: ClauseStatus
    message: string
    /** Index in the raw/displayed answer groups; absent only when the clause is missing. */
    actualGroupIndex?: number
  }>
}

type NormalizedClause = {
  kind: ClauseKind
  sequence: readonly string[]
}

type RawAnswerGroup = {
  kind: ClauseKind | null
  placements: readonly TokenPlacement[]
}

type Candidate = {
  patternIndex: number
  clauses: ValidationResult['clauses']
  errorCount: number
}

export const clauseName: Readonly<Record<ClauseKind, string>> = {
  select: 'SELECT',
  from: 'FROM',
  join: 'JOIN',
  where: 'WHERE',
  groupBy: 'GROUP BY',
  having: 'HAVING',
  orderBy: 'ORDER BY',
  limit: 'LIMIT',
}

const sameSequence = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((item, index) => item === right[index])

const normalizeSemantic = (
  token: Pick<StoredSqlTokenDefinition | SqlTokenDefinition, 'id' | 'slots'>,
  values: readonly (string | null)[],
): string => `semantic:${token.id}(${values.map((value) => value ?? 'missing').join(',')})`

const questionTokenMap = (question: SqlQuestion): ReadonlyMap<string, SqlTokenDefinition> =>
  new Map(question.tokens.map((token) => [token.id, token]))

const normalizeExpectedClause = (
  tokenIds: readonly string[],
  tokensById: ReadonlyMap<string, SqlTokenDefinition>,
): readonly string[] => {
  const sequence: string[] = []
  for (let index = 0; index < tokenIds.length; index += 1) {
    const tokenId = tokenIds[index]
    const token = tokensById.get(tokenId)
    if (token?.kind !== 'semantic') {
      sequence.push(tokenId)
      continue
    }

    const values = (token.slots ?? []).map(() => tokenIds[++index] ?? null)
    sequence.push(normalizeSemantic(token, values))
  }
  return sequence
}

const rawGroups = (answer: SqlAnswer): readonly RawAnswerGroup[] => {
  const groups: Array<{ kind: ClauseKind | null; placements: TokenPlacement[] }> = []
  for (const placement of answer.placements) {
    if (placement.token.startsClause) {
      groups.push({ kind: placement.token.startsClause, placements: [placement] })
      continue
    }

    const current = groups.at(-1)
    if (current) current.placements.push(placement)
    else groups.push({ kind: null, placements: [placement] })
  }
  return groups
}

const normalizeActualClause = (
  group: RawAnswerGroup,
  kind: ClauseKind,
  answer: SqlAnswer,
  tokensById: ReadonlyMap<string, SqlTokenDefinition>,
): NormalizedClause => ({
  kind,
  sequence: group.placements.map((placement) => {
    const definition = tokensById.get(placement.token.id)
    const token = definition?.kind === 'semantic' ? definition : placement.token
    if (token.kind !== 'semantic') return placement.token.id

    const values = (token.slots ?? []).map((slot) => answer.semanticSlots.find(
      (state) => state.semanticPlacementId === placement.id && state.slot.id === slot.id,
    )?.value?.id ?? null)
    return normalizeSemantic(token, values)
  }),
})

const feedback = (
  kind: ClauseKind,
  status: ClauseStatus,
  question: SqlQuestion,
  includeTokenExplanation = false,
): string => {
  const label = clauseName[kind]
  switch (status) {
    case 'correct': return `${label} 子句正确。`
    case 'missing': return `缺少 ${label} 子句。`
    case 'extra': return `多余或不被接受的 ${label} 子句。`
    case 'token': return `${label} 子句的内容或必填项不正确。${includeTokenExplanation && question.explanations[kind] ? ` ${question.explanations[kind]}` : ''}`
    case 'order': return `${label} 子句的位置不正确。`
  }
}

const evaluatePattern = (
  patternIndex: number,
  expected: readonly NormalizedClause[],
  actual: readonly NormalizedClause[],
  question: SqlQuestion,
): Candidate => {
  const assignments: Array<number | null> = Array.from({ length: expected.length }, () => null)
  const usedActual = new Set<number>()

  // Prefer identical occurrences first. This keeps repeated JOIN clauses distinct even when
  // their kinds are the same, and leaves only true content mismatches for the second pass.
  for (const [expectedIndex, clause] of expected.entries()) {
    const actualIndex = actual.findIndex((candidate, index) =>
      !usedActual.has(index) && candidate.kind === clause.kind && sameSequence(candidate.sequence, clause.sequence),
    )
    if (actualIndex !== -1) {
      assignments[expectedIndex] = actualIndex
      usedActual.add(actualIndex)
    }
  }

  for (const [expectedIndex, clause] of expected.entries()) {
    if (assignments[expectedIndex] !== null) continue
    const actualIndex = actual.findIndex((candidate, index) => !usedActual.has(index) && candidate.kind === clause.kind)
    if (actualIndex !== -1) {
      assignments[expectedIndex] = actualIndex
      usedActual.add(actualIndex)
    }
  }

  const orderAffected = new Set<number>()
  for (let leftIndex = 0; leftIndex < expected.length; leftIndex += 1) {
    const leftActualIndex = assignments[leftIndex]
    if (leftActualIndex === null || !sameSequence(expected[leftIndex].sequence, actual[leftActualIndex].sequence)) continue
    for (let rightIndex = leftIndex + 1; rightIndex < expected.length; rightIndex += 1) {
      const rightActualIndex = assignments[rightIndex]
      if (rightActualIndex === null || !sameSequence(expected[rightIndex].sequence, actual[rightActualIndex].sequence)) continue
      if (leftActualIndex > rightActualIndex) {
        orderAffected.add(leftIndex)
        orderAffected.add(rightIndex)
      }
    }
  }

  const assessedClauses = expected.map((clause, expectedIndex) => {
    const actualIndex = assignments[expectedIndex]
    const status: ClauseStatus = actualIndex === null
      ? 'missing'
      : sameSequence(clause.sequence, actual[actualIndex].sequence)
        ? orderAffected.has(expectedIndex) ? 'order' : 'correct'
        : 'token'
    return { kind: clause.kind, status, ...(actualIndex === null ? {} : { actualGroupIndex: actualIndex }) }
  })

  let tokenExplanationUsed = false
  const clauses: ValidationResult['clauses'] = assessedClauses.map((clause) => {
    const includeTokenExplanation = clause.status === 'token' && !tokenExplanationUsed && Boolean(question.explanations[clause.kind])
    if (includeTokenExplanation) tokenExplanationUsed = true
    return {
      ...clause,
      message: feedback(clause.kind, clause.status, question, includeTokenExplanation),
    }
  })

  for (const [actualIndex, clause] of actual.entries()) {
    if (!usedActual.has(actualIndex)) {
      clauses.push({ kind: clause.kind, status: 'extra', message: feedback(clause.kind, 'extra', question), actualGroupIndex: actualIndex })
    }
  }

  return {
    patternIndex,
    clauses,
    errorCount: clauses.filter((clause) => clause.status !== 'correct').length,
  }
}

export const validateAnswer = (answer: SqlAnswer, question: SqlQuestion): ValidationResult => {
  const tokensById = questionTokenMap(question)
  const raw = rawGroups(answer)

  if (question.acceptedAnswers.length === 0) {
    const fallbackKind: ClauseKind = 'select'
    const clauses = raw.map((group, actualGroupIndex) => {
      const kind = group.kind ?? fallbackKind
      return { kind, status: 'extra' as const, message: feedback(kind, 'extra', question), actualGroupIndex }
    })
    return { correct: false, matchedPatternIndex: null, clauses }
  }

  let best: Candidate | null = null
  for (const [patternIndex, pattern] of question.acceptedAnswers.entries()) {
    const expected = pattern.map((clause) => ({
      kind: clause.kind,
      sequence: normalizeExpectedClause(clause.tokenIds, tokensById),
    }))
    const fallbackKind = expected[0]?.kind ?? 'select'
    const actual = raw.map((group) => normalizeActualClause(group, group.kind ?? fallbackKind, answer, tokensById))
    const candidate = evaluatePattern(patternIndex, expected, actual, question)
    if (!best || candidate.errorCount < best.errorCount) best = candidate
  }

  return {
    correct: best?.errorCount === 0,
    matchedPatternIndex: best?.patternIndex ?? null,
    clauses: best?.clauses ?? [],
  }
}
