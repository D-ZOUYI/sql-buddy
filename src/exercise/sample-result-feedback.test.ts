import { describe, expect, it } from 'vitest'
import { addToken, emptyAnswer } from '../composer/composer'
import { questionById } from '../course/selectors'
import { validateAnswer } from '../validation/validate-answer'
import { sampleResultFeedback } from './sample-result-feedback'

const report = questionById('report-2')!
const reportPrefix = ['select', 'payment-id', 'from', 'payments', 'where']
const start = ['paid-at', 'at-least', 'january']
const end = ['paid-at', 'less', 'february']
const lateEnd = ['paid-at', 'at-most', 'february']
const reportAnswer = (ids: readonly string[]) => ids.reduce((answer, id) => (
  addToken(answer, report.tokens.find((token) => token.id === id)!)
), emptyAnswer())

describe('sample result feedback', () => {
  it('identifies the extra boundary row in either condition order without accepting the answer', () => {
    for (const where of [[...start, 'and', ...lateEnd], [...lateEnd, 'and', ...start]]) {
      const answer = reportAnswer([...reportPrefix, ...where])
      expect(validateAnswer(answer, report).correct).toBe(false)
      expect(sampleResultFeedback(report, answer, false)?.mistake?.differences).toEqual([{ kind: 'extra', actual: ['P3'] }])
    }
  })

  it('shows the expected result without attributing a partial or different answer to a known mistake', () => {
    for (const where of [lateEnd, ['paid-at', 'greater', 'january', 'and', ...lateEnd]]) {
      const answer = reportAnswer([...reportPrefix, ...where])
      const sample = sampleResultFeedback(report, answer, false)
      expect(sample?.example.expected).toEqual([['P1'], ['P2']])
      expect(sample?.mistake).toBeUndefined()
    }
  })

  it('shows the expected result for correct submissions and skips unsupported lessons', () => {
    const answer = reportAnswer([...reportPrefix, ...start, 'and', ...end])
    const result = validateAnswer(answer, report)
    expect(result.correct).toBe(true)
    const sample = sampleResultFeedback(report, answer, result.correct)
    expect(sample?.example.expected).toEqual([['P1'], ['P2']])
    expect(sample?.mistake).toBeUndefined()
    expect(sampleResultFeedback(questionById('filter-1')!, emptyAnswer(), false)).toBeUndefined()
  })
})
