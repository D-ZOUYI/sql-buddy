import type { ClauseKind, ClausePattern, SqlQuestion, TokenKind } from './types'

export interface ReferenceClause {
  readonly kind: ClauseKind
  readonly sql: string
  readonly explanation: string
}

export interface ReferenceSolution {
  readonly sql: string
  readonly clauses: readonly ReferenceClause[]
}

interface RenderedToken { readonly label: string; readonly kind: TokenKind }

const renderClause = (question: SqlQuestion, clause: ClausePattern): string => {
  const tokens = new Map(question.tokens.map((token) => [token.id, token]))
  const rendered: RenderedToken[] = []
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

  const labels: string[] = []
  let previousSelectExpression = false
  for (const token of rendered) {
    const selectExpression = clause.kind === 'select' && ['field', 'semantic', 'literal'].includes(token.kind)
    // The original twelve lessons omit separator buttons between selected columns.
    // Publish valid SQL without changing their established accepted word-block patterns.
    if (selectExpression && previousSelectExpression) labels.push(',')
    labels.push(token.label)
    previousSelectExpression = selectExpression
  }

  return labels.reduce((line, label) => {
    if (label === ',' || label === ')') return `${line.trimEnd()}${label}`
    return `${line}${line && !line.endsWith('(') ? ' ' : ''}${label}`
  }, '')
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
