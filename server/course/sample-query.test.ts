import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import { addToken, emptyAnswer, fillSemanticSlot } from '../../src/composer/composer.js'
import { course, type ClausePattern, type SqlQuestion } from '../../src/course/index.js'
import { referenceSolution } from '../../src/course/reference-solution.js'
import { deriveChapterChallenge } from '../../src/exercise/challenge.js'
import { compileSampleQuery, runSampleComparison, runSampleQuery } from '../../src/exercise/sample-query.js'

const sqlite = initSqlJs()
const questions = course.chapters.flatMap((chapter) => [...chapter.questions, deriveChapterChallenge(chapter).question!])

const compose = (question: SqlQuestion, pattern: ClausePattern[]) => {
  const tokens = new Map(question.tokens.map((token) => [token.id, token]))
  let answer = emptyAnswer()
  for (const clause of pattern) {
    for (let index = 0; index < clause.tokenIds.length; index += 1) {
      const token = tokens.get(clause.tokenIds[index])!
      answer = addToken(answer, token)
      for (const slot of token.slots ?? []) {
        const value = tokens.get(clause.tokenIds[++index])!
        answer = fillSemanticSlot(answer, answer.placements.at(-1)!.id, slot.id, value).answer
      }
    }
  }
  return answer
}

const run = async (question: SqlQuestion, sql: string) => {
  const { Database } = await sqlite
  const database = new Database()
  try {
    return runSampleQuery(database, { schema: question.schema, sql })
  } finally {
    database.close()
  }
}

describe('sample SQLite execution', () => {
  it.each(questions)('$id runs all accepted word-block answers and matches the reference result', async (question) => {
    for (const [index, pattern] of question.acceptedAnswers.entries()) {
      const query = compileSampleQuery(compose(question, pattern), question)
      const result = await run(question, query.sql)
      expect(result.kind, query.sql).toBe('rows')
      expect(result, query.sql).toEqual(await run(question, referenceSolution(question, index).sql))
    }
  })

  it('runs a wrong projection and distinguishes zero rows from a syntax error', async () => {
    const question = course.chapters[0].questions[0]
    const wrong = await run(question, 'SELECT salary FROM employees WHERE salary > 8000 ORDER BY salary')
    expect(wrong).toEqual({ kind: 'rows', columns: ['salary'], rows: [[9200], [10800]], truncated: false })
    const empty = await run(question, 'SELECT employee_name FROM employees WHERE department_id > 8000')
    expect(empty).toEqual({ kind: 'rows', columns: ['employee_name'], rows: [], truncated: false })
    expect(await run(question, 'SELECT FROM employees')).toEqual({ kind: 'error', message: 'near "FROM": syntax error' })
  })

  it('runs the actual and expected results against the same sample database', async () => {
    const question = questions.find(({ id }) => id === 'filter-2')!
    const { Database } = await sqlite
    const database = new Database()
    try {
      const result = runSampleComparison(database, {
        schema: question.schema,
        sql: 'SELECT order_id FROM orders',
        referenceSql: referenceSolution(question).sql,
        ordered: true,
      })
      expect(result).toMatchObject({
        kind: 'rows', ordered: true,
        actual: { columns: ['order_id'], rows: [['A102'], ['A103'], ['A104']] },
        expected: { columns: ['order_id'], rows: [['A104'], ['A102']] },
      })
    } finally {
      database.close()
    }
  })

  it('sends clauses in their original order and lets SQLite report the syntax error', async () => {
    const question = course.chapters[0].questions[0]
    const tokens = ['FROM', 'employees', 'SELECT', 'employee_name'].map((label) => question.tokens.find((token) => token.label === label)!)
    const { sql } = compileSampleQuery(tokens.reduce(addToken, emptyAnswer()), question)
    expect(sql).toBe('FROM employees\nSELECT employee_name')
    expect(await run(question, sql)).toEqual({ kind: 'error', message: 'near "FROM": syntax error' })
  })

  it('keeps a missing semantic slot in place even when a later slot has been filled', async () => {
    const question = questions.find(({ id }) => id === 'expression-2')!
    const select = question.tokens.find((token) => token.startsClause === 'select')!
    const coalesce = question.tokens.find((token) => token.id === 'coalesce')!
    const fallback = question.tokens.find((token) => token.id === 'default-name')!
    const partial = addToken(addToken(emptyAnswer(), select), coalesce)
    const { answer } = fillSemanticSlot(partial, partial.placements.at(-1)!.id, coalesce.slots![1].id, fallback)
    const { sql } = compileSampleQuery(answer, question)
    expect(sql).toBe("SELECT COALESCE(□, '新同学')")
    expect(await run(question, sql)).toEqual({ kind: 'error', message: 'no such column: □' })
  })
})
