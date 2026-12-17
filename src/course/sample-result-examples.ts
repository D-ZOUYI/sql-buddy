import type { ClauseKind, ClausePattern } from './types'

type SampleRow = readonly (string | number | null)[]

export type SampleDifference =
  | { readonly kind: 'extra'; readonly actual: SampleRow }
  | { readonly kind: 'missing'; readonly expected: SampleRow }
  | { readonly kind: 'changed'; readonly expected: SampleRow; readonly actual: SampleRow }

export interface SampleMistake {
  readonly clause: ClauseKind
  readonly before: readonly string[]
  readonly after: readonly string[]
  readonly explanation: string
  readonly differences: readonly SampleDifference[]
}

export interface SampleResultExample {
  readonly columns: readonly string[]
  readonly expected: readonly SampleRow[]
  readonly ordered?: boolean
  readonly mistakes: readonly SampleMistake[]
}

export const sampleResultExamples: Readonly<Record<string, SampleResultExample | undefined>> = {
  'report-2': {
    columns: ['payment_id'],
    expected: [['P1'], ['P2']],
    mistakes: [
      {
        clause: 'where', before: ['less'], after: ['at-most'],
        explanation: '上界用了 <=，把 2 月 1 日零点的付款 P3 也算进了一月。用 < 才能排除这笔付款。',
        differences: [{ kind: 'extra', actual: ['P3'] }],
      },
      {
        clause: 'where', before: ['at-least'], after: ['greater'],
        explanation: '下界用了 >，漏掉了恰好在 1 月 1 日零点的付款 P1。用 >= 才能保留这笔付款。',
        differences: [{ kind: 'missing', expected: ['P1'] }],
      },
    ],
  },
  'join-2': {
    columns: ['部门', '员工人数'],
    expected: [['研发', 2], ['设计', 1], ['法务', 0]],
    mistakes: [
      {
        clause: 'join', before: ['left-join-keyword'], after: ['join-keyword'],
        explanation: '用 JOIN 时，两边匹配成功的记录才会留下。法务没有员工，整行就被漏掉了。',
        differences: [{ kind: 'missing', expected: ['法务', 0] }],
      },
      {
        clause: 'select', before: ['count-employees-slot', 'employees-id'], after: ['count-star-slot'],
        explanation: 'LEFT JOIN 为法务保留了一条空匹配行。COUNT(*) 把这行算成 1 人，COUNT(employees.id) 会跳过空员工编号，得到 0 人。',
        differences: [{ kind: 'changed', expected: ['法务', 0], actual: ['法务', 1] }],
      },
    ],
  },
  'window-2': {
    columns: ['student_id', '名次'],
    expected: [[2, 1], [3, 1], [1, 3], [4, 4]],
    ordered: true,
    mistakes: [
      {
        clause: 'select', before: ['rank', 'score'], after: ['dense-rank'],
        explanation: 'DENSE_RANK 在两人并列第一后接着排第二名。题目要求用 RANK 跳过第二名，所以下一位是第三名。',
        differences: [
          { kind: 'changed', expected: [1, 3], actual: [1, 2] },
          { kind: 'changed', expected: [4, 4], actual: [4, 3] },
        ],
      },
    ],
  },
}

export const sampleMistakePattern = (answer: readonly ClausePattern[], mistake: SampleMistake): ClausePattern[] | null => {
  for (const [clauseIndex, clause] of answer.entries()) {
    if (clause.kind !== mistake.clause) continue
    const start = clause.tokenIds.findIndex((_, index) => mistake.before.every((id, offset) => clause.tokenIds[index + offset] === id))
    if (start === -1) continue
    const tokenIds = [...clause.tokenIds.slice(0, start), ...mistake.after, ...clause.tokenIds.slice(start + mistake.before.length)]
    return [...answer.slice(0, clauseIndex), { ...clause, tokenIds }, ...answer.slice(clauseIndex + 1)]
  }
  return null
}
