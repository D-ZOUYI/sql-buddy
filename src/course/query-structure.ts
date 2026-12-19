import type { ClauseKind, ClausePattern, SqlTokenDefinition } from './types'

export const queryStructure = {
  with: { id: 'with', label: 'WITH', kind: 'keyword', startsClause: 'with' },
  subqueryStart: { id: 'subquery-start', label: '(', kind: 'keyword', startsClause: 'subqueryStart' },
  subqueryEnd: { id: 'subquery-end', label: ')', kind: 'keyword', startsClause: 'subqueryEnd' },
} satisfies Record<string, SqlTokenDefinition>

export const subqueryPattern = (body: readonly ClausePattern[], ...suffix: string[]): ClausePattern[] => [
  { kind: 'subqueryStart', tokenIds: [queryStructure.subqueryStart.id] },
  ...body,
  { kind: 'subqueryEnd', tokenIds: [queryStructure.subqueryEnd.id, ...suffix] },
]

export const subqueryControlLabel = (kind: ClauseKind | undefined): string | undefined => {
  if (kind === 'subqueryStart') return '开始子查询'
  if (kind === 'subqueryEnd') return '结束子查询'
  return undefined
}

export const queryDepths = (kinds: readonly (ClauseKind | 'ungrouped')[]): number[] => {
  let depth = 0
  return kinds.map((kind) => {
    if (kind === 'subqueryEnd') depth = Math.max(0, depth - 1)
    const current = depth
    if (kind === 'subqueryStart') depth += 1
    return current
  })
}
