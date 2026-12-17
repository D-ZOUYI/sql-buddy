import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { course } from '../../src/course/index.js'
import { buildQueryDemo } from '../../src/course/query-demo/build-query-demo.js'
import { referenceSolution } from '../../src/course/reference-solution.js'

const quote = (value: string) => `"${value.replaceAll('"', '""')}"`

describe('query demo results against reference SQL', () => {
  it.each([
    { id: 'filter-1', nullKeys: false }, { id: 'group-1', nullKeys: false },
    { id: 'join-1', nullKeys: false }, { id: 'join-1', nullKeys: true },
  ])('$id matches the actual SQLite result (NULL keys: $nullKeys)', ({ id, nullKeys }) => {
    const question = structuredClone(course.chapters.flatMap(chapter => chapter.questions).find(item => item.id === id)!)
    if (nullKeys) {
      question.schema[0].sampleRows.push(['NULL', '无编号客户'])
      question.schema[1].sampleRows.push(['O3', 'NULL', '15'])
    }
    const result = buildQueryDemo(question)
    expect(result.kind).toBe('ready')
    if (result.kind !== 'ready') throw new Error('Demo unavailable')
    const database = new DatabaseSync(':memory:')
    try {
      for (const table of question.schema) {
        const numeric = table.columns.map((_, column) => table.sampleRows.every(row => row[column] === 'NULL' || /^-?\d+(?:\.\d+)?$/.test(row[column])))
        database.exec(`CREATE TABLE ${quote(table.name)} (${table.columns.map((column, index) => `${quote(column)} ${numeric[index] ? 'NUMERIC' : 'TEXT'}`).join(', ')})`)
        const insert = database.prepare(`INSERT INTO ${quote(table.name)} VALUES (${table.columns.map(() => '?').join(', ')})`)
        for (const row of table.sampleRows) {
          const values: SQLInputValue[] = row.map((value, index) => value === 'NULL' ? null : numeric[index] ? Number(value) : value)
          insert.run(...values)
        }
      }
      const statement = database.prepare(referenceSolution(question).sql)
      statement.setReturnArrays(true)
      const actual = (statement.all() as unknown as (string | number | null)[][]).map(row => JSON.stringify(row.map(String))).sort()
      const expected = result.demo.steps.at(-1)!.tables[0].rows.map(row => JSON.stringify(row.cells)).sort()
      expect(actual).toEqual(expected)
    } finally {
      database.close()
    }
  })
})
