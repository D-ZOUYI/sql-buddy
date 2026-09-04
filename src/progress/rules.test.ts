import { describe, expect, it } from 'vitest'
import {
  completeChallenge,
  createInitialProgress,
  isChallengeUnlocked,
  isChapterUnlocked,
  recordHint,
  recordSubmission,
} from './rules'

describe('progress rules', () => {
  it('creates an empty version-two state with the first chapter unlocked', () => {
    const state = createInitialProgress()

    expect(state).toMatchObject({
      version: 2,
      revision: 0,
      xp: 0,
      gems: 0,
      freezes: 1,
      streak: 0,
      lastLearningDate: null,
      questions: {},
      challenges: {},
      mistakes: {},
      lastRoute: null,
    })
    expect(isChapterUnlocked(state, 0)).toBe(true)
    expect(isChapterUnlocked(state, 1)).toBe(false)
    expect(isChapterUnlocked(state, -1)).toBe(false)
    expect(isChapterUnlocked(state, 4)).toBe(false)
  })

  it('rewards a first-attempt correct answer with 15 XP and one streak day', () => {
    const next = recordSubmission(createInitialProgress(), {
      questionId: 'filter-1',
      correct: true,
      localDate: '2026-09-01',
    })

    expect(next.xp).toBe(15)
    expect(next.streak).toBe(1)
    expect(next.lastLearningDate).toBe('2026-09-01')
    expect(next.questions['filter-1']).toEqual({ attempts: 1, completed: true, firstCompletedOn: '2026-09-01', earnedXp: 15, submissionsByDate: { '2026-09-01': 1 } })
  })

  it('rewards only the base XP after a retry and never rewards repeat completions', () => {
    const initial = createInitialProgress()
    const wrong = recordSubmission(initial, { questionId: 'filter-1', correct: false, localDate: '2026-09-01' })
    const completed = recordSubmission(wrong, { questionId: 'filter-1', correct: true, localDate: '2026-09-01' })
    const repeated = recordSubmission(completed, { questionId: 'filter-1', correct: true, localDate: '2026-09-02' })

    expect(wrong.questions['filter-1']).toEqual({ attempts: 1, completed: false, firstCompletedOn: null, earnedXp: 0, submissionsByDate: { '2026-09-01': 1 } })
    expect(completed.xp).toBe(10)
    expect(completed.questions['filter-1']).toEqual({ attempts: 2, completed: true, firstCompletedOn: '2026-09-01', earnedXp: 10, submissionsByDate: { '2026-09-01': 2 } })
    expect(repeated.xp).toBe(15)
    expect(repeated.questions['filter-1']?.attempts).toBe(3)
  })

  it('extends a streak once per day and consumes a freeze for one missed day', () => {
    const first = recordSubmission(createInitialProgress(), { questionId: 'filter-1', correct: true, localDate: '2026-09-01' })
    const sameDay = recordSubmission(first, { questionId: 'filter-2', correct: true, localDate: '2026-09-01' })
    const nextDay = recordSubmission(sameDay, { questionId: 'filter-3', correct: true, localDate: '2026-09-02' })
    const missedDay = recordSubmission(nextDay, { questionId: 'group-1', correct: true, localDate: '2026-09-04' })

    expect(sameDay.streak).toBe(1)
    expect(nextDay.streak).toBe(2)
    expect(missedDay.streak).toBe(3)
    expect(missedDay.freezes).toBe(0)
    expect(missedDay.activity['2026-09-03']).toEqual({ kind: 'frozen', source: 'v2' })
    expect(missedDay.lastLearningDate).toBe('2026-09-04')
  })

  it('rejects invalid dates without changing state', () => {
    const state = createInitialProgress()

    expect(recordSubmission(state, { questionId: 'filter-1', correct: true, localDate: '2026-02-30' })).toBe(state)
    expect(recordHint(state, 'filter-1', 'bad-date')).toBe(state)
    expect(completeChallenge(state, 'filtering', '2026-9-01')).toBe(state)
  })

  it('rejects unknown question submissions and hints without changing state', () => {
    const state = createInitialProgress()

    const unknownCorrect = recordSubmission(state, { questionId: 'not-in-course', correct: true, localDate: '2026-09-01' })
    const unknownIncorrect = recordSubmission(state, { questionId: 'not-in-course', correct: false, localDate: '2026-09-01' })
    const unknownHint = recordHint(state, 'not-in-course', '2026-09-01')

    expect(unknownCorrect).toBe(state)
    expect(unknownIncorrect).toBe(state)
    expect(unknownHint).toBe(state)
    expect(state).toMatchObject({ xp: 0, questions: {}, mistakes: {} })
  })

  it('keeps input state immutable', () => {
    const state = createInitialProgress()
    const next = recordSubmission(state, { questionId: 'filter-1', correct: true, localDate: '2026-09-01' })

    expect(state.questions).toEqual({})
    expect(next).not.toBe(state)
    expect(next.questions).not.toBe(state.questions)
  })

  it('unlocks challenges after the chapter base questions and chapters after challenges', () => {
    let state = createInitialProgress()
    for (const questionId of ['filter-1', 'filter-2', 'filter-3']) {
      state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-01' })
    }

    expect(isChallengeUnlocked(state, 'filtering')).toBe(true)
    expect(completeChallenge(state, 'filtering', '2026-09-02').challenges.filtering).toEqual({ completed: true, completedOn: '2026-09-02' })
    expect(isChapterUnlocked(completeChallenge(state, 'filtering', '2026-09-02'), 1)).toBe(true)
    expect(isChapterUnlocked(state, 1)).toBe(false)
    expect(isChapterUnlocked(state, 3)).toBe(false)
    expect(isChapterUnlocked(state, 99)).toBe(false)
  })

  it('counts a completed challenge review as a later learning event', () => {
    let state = createInitialProgress()
    for (const questionId of ['filter-1', 'filter-2', 'filter-3']) {
      state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-01' })
    }
    const challenge = completeChallenge(state, 'filtering', '2026-09-02')
    const repeated = completeChallenge(challenge, 'filtering', '2026-09-03')

    expect(challenge.streak).toBe(2)
    expect(repeated.streak).toBe(3)
    expect(repeated.lastLearningDate).toBe('2026-09-03')
  })

  it('keeps a same-day correction pending and resolves only a later-date first-submit correction', () => {
    const wrong = recordSubmission(createInitialProgress(), { questionId: 'filter-1', correct: false, localDate: '2026-09-01' })
    const sameDayCorrection = recordSubmission(wrong, { questionId: 'filter-1', correct: true, localDate: '2026-09-01' })
    const resolved = recordSubmission(sameDayCorrection, { questionId: 'filter-1', correct: true, localDate: '2026-09-02' })

    expect(wrong.mistakes['filter-1']).toEqual({ status: 'pending', firstErrorOn: '2026-09-01', lastErrorOn: '2026-09-01', masteredOn: null })
    expect(sameDayCorrection.mistakes['filter-1']?.status).toBe('pending')
    expect(resolved.mistakes['filter-1']).toEqual({ status: 'mastered', firstErrorOn: '2026-09-01', lastErrorOn: '2026-09-01', masteredOn: '2026-09-02' })
  })

  it('treats hint as an error, requires first submission of correction date, and reopens on a later error', () => {
    const hinted = recordHint(createInitialProgress(), 'filter-1', '2026-09-01')
    const laterWrong = recordSubmission(hinted, { questionId: 'filter-1', correct: false, localDate: '2026-09-02' })
    const laterSameDayCorrect = recordSubmission(laterWrong, { questionId: 'filter-1', correct: true, localDate: '2026-09-02' })
    const mastered = recordSubmission(laterSameDayCorrect, { questionId: 'filter-1', correct: true, localDate: '2026-09-03' })
    const reopened = recordSubmission(mastered, { questionId: 'filter-1', correct: false, localDate: '2026-09-04' })

    expect(hinted.mistakes['filter-1']?.status).toBe('pending')
    expect(laterSameDayCorrect.mistakes['filter-1']?.status).toBe('pending')
    expect(mastered.mistakes['filter-1']?.status).toBe('mastered')
    expect(reopened.mistakes['filter-1']).toEqual({ status: 'pending', firstErrorOn: '2026-09-01', lastErrorOn: '2026-09-04', masteredOn: null })
  })

  it('keeps mistake chronology valid when the local clock moves backwards', () => {
    const hinted = recordHint(createInitialProgress(), 'filter-1', '2026-09-02')
    const backdatedHint = recordHint(hinted, 'filter-1', '2026-09-01')
    const mastered = recordSubmission(hinted, { questionId: 'filter-1', correct: true, localDate: '2026-09-03' })
    const backdatedError = recordSubmission(mastered, { questionId: 'filter-1', correct: false, localDate: '2026-09-02' })

    expect(backdatedHint.mistakes['filter-1']).toEqual(hinted.mistakes['filter-1'])
    expect(backdatedError.mistakes['filter-1']).toEqual(mastered.mistakes['filter-1'])
  })

  it('does not reopen a mastered mistake on the mastery date', () => {
    const hinted = recordHint(createInitialProgress(), 'filter-1', '2026-09-01')
    const mastered = recordSubmission(hinted, { questionId: 'filter-1', correct: true, localDate: '2026-09-02' })
    const sameDayHint = recordHint(mastered, 'filter-1', '2026-09-02')
    const sameDayError = recordSubmission(mastered, { questionId: 'filter-1', correct: false, localDate: '2026-09-02' })

    expect(sameDayHint.mistakes['filter-1']).toEqual(mastered.mistakes['filter-1'])
    expect(sameDayError.mistakes['filter-1']).toEqual(mastered.mistakes['filter-1'])
  })
})
