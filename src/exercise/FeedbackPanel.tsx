import type { ValidationResult } from '../validation/validate-answer'

const statusIcon = { correct: '✓', missing: '＋', extra: '!', token: '!', order: '↔' } as const

export const FeedbackPanel = ({ result }: { readonly result: ValidationResult | null }) => {
  if (!result) return <section aria-live="polite" aria-label="答案反馈"><p>搭好查询后，检查答案。</p></section>
  return <section aria-live="polite" aria-label="答案反馈" className="feedback-panel">
    <h2>{result.correct ? '查询正确' : '继续调整查询'}</h2>
    <ul>{result.clauses.map((clause, index) => <li key={`${clause.kind}-${index}`} data-clause-status={clause.status}><span aria-hidden="true">{statusIcon[clause.status]}</span> {clause.message}</li>)}</ul>
  </section>
}
