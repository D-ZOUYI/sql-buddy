import type { Database, SqlValue } from 'sql.js'
import { groupForDisplay } from '../composer/composer'
import type { SqlAnswer } from '../composer/types'
import type { SqlQuestion } from '../course'
import { formatSqlClause, type SqlFragment } from '../course/sql-format'

interface QueryError { readonly kind: 'error'; readonly message: string }

export type CompiledSampleQuery = { readonly kind: 'ready'; readonly sql: string } | QueryError

export type SampleQueryResult =
  | { readonly kind: 'rows'; readonly columns: readonly string[]; readonly rows: readonly (readonly (string | number | null)[])[]; readonly truncated: boolean }
  | QueryError

export type SampleQueryState = SampleQueryResult | { readonly kind: 'running' }

export interface SampleQueryRequest {
  readonly schema: SqlQuestion['schema']
  readonly sql: string
}

export const compileSampleQuery = (answer: SqlAnswer, question: SqlQuestion): CompiledSampleQuery => {
  const clauses: string[] = []
  const implicitSelectCommas = !question.tokens.some((token) => token.label === ',' && !token.distractor)
  for (const group of groupForDisplay(answer)) {
    const fragments: SqlFragment[] = []
    for (const { id, token } of group.placements) {
      let label = token.label
      for (const slot of token.slots ?? []) {
        const value = answer.semanticSlots.find((state) => state.semanticPlacementId === id && state.slot.id === slot.id)?.value
        if (!value) return { kind: 'error', message: `请先填好 ${token.label} 的槽位。` }
        label = label.replace('□', () => value.label)
      }
      fragments.push({ label, kind: token.kind })
    }
    clauses.push(formatSqlClause(fragments, group.kind === 'select' && implicitSelectCommas))
  }
  if (answer.placements[0]?.token.startsClause !== 'select') {
    return { kind: 'error', message: '请将 SELECT 子句放在查询开头。' }
  }
  return { kind: 'ready', sql: clauses.join('\n') }
}

const quoteIdentifier = (name: string): string => `"${name.replaceAll('"', '""')}"`
const numberPattern = /^-?\d+(?:\.\d+)?$/
const maxResultRows = 200

const displayValue = (value: SqlValue): string | number | null => value instanceof Uint8Array
  ? `X'${Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('')}'`
  : value

export const runSampleQuery = (database: Database, { schema, sql }: SampleQueryRequest): SampleQueryResult => {
  for (const table of schema) {
    const numeric = table.columns.map((_, index) => table.sampleRows.every((row) => row[index] === 'NULL' || numberPattern.test(row[index])))
    const columns = table.columns.map((column, index) => `${quoteIdentifier(column)} ${numeric[index] ? 'NUMERIC' : 'TEXT'}`)
    const tableName = quoteIdentifier(table.name)
    database.run(`CREATE TABLE ${tableName} (${columns.join(', ')})`)
    const insert = database.prepare(`INSERT INTO ${tableName} VALUES (${columns.map(() => '?').join(', ')})`)
    try {
      for (const row of table.sampleRows) {
        insert.run(row.map((cell, index) => cell === 'NULL' ? null : numeric[index] ? Number(cell) : cell))
      }
    } finally {
      insert.free()
    }
  }
  database.run('PRAGMA query_only = ON')

  try {
    const statement = database.prepare(sql)
    try {
      const columns = statement.getColumnNames()
      const rows: Array<Array<string | number | null>> = []
      while (rows.length < maxResultRows && statement.step()) rows.push(statement.get().map(displayValue))
      const truncated = rows.length === maxResultRows && statement.step()
      return { kind: 'rows', columns, rows, truncated }
    } finally {
      statement.free()
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : ''
    return { kind: 'error', message: detail ? `查询无法运行。SQLite 提示：${detail}` : '查询无法运行，请检查词块是否完整。' }
  }
}
