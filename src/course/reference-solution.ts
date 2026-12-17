import type { ClauseKind, ClausePattern, SqlQuestion } from './types'
import { formatSqlClause, type SqlFragment } from './sql-format'

export interface ReferenceClause {
  readonly kind: ClauseKind
  readonly sql: string
  readonly explanation: string
}

export interface ReferenceSolution {
  readonly sql: string
  readonly clauses: readonly ReferenceClause[]
}

const renderClause = (question: SqlQuestion, clause: ClausePattern): string => {
  const tokens = new Map(question.tokens.map((token) => [token.id, token]))
  const rendered: SqlFragment[] = []
  for (let index = 0; index < clause.tokenIds.length; index += 1) {
    const token = tokens.get(clause.tokenIds[index])
    if (!token) throw new Error(`Reference token missing in ${question.id}.`)
    let label = token.label
    for (const slot of token.slots ?? []) {
      const value = tokens.get(clause.tokenIds[++index])
      if (!value || !slot.accepts.includes(value.kind) || !label.includes('□')) {
        throw new Error(`Reference slot ${slot.id} is incomplete in ${question.id}.`)
      }
      label = label.replace('□', value.label)
    }
    if (label.includes('□')) throw new Error(`Reference slot remains unfilled in ${question.id}.`)
    rendered.push({ label, kind: token.kind })
  }

  // The original twelve lessons omit separator buttons between selected columns.
  return formatSqlClause(rendered, clause.kind === 'select')
}

/** Reference material only: this never fills a composer or grants completion. */
export const referenceSolution = (question: SqlQuestion, patternIndex = 0): ReferenceSolution => {
  const pattern = question.acceptedAnswers[patternIndex]
  if (!pattern?.length) throw new Error(`Reference pattern missing in ${question.id}.`)
  const clauses = pattern.map((clause) => {
    const explanation = question.explanations[clause.kind]
    if (!explanation) throw new Error(`Reference explanation missing in ${question.id}.`)
    return { kind: clause.kind, sql: renderClause(question, clause), explanation }
  })
  return { sql: `${clauses.map((clause) => clause.sql).join('\n')};`, clauses }
}
