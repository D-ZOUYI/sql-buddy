import type { Ref } from 'react'
import { clauseName, type ValidationResult } from '../validation/validate-answer'
import { AppIcon } from '../ui/AppIcon'

interface FeedbackPanelProps {
  readonly result: ValidationResult | null
  readonly ref?: Ref<HTMLElement>
  readonly onLocate: (clause: ValidationResult['clauses'][number]) => void
}

export const FeedbackPanel = ({ result, ref, onLocate }: FeedbackPanelProps) => {
  if (!result) return <section aria-live="polite" aria-label="答案反馈" className="visually-hidden" />
  return <section ref={ref} tabIndex={-1} aria-label="答案反馈" className="feedback-panel">
    <h2>{result.correct ? '查询正确' : '继续调整查询'}</h2>
    <ul>{result.clauses.map((clause, index) => <li key={`${clause.kind}-${index}`} data-clause-status={clause.status}>
      <AppIcon name={clause.status === 'correct' ? 'check' : 'error'} />{' '}{clause.message}
      {clause.status !== 'correct' && <button className="feedback-panel__jump" type="button" onClick={() => onLocate(clause)}>
        {clause.actualGroupIndex === undefined ? `前往 ${clauseName[clause.kind]} 令牌` : `定位 ${clauseName[clause.kind]} 子句`}
      </button>}
    </li>)}</ul>
  </section>
}
