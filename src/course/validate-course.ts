import type { ClauseKind, ClausePattern, CourseDefinition, SqlQuestion } from './types'
import { difficultyRank, isQuestionDifficulty } from './difficulty'

const questionContext = (chapterId: string, question: SqlQuestion) => `chapter "${chapterId}", question "${question.id}"`
const clauseOrder: Record<Exclude<ClauseKind, 'with' | 'subqueryStart' | 'subqueryEnd'>, number> = {
  select: 0,
  from: 1,
  join: 2,
  where: 3,
  groupBy: 4,
  having: 5,
  orderBy: 6,
  limit: 7,
}

const hasValidClauseOrder = (answer: readonly ClausePattern[]): boolean => {
  const scopes = [{ order: -1, definingCte: false }]
  for (const [index, { kind }] of answer.entries()) {
    const scope = scopes[scopes.length - 1]
    if (kind === 'with') {
      if (scope.order >= 0 || scope.definingCte || answer[index + 1]?.kind !== 'subqueryStart') return false
      scope.definingCte = true
    } else if (kind === 'subqueryStart') {
      if (scope.order < 0 && !scope.definingCte) return false
      scopes.push({ order: -1, definingCte: false })
    } else if (kind === 'subqueryEnd') {
      if (scopes.length === 1 || scope.order < 0) return false
      scopes.pop()
      const outer = scopes[scopes.length - 1]
      if (outer.definingCte && answer[index + 1]?.kind !== 'select') return false
    } else {
      const order = clauseOrder[kind]
      if (order < scope.order || (scope.order < 0 && kind !== 'select')) return false
      scope.order = order
      scope.definingCte = false
    }
  }
  return scopes.length === 1 && scopes[0].order >= 0
}

export const validateCourse = (course: CourseDefinition): string[] => {
  const errors: string[] = []
  const chapterIds = new Set<string>()
  const questionIds = new Set<string>()

  for (const chapter of course.chapters) {
    if (chapterIds.has(chapter.id)) {
      errors.push(`Duplicate chapter ID "${chapter.id}".`)
    }
    chapterIds.add(chapter.id)

    let previousDifficulty = -1
    for (const question of chapter.questions) {
      const context = questionContext(chapter.id, question)
      if (!isQuestionDifficulty(question.difficulty)) {
        errors.push(`Invalid or missing difficulty in ${context}.`)
      } else {
        const rank = difficultyRank(question.difficulty)
        if (rank < previousDifficulty) errors.push(`Invalid difficulty order in chapter "${chapter.id}": ${question.id} must not follow a harder lesson.`)
        previousDifficulty = rank
      }
      const tokensById = new Map(question.tokens.map((token) => [token.id, token]))
      const acceptedTokenIds = new Set(question.acceptedAnswers.flatMap((answer) => answer.flatMap((clause) => clause.tokenIds)))
      if (questionIds.has(question.id)) {
        errors.push(`Duplicate question ID "${question.id}" in ${context}.`)
      }
      questionIds.add(question.id)

      const tokenIds = new Set<string>()
      for (const token of question.tokens) {
        if (tokenIds.has(token.id)) {
          errors.push(`Duplicate token ID "${token.id}" in ${context}.`)
        }
        tokenIds.add(token.id)
        if (token.kind === 'semantic' && token.slots) {
          const slotIds = new Set<string>()
          for (const slot of token.slots) {
            if (slotIds.has(slot.id)) {
              errors.push(`Duplicate semantic slot ID "${slot.id}" in token "${token.id}" in ${context}.`)
            }
            slotIds.add(slot.id)
          }
        }
      }

      if (!question.tokens.some((token) => token.distractor && !acceptedTokenIds.has(token.id))) {
        errors.push(`Question in ${context} needs at least one distractor token outside accepted answers.`)
      }
      if (question.acceptedAnswers.length === 0) {
        errors.push(`Question in ${context} needs at least one accepted answer.`)
      }
      if (question.hints.length === 0) {
        errors.push(`Question in ${context} needs at least one hint.`)
      }

      for (const answer of question.acceptedAnswers) {
        if (answer.length === 0) {
          errors.push(`Empty accepted answer pattern in ${context}.`)
          continue
        }
        if (!hasValidClauseOrder(answer)) errors.push(`Invalid clause order in ${context}.`)
        for (const clause of answer) {
          if (clause.tokenIds.length === 0) {
            errors.push(`Clause ${clause.kind} has no tokens in ${context}.`)
            continue
          }

          const firstToken = tokensById.get(clause.tokenIds[0])
          if (firstToken && firstToken.startsClause !== clause.kind) {
            errors.push(`Clause ${clause.kind} first token "${firstToken.id}" must have startsClause "${clause.kind}" in ${context}.`)
          }
          if (!question.explanations[clause.kind]) {
            errors.push(`Missing ${clause.kind} explanation in ${context}.`)
          }
          for (const [tokenIndex, tokenId] of clause.tokenIds.entries()) {
            const token = tokensById.get(tokenId)
            if (!token) {
              errors.push(`Unknown accepted token ID "${tokenId}" in ${context}.`)
              continue
            }
            if (token.distractor) {
              errors.push(`Distractor token "${tokenId}" cannot appear in an accepted answer in ${context}.`)
            }
            if (tokenIndex > 0 && token.startsClause) {
              errors.push(`Nested clause starter "${tokenId}" is not allowed in ${clause.kind} clause in ${context}.`)
            }
          }
          for (let index = 0; index < clause.tokenIds.length; index += 1) {
            const semanticToken = tokensById.get(clause.tokenIds[index])
            if (semanticToken?.kind !== 'semantic' || !semanticToken.slots?.length) continue

            for (let slotIndex = 0; slotIndex < semanticToken.slots.length; slotIndex += 1) {
              const slotTokenId = clause.tokenIds[index + slotIndex + 1]
              const slotToken = tokensById.get(slotTokenId)
              if (!slotTokenId || !slotToken) {
                errors.push(`Missing value for semantic slot "${semanticToken.slots[slotIndex].id}" in ${context}.`)
              } else if (!semanticToken.slots[slotIndex].accepts.includes(slotToken.kind)) {
                errors.push(`Incompatible token "${slotTokenId}" for semantic slot "${semanticToken.slots[slotIndex].id}" in ${context}.`)
              }
            }
          }
        }
      }

      try {
        const url = new URL(question.externalPracticeUrl)
        if (url.protocol !== 'https:') throw new Error('not https')
      } catch {
        errors.push(`External practice URL must be a valid https URL in ${context}.`)
      }
    }
  }

  return errors
}
