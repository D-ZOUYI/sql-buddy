import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { course } from '../course'
import { ExercisePage } from '../pages/ExercisePage'
import { TokenBank } from './TokenBank'
import { ProgressProvider } from '../progress/ProgressProvider'
import { completeChallenge, createInitialProgress, recordSubmission } from '../progress/rules'
import { PROGRESS_STORAGE_KEY } from '../progress/storage'
import type { StorageLike } from '../progress/types'
import { deriveChapterChallenge, shuffleWithSeed, tokenOptionSignature } from './challenge'

class ChallengeSaveFailureStorage implements StorageLike {
  constructor(private readonly raw: string) {}
  getItem(key: string) { return key === PROGRESS_STORAGE_KEY ? this.raw : null }
  setItem(_key: string, _value: string): void { throw new Error('challenge save unavailable') }
  removeItem(_key: string): void {}
}

describe('chapter challenge helpers', () => {
  const filteringChallenge = () => {
    const challenge = deriveChapterChallenge(course.chapters[0])
    if (!challenge.question || !challenge.baseQuestion) throw new Error('fixture challenge is invalid')
    return challenge
  }
  const testClock = () => new Date('2026-09-02T04:00:00.000Z')
  const unlockFiltering = () => {
    let state = createInitialProgress('2026-09-01')
    for (const questionId of ['filter-1', 'filter-2', 'filter-3']) state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-01' })
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state))
    return state
  }
  const enterAcceptedAnswer = async (user: ReturnType<typeof userEvent.setup>) => {
    const { question } = filteringChallenge()
    if (!question) throw new Error('fixture challenge is invalid')
    for (const tokenId of question.acceptedAnswers[0].flatMap((clause) => clause.tokenIds)) {
      const token = question.tokens.find((item) => item.id === tokenId)!
      await user.click(document.querySelector<HTMLButtonElement>(`[data-token-id="${token.id}"]`)!)
    }
  }
  it('uses the final base question and adds collision-safe distractors from the chapter', () => {
    const chapter = course.chapters[0]
    const challenge = deriveChapterChallenge(chapter)
    if (!challenge.question || !challenge.baseQuestion) throw new Error('fixture challenge is invalid')

    expect(challenge.baseQuestion.id).toBe('filter-3')
    expect(challenge.question.acceptedAnswers).toEqual(chapter.questions[2].acceptedAnswers)
    expect(challenge.question.prompt).toBe(chapter.questions[2].prompt)
    expect(challenge.question.schema).toEqual(chapter.questions[2].schema)
    expect(challenge.question.tokens).toEqual(expect.arrayContaining(chapter.questions[2].tokens))
    expect(challenge.question.tokens.filter((token) => token.distractor).length).toBeGreaterThan(chapter.questions[2].tokens.filter((token) => token.distractor).length)
    expect(challenge.question.tokens.some((token) => token.id === 'challenge-filter-1-less-than')).toBe(true)
  })

  it('uses visible token identity to retain the accepted base ASC and remove its foreign duplicate', () => {
    const challenge = filteringChallenge()
    const ascOptions = challenge.question.tokens.filter((token) => token.label === 'ASC')

    expect(ascOptions).toEqual([course.chapters[0].questions[2].tokens.find((token) => token.id === 'asc-keyword')])
    expect(tokenOptionSignature({ id: 'same-id', label: 'ASC', kind: 'keyword' })).toBe(tokenOptionSignature({ id: 'different-id', label: 'ASC', kind: 'keyword' }))
    expect(tokenOptionSignature({ id: 'same-id', label: 'ASC', kind: 'keyword' })).not.toBe(tokenOptionSignature({ id: 'same-id', label: 'ASC', kind: 'keyword', startsClause: 'orderBy' }))
    expect(tokenOptionSignature({ id: 'one', label: 'COUNT(□)', kind: 'semantic', slots: [{ id: 'internal-a', accepts: ['field'] }] }))
      .toBe(tokenOptionSignature({ id: 'two', label: 'COUNT(□)', kind: 'semantic', slots: [{ id: 'internal-b', accepts: ['field'] }] }))
  })

  it('safely keeps the base token set when a chapter has no earlier distractors', () => {
    const base = course.chapters[0].questions[2]
    const challenge = deriveChapterChallenge({ ...course.chapters[0], questions: [base] })

    expect(challenge.question?.tokens).toEqual(base.tokens)
  })

  it('returns a chapter and base-question diagnostic when the derived configuration is invalid', () => {
    const base = { ...course.chapters[0].questions[2], acceptedAnswers: [[{ kind: 'select' as const, tokenIds: ['missing'] }]] }
    const challenge = deriveChapterChallenge({ ...course.chapters[0], questions: [base] })

    expect(challenge.question).toBeNull()
    expect('errors' in challenge && challenge.errors.join(' ')).toContain('chapter "filtering", challenge base "filter-3"')
  })

  it('shuffles deterministically without mutating its input', () => {
    const items = ['a', 'b', 'c', 'd', 'e', 'f']
    const first = shuffleWithSeed(items, 'challenge-1')

    expect(first).toEqual(shuffleWithSeed(items, 'challenge-1'))
    expect(first).not.toEqual(shuffleWithSeed(items, 'challenge-2'))
    expect(items).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(shuffleWithSeed([], 'x')).toEqual([])
    expect(shuffleWithSeed(['only'], 'x')).toEqual(['only'])
  })

  it('renders a challenge without hint controls and retains the supplied shuffled token order', () => {
    const challenge = deriveChapterChallenge(course.chapters[0])
    if (!challenge.question) throw new Error('fixture challenge is invalid')
    const ordered = shuffleWithSeed(challenge.question.tokens, 'fixed-attempt')
    const view = render(<ProgressProvider><ExercisePage question={challenge.question} chapterId="filtering" mode="challenge" challengeSeed="fixed-attempt" /></ProgressProvider>)

    expect(document.querySelector('[data-page="exercise"]')).toHaveAttribute('data-mode', 'challenge')
    expect(screen.getByRole('heading', { name: /章节挑战/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '提示' })).not.toBeInTheDocument()
    expect(screen.queryByText(challenge.question.hints[0])).not.toBeInTheDocument()
    expect(screen.getByLabelText('章节挑战选项')).toHaveTextContent(ordered.map((token) => token.label).join(''))
    const firstOrder = [...document.querySelectorAll('[data-token-id]')].map((element) => element.getAttribute('data-token-id'))
    view.rerender(<ProgressProvider><ExercisePage question={challenge.question} chapterId="filtering" mode="challenge" challengeSeed="another-seed" /></ProgressProvider>)
    expect([...document.querySelectorAll('[data-token-id]')].map((element) => element.getAttribute('data-token-id'))).toEqual(firstOrder)
  })

  it('preserves shuffled relative order when a challenge slot filters compatible token kinds', () => {
    const grouping = deriveChapterChallenge(course.chapters[1])
    if (!grouping.question) throw new Error('fixture challenge is invalid')
    const shuffled = shuffleWithSeed(grouping.question.tokens, 'slot-filter')
    render(<TokenBank tokens={shuffled} mode="challenge" acceptedKinds={['field']} onAdd={() => undefined} />)

    expect([...document.querySelectorAll('[data-token-id]')].map((element) => element.getAttribute('data-token-id')))
      .toEqual(shuffled.filter((token) => token.kind === 'field').map((token) => token.id))
  })

  it('keeps an incorrect challenge editable without recording a base question attempt or mistake', async () => {
    const user = userEvent.setup()
    const before = unlockFiltering()
    const { question } = filteringChallenge()
    if (!question) throw new Error('fixture challenge is invalid')
    render(<ProgressProvider clock={testClock}><ExercisePage question={question} chapterId="filtering" mode="challenge" challengeSeed="incorrect" /></ProgressProvider>)

    await user.click(screen.getByRole('button', { name: '添加 >=' }))
    await user.click(screen.getByRole('button', { name: '检查答案' }))

    expect(screen.getByRole('button', { name: '检查答案' })).toBeEnabled()
    const after = JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY) ?? '{}')
    expect(after.questions).toEqual(before.questions)
    expect(after.mistakes).toEqual(before.mistakes)
    expect(after.challenges).toEqual(before.challenges)
  })

  it('persists a correct challenge before exposing its external practice action without base XP', async () => {
    const user = userEvent.setup()
    const before = unlockFiltering()
    const { question, baseQuestion } = filteringChallenge()
    if (!question || !baseQuestion) throw new Error('fixture challenge is invalid')
    render(<ProgressProvider clock={testClock}><ExercisePage question={question} chapterId="filtering" mode="challenge" challengeSeed="correct" /></ProgressProvider>)

    await enterAcceptedAnswer(user)
    await user.click(screen.getByRole('button', { name: '检查答案' }))

    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY) ?? '{}').challenges.filtering.completed).toBe(true))
    expect(screen.getByText(/章节挑战完成！本次获得 20 XP/).closest('[role="status"]')).toBeInTheDocument()
    const stored = JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY) ?? '{}')
    expect(stored.xp).toBe(before.xp + 20)
    expect(stored.questions[baseQuestion.id]).toEqual(before.questions[baseQuestion.id])
    const practice = screen.getByRole('link', { name: '去牛客手写同类题' })
    expect(practice).toHaveAttribute('href', baseQuestion.externalPracticeUrl)
    expect(practice).toHaveAttribute('target', '_blank')
    expect(practice).toHaveAttribute('rel', expect.stringContaining('noreferrer'))
    expect(screen.getByRole('link', { name: '返回学习路径' })).toHaveAttribute('href', '#/learn')
  })

  it('keeps the external handoff and copyable URL available when persistence fails', async () => {
    const user = userEvent.setup()
    const before = unlockFiltering()
    const { question } = filteringChallenge()
    if (!question) throw new Error('fixture challenge is invalid')
    const storage = new ChallengeSaveFailureStorage(JSON.stringify(before))
    render(<ProgressProvider storage={storage} clock={testClock}><ExercisePage question={question} chapterId="filtering" mode="challenge" challengeSeed="save-failure" /></ProgressProvider>)

    await enterAcceptedAnswer(user)
    await user.click(screen.getByRole('button', { name: '检查答案' }))

    expect(screen.getByText(/章节挑战完成/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText(/仅本页有效，尚未保存/)).toBeInTheDocument())
    expect(screen.getByRole('link', { name: '去牛客手写同类题' })).toHaveAttribute('href', question.externalPracticeUrl)
    expect(screen.getByText(question.externalPracticeUrl)).toBeInTheDocument()
  })

  it('keeps challenge completion history and awards five XP on a later-day replay', async () => {
    const user = userEvent.setup()
    const unlocked = unlockFiltering()
    const completed = completeChallenge(unlocked, 'filtering', '2026-09-02')
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(completed))
    const { question } = filteringChallenge()
    if (!question) throw new Error('fixture challenge is invalid')
    render(<ProgressProvider clock={() => new Date('2026-09-03T04:00:00.000Z')}><ExercisePage question={question} chapterId="filtering" mode="challenge" challengeSeed="replay" /></ProgressProvider>)

    await enterAcceptedAnswer(user)
    await user.click(screen.getByRole('button', { name: '检查答案' }))

    const completion = await screen.findByText(/章节挑战完成！本次获得 5 XP/)
    expect(completion.closest('[role="status"]')).toBeInTheDocument()
    const after = JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY) ?? '{}')
    expect(after.challenges.filtering).toEqual(completed.challenges.filtering)
    expect(after.xp).toBe(completed.xp + 5)
  })
})
