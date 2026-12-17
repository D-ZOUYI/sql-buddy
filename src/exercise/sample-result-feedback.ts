import type { SqlAnswer } from '../composer/types'
import type { SqlQuestion } from '../course'
import { sampleMistakePattern, sampleResultExamples, type SampleMistake, type SampleResultExample } from '../course/sample-result-examples'

export interface SampleResultFeedback {
  readonly example: SampleResultExample
  readonly mistake?: SampleMistake
}

export const sampleResultFeedback = (question: SqlQuestion, answer: SqlAnswer, correct: boolean): SampleResultFeedback | undefined => {
  const example = sampleResultExamples[question.id]
  if (!example) return undefined
  if (correct) return { example }

  // Compare the entire submitted sequence, including the contents of semantic slots.
  const actual = answer.placements.flatMap(({ id, token }) => [
    token.id,
    ...(token.slots ?? []).map((slot) => answer.semanticSlots.find((state) => state.semanticPlacementId === id && state.slot.id === slot.id)?.value?.id ?? null),
  ])
  const mistake = example.mistakes.find((candidate) => question.acceptedAnswers.some((solution) => {
    const pattern = sampleMistakePattern(solution, candidate)
    if (!pattern) return false
    const expected = pattern.flatMap(({ tokenIds }) => tokenIds)
    return expected.length === actual.length && expected.every((id, index) => id === actual[index])
  }))
  return { example, mistake }
}
