import type { TokenKind } from './types'

export interface SqlFragment {
  readonly label: string
  readonly kind: TokenKind
}

const isSelectExpression = (token: SqlFragment): boolean => ['field', 'semantic', 'literal'].includes(token.kind)

export const formatSqlClause = (tokens: readonly SqlFragment[], implicitSelectCommas = false): string => {
  const labels: string[] = []
  let previousSelectExpression = false
  for (const token of tokens) {
    const selectExpression = implicitSelectCommas && isSelectExpression(token)
    if (selectExpression && previousSelectExpression) labels.push(',')
    labels.push(token.label)
    previousSelectExpression = selectExpression
  }

  return labels.reduce((line, label) => {
    if (label === ',' || label === ')') return `${line.trimEnd()}${label}`
    return `${line}${line && !line.endsWith('(') ? ' ' : ''}${label}`
  }, '')
}
