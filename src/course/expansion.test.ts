import { describe, expect, it } from 'vitest'
import { addToken, emptyAnswer, fillSemanticSlot } from '../composer/composer'
import { deriveChapterChallenge } from '../exercise/challenge'
import { isProgressStateV2, migrateProgress } from '../progress/migrations'
import { completeChallenge, createInitialProgress, isChallengeUnlocked, isChapterUnlocked, recordSubmission } from '../progress/rules'
import { validateAnswer } from '../validation/validate-answer'
import { course, type ClausePattern, type SqlQuestion } from './index'
import { nextIncompleteQuestion, questionById } from './selectors'

const today = '2026-10-08'
const addedIds = course.chapters.slice(4).flatMap((chapter) => chapter.questions.map((question) => question.id))

const composePattern = (question: SqlQuestion, pattern: ClausePattern[]) => {
  let answer = emptyAnswer()
  for (const clause of pattern) {
    for (let index = 0; index < clause.tokenIds.length; index += 1) {
      const token = question.tokens.find((candidate) => candidate.id === clause.tokenIds[index])!
      answer = addToken(answer, token)
      for (const slot of token.slots ?? []) {
        const valueId = clause.tokenIds[++index]
        const value = question.tokens.find((candidate) => candidate.id === valueId)!
        const filled = fillSemanticSlot(answer, answer.placements.at(-1)!.id, slot.id, value)
        expect(filled.accepted, `${question.id}: ${slot.id}`).toBe(true)
        answer = filled.answer
      }
    }
  }
  return answer
}

const finishCourseThrough = (chapterCount: number) => {
  let state = createInitialProgress(today)
  for (const chapter of course.chapters.slice(0, chapterCount)) {
    for (const question of chapter.questions) state = recordSubmission(state, { questionId: question.id, correct: true, localDate: today })
    state = completeChallenge(state, chapter.id, today)
  }
  return state
}

describe('expanded course', () => {
  it.each(addedIds)('%s can be completed by clicking every configured accepted pattern', (id) => {
    const question = questionById(id)
    expect(question, `Missing added lesson ${id}`).toBeDefined()
    for (const pattern of question!.acceptedAnswers) {
      const answer = composePattern(question!, pattern)
      expect(validateAnswer(answer, question!).correct).toBe(true)
      const distractor = question!.tokens.find((token) => token.distractor)!
      expect(validateAnswer(addToken(answer, distractor), question!).correct).toBe(false)
    }
  })

  it('retains an old completed snapshot and continues at the first added lesson', () => {
    const old = finishCourseThrough(4)
    expect(isProgressStateV2(old)).toBe(true)
    expect(migrateProgress(JSON.parse(JSON.stringify(old)), today)).toEqual({ state: old, migrated: false })
    expect(Object.keys(old.questions)).toHaveLength(12)
    expect(Object.keys(old.challenges)).toHaveLength(4)
    expect(nextIncompleteQuestion(old)?.question.id).toBe('filter-4')
    expect(isChapterUnlocked(old, 4)).toBe(true)
    expect(isChapterUnlocked(old, 5)).toBe(false)
  })

  it('lets a learner who finished the previous eight chapters continue with expressions', () => {
    const previous = finishCourseThrough(8)
    const restored = migrateProgress(JSON.parse(JSON.stringify(previous)), today)
    expect(restored).toEqual({ state: previous, migrated: false })
    const { state } = restored!
    expect(Object.keys(state.questions)).toHaveLength(36)
    expect(Object.keys(state.challenges)).toHaveLength(8)
    expect(nextIncompleteQuestion(state)?.question.id).toBe('expression-1')
    expect(isChapterUnlocked(state, 8)).toBe(true)
    expect(isChapterUnlocked(state, 9)).toBe(false)
  })

  it('requires all lessons before each challenge and unlocks the following chapter', () => {
    let state = finishCourseThrough(4)
    for (const [offset, chapter] of course.chapters.slice(4).entries()) {
      expect(isChapterUnlocked(state, offset + 4)).toBe(true)
      for (const question of chapter.questions) {
        expect(isChallengeUnlocked(state, chapter.id)).toBe(false)
        const previousXp = state.xp
        state = recordSubmission(state, { questionId: question.id, correct: true, localDate: today })
        expect(state.questions[question.id]).toMatchObject({ completed: true, attempts: 1, earnedXp: 15 })
        expect(state.xp).toBe(previousXp + 15)
      }
      expect(isChallengeUnlocked(state, chapter.id)).toBe(true)
      const challenge = deriveChapterChallenge(chapter)
      expect('errors' in challenge ? challenge.errors : [], chapter.id).toEqual([])
      if (challenge.question) {
        expect(validateAnswer(composePattern(challenge.question, challenge.question.acceptedAnswers[0]), challenge.question).correct).toBe(true)
      }
      state = completeChallenge(state, chapter.id, today)
      expect(isProgressStateV2(state)).toBe(true)
    }
    expect(Object.keys(state.questions)).toHaveLength(54)
    expect(Object.keys(state.challenges)).toHaveLength(11)
    expect(nextIncompleteQuestion(state)).toBeUndefined()
  })
})
