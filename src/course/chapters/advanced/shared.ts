import type { SqlTokenDefinition } from '../../types'

export const practiceUrl = 'https://www.nowcoder.com/exam/oj?page=1&tab=SQL%E7%AF%87&topicId=240'

export const query = {
  select: { id: 'select', label: 'SELECT', kind: 'keyword', startsClause: 'select' },
  from: { id: 'from', label: 'FROM', kind: 'keyword', startsClause: 'from' },
  where: { id: 'where', label: 'WHERE', kind: 'keyword', startsClause: 'where' },
  join: { id: 'join', label: 'JOIN', kind: 'keyword', startsClause: 'join' },
  leftJoin: { id: 'left-join', label: 'LEFT JOIN', kind: 'keyword', startsClause: 'join' },
  on: { id: 'on', label: 'ON', kind: 'keyword' },
  groupBy: { id: 'group-by', label: 'GROUP BY', kind: 'keyword', startsClause: 'groupBy' },
  having: { id: 'having', label: 'HAVING', kind: 'keyword', startsClause: 'having' },
  orderBy: { id: 'order-by', label: 'ORDER BY', kind: 'keyword', startsClause: 'orderBy' },
  limit: { id: 'limit', label: 'LIMIT', kind: 'keyword', startsClause: 'limit' },
  comma: { id: 'comma', label: ',', kind: 'operator' },
  equals: { id: 'equals', label: '=', kind: 'operator' },
  and: { id: 'and', label: 'AND', kind: 'keyword' },
} satisfies Record<string, SqlTokenDefinition>

export const field = (id: string, label: string, distractor = false): SqlTokenDefinition => ({ id, label, kind: 'field', distractor })
export const operator = (id: string, label: string, distractor = false): SqlTokenDefinition => ({ id, label, kind: 'operator', distractor })
export const literal = (id: string, label: string, distractor = false): SqlTokenDefinition => ({ id, label, kind: 'literal', distractor })
