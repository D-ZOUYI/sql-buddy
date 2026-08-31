import type { CourseDefinition, SqlQuestion } from './types'

const questionContext = (chapterId: string, question: SqlQuestion) => `chapter "${chapterId}", question "${question.id}"`

export const validateCourse = (course: CourseDefinition): string[] => {
  const errors: string[] = []
  const chapterIds = new Set<string>()
  const questionIds = new Set<string>()

  for (const chapter of course.chapters) {
    if (chapterIds.has(chapter.id)) {
      errors.push(`Duplicate chapter ID "${chapter.id}".`)
    }
    chapterIds.add(chapter.id)

    for (const question of chapter.questions) {
      const context = questionContext(chapter.id, question)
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
      }

      if (!question.tokens.some((token) => token.distractor)) {
        errors.push(`Question in ${context} needs at least one distractor token.`)
      }
      if (question.acceptedAnswers.length === 0) {
        errors.push(`Question in ${context} needs at least one accepted answer.`)
      }
      if (question.hints.length === 0) {
        errors.push(`Question in ${context} needs at least one hint.`)
      }

      for (const answer of question.acceptedAnswers) {
        for (const clause of answer) {
          if (!question.explanations[clause.kind]) {
            errors.push(`Missing ${clause.kind} explanation in ${context}.`)
          }
          for (const tokenId of clause.tokenIds) {
            if (!tokenIds.has(tokenId)) {
              errors.push(`Unknown accepted token ID "${tokenId}" in ${context}.`)
            }
          }
          for (let index = 0; index < clause.tokenIds.length; index += 1) {
            const semanticToken = question.tokens.find((token) => token.id === clause.tokenIds[index])
            if (semanticToken?.kind !== 'semantic' || !semanticToken.slots?.length) continue

            for (let slotIndex = 0; slotIndex < semanticToken.slots.length; slotIndex += 1) {
              const slotTokenId = clause.tokenIds[index + slotIndex + 1]
              const slotToken = question.tokens.find((token) => token.id === slotTokenId)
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
