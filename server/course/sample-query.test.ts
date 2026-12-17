import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import { addToken, emptyAnswer, fillSemanticSlot } from '../../src/composer/composer.js'
import { course, type ClausePattern, type SqlQuestion } from '../../src/course/index.js'
import { referenceSolution } from '../../src/course/reference-solution.js'
import { deriveChapterChallenge } from '../../src/exercise/challenge.js'
import { compileSampleQuery, runSampleQuery } from '../../src/exercise/sample-query.js'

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
      if (query.kind === 'error') throw new Error(query.message)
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
    expect(await run(question, 'SELECT FROM employees')).toMatchObject({ kind: 'error', message: expect.stringContaining('SQLite 提示') })
  })

  it('reports an unfilled semantic slot before sending a query to SQLite', () => {
    const question = course.chapters[1].questions[0]
    const select = question.tokens.find((token) => token.startsClause === 'select')!
    const count = question.tokens.find((token) => token.slots?.length)!
    const answer = addToken(addToken(emptyAnswer(), select), count)
    expect(compileSampleQuery(answer, question)).toEqual({ kind: 'error', message: '请先填好 COUNT(□) 的槽位。' })
  })
})
