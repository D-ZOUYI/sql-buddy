import { describe, expect, it } from 'vitest'
import { course, type SqlQuestion } from './index'
import { questionById } from './selectors'
import { referenceSolution } from './reference-solution'

const lesson = (id: string) => questionById(id)!

describe('reference SQL solutions', () => {
  it('fills two distinct semantic slots in their configured order', () => {
    const solution = referenceSolution(lesson('group-9'))
    expect(solution.sql).toContain("SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END)")
    expect(solution.sql).not.toContain('□')
    expect(solution.clauses.map((clause) => clause.kind)).toEqual(['select', 'from', 'groupBy'])
  })

  it('renders readable punctuation for legacy multi-column SELECT without modifying accepted patterns', () => {
    const source = lesson('group-1')
    const before = structuredClone(source)
    expect(referenceSolution(source).sql).toBe('SELECT department_id, COUNT(*)\nFROM employees\nGROUP BY department_id;')
    expect(source).toEqual(before)
    expect(referenceSolution(lesson('join-1')).sql).toMatch(/^SELECT customers.name, orders.amount\n/)
  })

  it('keeps repeated JOIN clauses separate and includes their explanations', () => {
    const solution = referenceSolution(lesson('join-5'))
    expect(solution.clauses.filter((clause) => clause.kind === 'join')).toHaveLength(2)
    expect(solution.sql.match(/\nJOIN /g)).toHaveLength(2)
    expect(solution.clauses.every((clause) => clause.explanation.length > 0)).toBe(true)
  })

  it('indents the assembled FROM subquery and renders the CTE alternative', () => {
    const solution = referenceSolution(lesson('subquery-9'))
    expect(solution.sql).toContain('FROM (\n  SELECT customer_id, SUM(amount) AS total_amount\n  FROM orders\n  GROUP BY customer_id\n) totals\n')
    expect(solution.sql).toContain('ORDER BY totals.total_amount DESC;')
    expect(referenceSolution(lesson('subquery-9'), 2).sql).toMatch(/^WITH totals AS \(\n  SELECT customer_id, SUM\(amount\) AS total_amount\n/)
  })

  it('supports configured alternatives but rejects a nonexistent pattern', () => {
    expect(referenceSolution(lesson('filter-6'), 1).sql).toContain('WHERE age >= 18 AND age <= 30;')
    expect(() => referenceSolution(lesson('filter-6'), 99)).toThrow(/reference.*pattern/i)
  })

  it('rejects incomplete patterns instead of publishing a partial answer', () => {
    const source = structuredClone(lesson('group-9')) as SqlQuestion
    source.acceptedAnswers[0][0].tokenIds.pop()
    expect(() => referenceSolution(source)).toThrow(/slot|token/i)
    const unknown = structuredClone(lesson('filter-1')) as SqlQuestion
    unknown.acceptedAnswers[0][0].tokenIds.push('unknown')
    expect(() => referenceSolution(unknown)).toThrow(/token/i)
  })

  it.each(course.chapters.flatMap((chapter) => chapter.questions))('$id renders a complete, explained reference for every accepted pattern', (question) => {
    for (const [index, pattern] of question.acceptedAnswers.entries()) {
      const solution = referenceSolution(question, index)
      expect(solution.sql.endsWith(';')).toBe(true)
      expect(solution.sql).not.toContain('□')
      expect(solution.clauses).toHaveLength(pattern.length)
      expect(solution.clauses.every((clause) => clause.explanation.length > 0)).toBe(true)
    }
  })
})
