import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { course, type ClausePattern, type SqlQuestion } from '../../src/course/index.js'
import { referenceSolution } from '../../src/course/reference-solution.js'

type Row = Array<string | number | null>
interface ExpectedResult { readonly id: string; readonly rows: Row[]; readonly ordered?: boolean }

// Independent results from reading each prompt and sample table, not from the answer patterns.
const results: ExpectedResult[] = [
  { id: 'filter-4', rows: [['北京'], ['上海'], ['广州'], ['杭州']] },
  { id: 'filter-5', rows: [['林墨'], ['李宁'], ['许言'], ['周沐'], ['小李']] },
  { id: 'filter-6', rows: [['林墨'], ['李宁'], ['许言'], ['周沐'], ['陈星']] },
  { id: 'filter-7', rows: [['李宁'], ['李悦']] },
  { id: 'filter-8', rows: [['李宁'], ['陈星']] },
  { id: 'filter-9', rows: [['林墨'], ['李宁'], ['周沐']] },
  { id: 'group-4', rows: [[3]] },
  { id: 'group-5', rows: [[3]] },
  { id: 'group-6', rows: [['书籍', 150], ['数码', 230]] },
  { id: 'group-7', rows: [['北京', 'active', 2], ['北京', 'inactive', 1], ['上海', 'active', 1]] },
  { id: 'group-8', rows: [['数码', 500], ['书籍', 200]], ordered: true },
  { id: 'group-9', rows: [['书籍', 2], ['数码', 1], ['食品', 0]] },
  { id: 'join-4', rows: [['陆川']] },
  { id: 'join-5', rows: [['林墨', 'SQL'], ['李宁', 'SQL'], ['许言', '数据分析']] },
  { id: 'join-6', rows: [['安然', 2], ['陆川', 0], ['江宁', 0]] },
  { id: 'join-7', rows: [['林墨', null], ['李宁', '林墨'], ['许言', '林墨'], ['江宁', '李宁']] },
  { id: 'join-8', rows: [['便签', '北京仓', 8], ['鼠标', '上海仓', 5]] },
  { id: 'join-9', rows: [['SQL', 2], ['Python', 1], ['数据分析', 0]] },
  { id: 'subquery-4', rows: [['便签'], ['铅笔']] },
  { id: 'subquery-5', rows: [['林墨']] },
  { id: 'subquery-6', rows: [['李宁'], ['许言']] },
  { id: 'subquery-7', rows: [['键盘'], ['笔记本']] },
  { id: 'subquery-8', rows: [['林墨']] },
  { id: 'subquery-9', rows: [[3, 300], [1, 220]], ordered: true },
]

const numberPattern = /^-?\d+(?:\.\d+)?$/
const quoteIdentifier = (name: string) => `"${name.replaceAll('"', '""')}"`
const prepareSchema = (database: DatabaseSync, question: SqlQuestion) => {
  for (const table of question.schema) {
    const numericColumns = table.columns.map((_, index) =>
      table.sampleRows.every((row) => row[index] === 'NULL' || numberPattern.test(row[index])),
    )
    const columns = table.columns.map((column, index) => `${quoteIdentifier(column)} ${numericColumns[index] ? 'NUMERIC' : 'TEXT'}`)
    database.exec(`CREATE TABLE ${quoteIdentifier(table.name)} (${columns.join(', ')})`)
    const insert = database.prepare(`INSERT INTO ${quoteIdentifier(table.name)} VALUES (${table.columns.map(() => '?').join(', ')})`)
    for (const row of table.sampleRows) {
      const values: SQLInputValue[] = row.map((cell, index) => cell === 'NULL' ? null : numericColumns[index] ? Number(cell) : cell)
      insert.run(...values)
    }
  }
}

const sqlForPattern = (question: SqlQuestion, pattern: ClausePattern[]): string => {
  const labels: string[] = []
  for (const clause of pattern) {
    for (let index = 0; index < clause.tokenIds.length; index += 1) {
      const token = question.tokens.find((candidate) => candidate.id === clause.tokenIds[index])!
      let label = token.label
      for (const slot of token.slots ?? []) {
        const valueId = clause.tokenIds[++index]
        const value = question.tokens.find((candidate) => candidate.id === valueId)!
        expect(slot.accepts).toContain(value.kind)
        label = label.replace('□', value.label)
      }
      expect(label).not.toContain('□')
      labels.push(label)
    }
  }
  return labels.join(' ')
}

const comparableRows = (rows: Row[], ordered = false) => {
  const encoded = rows.map((row) => JSON.stringify(row))
  return ordered ? encoded : encoded.sort()
}

describe('added SQL lesson content', () => {
  it('has independent expected results for exactly every added lesson', () => {
    expect(results.map((item) => item.id).sort()).toEqual(course.chapters.slice(4).flatMap((chapter) => chapter.questions.map((question) => question.id)).sort())
  })

  it.each(results)('$id executes every accepted answer against the sample tables with the expected result', ({ id, rows, ordered }) => {
    const question = course.chapters.flatMap((chapter) => chapter.questions).find((candidate) => candidate.id === id)!
    const database = new DatabaseSync(':memory:')
    try {
      prepareSchema(database, question)
      for (const pattern of question.acceptedAnswers) {
        const sql = sqlForPattern(question, pattern)
        const statement = database.prepare(sql)
        // Array rows preserve distinct columns even when both are named "name".
        statement.setReturnArrays(true)
        const actual = statement.all() as unknown as Row[]
        expect(comparableRows(actual, ordered), sql).toEqual(comparableRows(rows, ordered))
      }
    } finally {
      database.close()
    }
  })
})

describe('published reference SQL', () => {
  it.each(course.chapters.flatMap((chapter) => chapter.questions))('$id executes all reference patterns, including legacy SELECT punctuation', (question) => {
    const database = new DatabaseSync(':memory:')
    try {
      prepareSchema(database, question)
      for (const [index] of question.acceptedAnswers.entries()) {
        const { sql } = referenceSolution(question, index)
        const statement = database.prepare(sql)
        statement.setReturnArrays(true)
        const rows = statement.all() as unknown as Row[]
        const expected = results.find((result) => result.id === question.id)
        if (expected) expect(comparableRows(rows, expected.ordered), sql).toEqual(comparableRows(expected.rows, expected.ordered))
        else expect(rows.length, sql).toBeGreaterThan(0)
      }
    } finally {
      database.close()
    }
  })
})
