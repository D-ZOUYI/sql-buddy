import type { ValidationResult } from '../validation/validate-answer'
import { AppIcon } from '../ui/AppIcon'

export const FeedbackPanel = ({ result }: { readonly result: ValidationResult | null }) => {
  if (!result) return <section aria-live="polite" aria-label="答案反馈"><p>搭好查询后，检查答案。</p></section>
  return <section aria-live="polite" aria-label="答案反馈" className="feedback-panel">
    <h2>{result.correct ? '查询正确' : '继续调整查询'}</h2>
    <ul>{result.clauses.map((clause, index) => <li key={`${clause.kind}-${index}`} data-clause-status={clause.status}><AppIcon name={clause.status === 'correct' ? 'check' : 'error'} />{' '}{clause.message}</li>)}</ul>
  </section>
}
