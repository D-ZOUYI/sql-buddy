import type { Database, SqlValue } from 'sql.js'
import { groupForDisplay } from '../composer/composer'
import type { DisplayGroup, SqlAnswer } from '../composer/types'
import type { SqlQuestion } from '../course'
import { formatSqlClause, formatSqlQuery, type SqlFragment } from '../course/sql-format'

interface QueryError { readonly kind: 'error'; readonly message: string }

export interface CompiledSampleQuery { readonly sql: string }

export interface SampleQueryRows {
  readonly kind: 'rows'
  readonly columns: readonly string[]
  readonly rows: readonly (readonly (string | number | null)[])[]
  readonly truncated: boolean
}

export type SampleQueryResult = SampleQueryRows | QueryError

export interface SampleQueryRequest {
  readonly schema: SqlQuestion['schema']
  readonly sql: string
}

export interface SampleQuerySubmission extends CompiledSampleQuery {
  readonly referenceSql: string
  readonly ordered: boolean
}

export type SampleComparisonRequest = SampleQueryRequest & SampleQuerySubmission

export type SampleComparisonResult = QueryError | {
  readonly kind: 'rows'
  readonly actual: SampleQueryRows
  readonly expected: SampleQueryRows | null
  readonly ordered: boolean
}

export type SampleQueryState = SampleComparisonResult | { readonly kind: 'running' }

export const compileSampleQuery = (answer: SqlAnswer, question: SqlQuestion): CompiledSampleQuery => {
  const clauses: Array<{ kind: DisplayGroup['kind']; sql: string }> = []
  const implicitSelectCommas = !question.tokens.some((token) => token.label === ',' && !token.distractor)
  for (const group of groupForDisplay(answer)) {
    const fragments: SqlFragment[] = []
    for (const { id, token } of group.placements) {
      let slotIndex = 0
      const label = token.label.replaceAll('□', () => {
        const slot = token.slots?.[slotIndex++]
        const value = answer.semanticSlots.find((state) => state.semanticPlacementId === id && state.slot.id === slot?.id)?.value
        return value?.label ?? '□'
      })
      fragments.push({ label, kind: token.kind })
    }
    clauses.push({ kind: group.kind, sql: formatSqlClause(fragments, group.kind === 'select' && implicitSelectCommas) })
  }
  return { sql: formatSqlQuery(clauses) }
}

const quoteIdentifier = (name: string): string => `"${name.replaceAll('"', '""')}"`
const numberPattern = /^-?\d+(?:\.\d+)?$/
const maxResultRows = 200

const displayValue = (value: SqlValue): string | number | null => value instanceof Uint8Array
  ? `X'${Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('')}'`
  : value

const prepareSampleDatabase = (database: Database, schema: SqlQuestion['schema']) => {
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
}

const executeSampleQuery = (database: Database, sql: string): SampleQueryResult => {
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
    if (!(error instanceof Error)) throw error
    return { kind: 'error', message: error.message }
  }
}

export const runSampleQuery = (database: Database, { schema, sql }: SampleQueryRequest): SampleQueryResult => {
  prepareSampleDatabase(database, schema)
  return executeSampleQuery(database, sql)
}

export const runSampleComparison = (database: Database, request: SampleComparisonRequest): SampleComparisonResult => {
  const actual = runSampleQuery(database, request)
  if (actual.kind === 'error') return actual

  const expected = executeSampleQuery(database, request.referenceSql)
  return { kind: 'rows', actual, expected: expected.kind === 'rows' ? expected : null, ordered: request.ordered }
}
