import { describe, expect, it } from 'vitest'
import { course } from '../../course'
import { addDays } from '../growth/dates'
import { migrateProgress } from '../migrations'
import { completeChallenge, createInitialProgress, recordHint, recordSubmission } from '../rules'
import type { ProgressState } from '../types'
import { buildReviewPlan } from './scheduler'

const correct = (state: ProgressState, id: string, date: string) => recordSubmission(state, { questionId: id, correct: true, localDate: date })
const wrong = (state: ProgressState, id: string, date: string) => recordSubmission(state, { questionId: id, correct: false, localDate: date })
const initial = () => createInitialProgress('2026-10-01')

describe('rule-based spaced review', () => {
  it('has no reviews for a new account', () => {
    expect(buildReviewPlan(initial(), '2026-10-01')).toEqual({ due: [], upcoming: [] })
  })

  it('schedules a newly completed lesson for the next Beijing date', () => {
    const state = correct(initial(), 'filter-1', '2026-10-01')
    const now = buildReviewPlan(state, '2026-10-01')
    expect(now.due).toHaveLength(0)
    expect(now.upcoming[0]).toMatchObject({ dueOn: '2026-10-02', intervalDays: 1, successfulDays: 1, reason: 'spaced' })
    expect(buildReviewPlan(state, '2026-10-02').due[0].question.id).toBe('filter-1')
  })

  it('increases the interval across distinct successful dates, capped at thirty days', () => {
    let state = initial()
    let date = '2026-10-01'
    for (const intervalDays of [1, 3, 7, 14, 30, 30]) {
      state = correct(state, 'filter-1', date)
      const item = buildReviewPlan(state, date).upcoming[0]
      expect(item.intervalDays).toBe(intervalDays)
      expect(item.dueOn).toBe(addDays(date, intervalDays))
      expect(buildReviewPlan(state, date).due).toHaveLength(0)
      date = item.dueOn
    }
  })

  it('does not level up by repeating correct submissions on the same day', () => {
    let state = correct(initial(), 'filter-1', '2026-10-01')
    state = correct(state, 'filter-1', '2026-10-02')
    state = correct(state, 'filter-1', '2026-10-02')
    state = correct(state, 'filter-1', '2026-10-02')
    expect(buildReviewPlan(state, '2026-10-02').upcoming[0]).toMatchObject({ successfulDays: 2, intervalDays: 3, dueOn: '2026-10-05' })
  })

  it('puts pending mistakes ahead of older spaced reviews', () => {
    let state = correct(initial(), 'filter-1', '2026-10-01')
    state = wrong(state, 'filter-3', '2026-10-04')
    const plan = buildReviewPlan(state, '2026-10-05')
    expect(plan.due.map((item) => item.question.id)).toEqual(['filter-3', 'filter-1'])
    expect(plan.due[0]).toMatchObject({ reason: 'mistake', dueOn: '2026-10-05', intervalDays: 1, successfulDays: 0 })
    expect(plan.due[1].overdueDays).toBe(3)
  })

  it('keeps today’s errors upcoming, even after a same-day correction', () => {
    let state = wrong(initial(), 'filter-3', '2026-10-01')
    state = correct(state, 'filter-3', '2026-10-01')
    expect(state.mistakes['filter-3']?.status).toBe('pending')
    expect(buildReviewPlan(state, '2026-10-01')).toMatchObject({ due: [], upcoming: [{ dueOn: '2026-10-02', reason: 'mistake' }] })
  })

  it('schedules hints and incomplete-answer review records without inventing a successful day', () => {
    const state = recordHint(initial(), 'filter-3', '2026-10-01')
    expect(buildReviewPlan(state, '2026-10-02').due[0]).toMatchObject({ reason: 'mistake', successfulDays: 0 })
    expect(state.questions['filter-3']).toBeUndefined()
    expect(state.xp).toBe(0)
  })

  it('restarts spacing after a later mistake and uses the recovery date once', () => {
    let state = correct(initial(), 'filter-1', '2026-10-01')
    state = correct(state, 'filter-1', '2026-10-02')
    state = wrong(state, 'filter-1', '2026-10-04')
    expect(buildReviewPlan(state, '2026-10-05').due[0]).toMatchObject({ reason: 'mistake', intervalDays: 1 })
    state = correct(state, 'filter-1', '2026-10-05')
    expect(state.mistakes['filter-1']?.status).toBe('mastered')
    expect(buildReviewPlan(state, '2026-10-05').upcoming[0]).toMatchObject({ successfulDays: 1, dueOn: '2026-10-06', reason: 'spaced' })
  })

  it('uses real legacy completion and mastery dates without requiring new ledger entries', () => {
    const completed = correct(initial(), 'filter-1', '2026-10-01').questions['filter-1']
    const legacy = migrateProgress({
      version: 1, xp: 15, streak: 1, lastLearningDate: '2026-10-03',
      questions: { 'filter-1': completed }, challenges: {}, lastRoute: '#/learn',
      mistakes: { 'filter-1': { status: 'mastered', firstErrorOn: '2026-10-02', lastErrorOn: '2026-10-02', masteredOn: '2026-10-03' } },
    }, '2026-10-04')!.state
    expect(buildReviewPlan(legacy, '2026-10-04').due[0]).toMatchObject({ successfulDays: 1, dueOn: '2026-10-04' })
  })

  it('offers a fresh review of undated legacy completion without showing a 1970 deadline', () => {
    const legacy = migrateProgress({ version: 0, completedQuestions: ['filter-1'] }, '2026-10-01')!.state
    expect(buildReviewPlan(legacy, '2026-10-01').due[0]).toMatchObject({ dueOn: '2026-10-01', overdueDays: 0, successfulDays: 0 })
  })

  it('never mistakes failed submission dates for correct reviews', () => {
    let state = correct(initial(), 'filter-1', '2026-10-01')
    state = wrong(state, 'filter-1', '2026-10-03')
    state = wrong(state, 'filter-1', '2026-10-04')
    expect(buildReviewPlan(state, '2026-10-05').due[0]).toMatchObject({ successfulDays: 0, reason: 'mistake', dueOn: '2026-10-05' })
  })

  it('excludes locked chapters and unknown IDs', () => {
    let state = correct(initial(), 'group-1', '2026-10-01')
    state = { ...state, mistakes: { ...state.mistakes, unknown: { status: 'pending', firstErrorOn: '2026-10-01', lastErrorOn: '2026-10-01', masteredOn: null } } }
    expect(buildReviewPlan(state, '2026-10-02')).toEqual({ due: [], upcoming: [] })
  })

  it('includes reviews after their chapter is unlocked but never includes challenge rewards as lesson dates', () => {
    let state = initial()
    for (const question of course.chapters[0].questions) state = correct(state, question.id, '2026-10-01')
    state = completeChallenge(state, 'filtering', '2026-10-01')
    state = correct(state, 'group-1', '2026-10-01')
    const plan = buildReviewPlan(state, '2026-10-02')
    expect(plan.due.map((item) => item.question.id)).toEqual(['filter-1', 'filter-2', 'filter-3', 'group-1'])
    expect(plan.due.every((item) => item.successfulDays === 1)).toBe(true)
  })

  it('orders ties by teaching order and older deadlines before newer deadlines', () => {
    let state = correct(initial(), 'filter-3', '2026-10-01')
    state = correct(state, 'filter-2', '2026-10-01')
    state = correct(state, 'filter-1', '2026-10-02')
    expect(buildReviewPlan(state, '2026-10-03').due.map((item) => item.question.id)).toEqual(['filter-2', 'filter-3', 'filter-1'])
  })

  it('ignores future records when the clock moves backwards', () => {
    const state = correct(initial(), 'filter-1', '2026-10-02')
    expect(buildReviewPlan(state, '2026-10-01')).toEqual({ due: [], upcoming: [] })
  })

  it('handles leap days and month boundaries', () => {
    const state = correct(createInitialProgress('2028-02-28'), 'filter-1', '2028-02-28')
    expect(buildReviewPlan(state, '2028-02-28').upcoming[0].dueOn).toBe('2028-02-29')
    const reviewed = correct(state, 'filter-1', '2028-02-29')
    expect(buildReviewPlan(reviewed, '2028-02-29').upcoming[0].dueOn).toBe('2028-03-03')
  })

  it('does not write rewards, alter mistakes or mutate its input', () => {
    const state = wrong(correct(initial(), 'filter-1', '2026-10-01'), 'filter-3', '2026-10-01')
    const saved = structuredClone(state)
    buildReviewPlan(state, '2026-10-08')
    expect(state).toEqual(saved)
  })

  it('rejects an invalid date at the read-only calculation boundary', () => {
    expect(() => buildReviewPlan(initial(), 'not-a-date')).toThrow('invalid-date')
  })
})
