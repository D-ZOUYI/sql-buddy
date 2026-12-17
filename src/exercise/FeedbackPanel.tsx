import type { Ref } from 'react'
import { clauseName, type ValidationResult } from '../validation/validate-answer'
import { AppIcon } from '../ui/AppIcon'
import type { SampleResultFeedback } from './sample-result-feedback'
import type { SampleQueryState } from './sample-query'

interface FeedbackPanelProps {
  readonly result: ValidationResult | null
  readonly queryResult: SampleQueryState | null
  readonly sampleResult?: SampleResultFeedback
  readonly ref?: Ref<HTMLElement>
  readonly onLocate: (clause: ValidationResult['clauses'][number]) => void
}

interface ResultTableRow {
  readonly cells: readonly (string | number | null)[]
  readonly note?: string
  readonly kind?: 'extra' | 'missing' | 'changed' | 'expected'
}

const ResultTable = ({ title, columns, rows, showNotes = false }: {
  readonly title: string
  readonly columns: readonly string[]
  readonly rows: readonly ResultTableRow[]
  readonly showNotes?: boolean
}) => <div className="schema-scroll" role="region" aria-label={`${title}，可横向滚动`} tabIndex={0}>
  <table>
    <caption>{title}</caption>
    <thead><tr>{columns.map((column, index) => <th scope="col" key={index}>{column}</th>)}{showNotes && <th scope="col">差异</th>}</tr></thead>
    <tbody>{rows.map(({ cells, note, kind }, index) => <tr key={index} data-result-difference={kind}>
      {cells.map((cell, cellIndex) => <td key={cellIndex}>{cell ?? 'NULL'}</td>)}
      {showNotes && <td className="feedback-panel__difference">{note}</td>}
    </tr>)}</tbody>
  </table>
</div>

const SampleResult = ({ example, mistake }: SampleResultFeedback) => {
  const differences = mistake?.differences.flatMap<ResultTableRow>((difference) => {
    switch (difference.kind) {
      case 'extra': return [{ cells: difference.actual, note: '多出这行', kind: 'extra' }]
      case 'missing': return [{ cells: difference.expected, note: '缺少这行', kind: 'missing' }]
      case 'changed': return [
        { cells: difference.actual, note: '本次的值', kind: 'changed' },
        { cells: difference.expected, note: '应有的值', kind: 'expected' },
      ]
    }
  })
  return <section className="feedback-panel__sample" aria-label="样例结果对照">
    <p>根据本题样例数据对照。{!example.ordered && '题目未要求排序，行序仅供参考。'}</p>
    <ResultTable title="预期结果" columns={example.columns} rows={example.expected.map((cells) => ({ cells }))} />
    {mistake && differences && <>
      <p>{mistake.explanation}</p>
      <ResultTable title="本次结果差异" columns={example.columns} rows={differences} showNotes />
    </>}
  </section>
}

const ActualResult = ({ result }: { readonly result: SampleQueryState }) => <section className="feedback-panel__sample" aria-label="实际运行结果" aria-live="polite">
  {result.kind === 'rows' ? <>
    <ResultTable title="实际运行结果" columns={result.columns} rows={result.rows.map((cells) => ({ cells }))} />
    <p>{result.truncated ? `显示前 ${result.rows.length} 行` : `${result.rows.length} 行`} · 本题样例数据</p>
  </> : <>
    <h3>实际运行结果</h3>
    <p>{result.kind === 'running' ? '正在运行当前查询…' : result.message}</p>
  </>}
</section>

export const FeedbackPanel = ({ result, queryResult, sampleResult, ref, onLocate }: FeedbackPanelProps) => {
  if (!result) return <section aria-live="polite" aria-label="答案反馈" className="visually-hidden" />
  return <section ref={ref} tabIndex={-1} aria-label="答案反馈" className="feedback-panel">
    <h2>{result.correct ? '查询正确' : '继续调整查询'}</h2>
    {queryResult && <ActualResult result={queryResult} />}
    <ul>{result.clauses.map((clause, index) => <li key={`${clause.kind}-${index}`} data-clause-status={clause.status}>
      <AppIcon name={clause.status === 'correct' ? 'check' : 'error'} />{' '}{clause.message}
      {clause.status !== 'correct' && <button className="feedback-panel__jump" type="button" onClick={() => onLocate(clause)}>
        {clause.actualGroupIndex === undefined ? `前往 ${clauseName[clause.kind]} 令牌` : `定位 ${clauseName[clause.kind]} 子句`}
      </button>}
    </li>)}</ul>
    {sampleResult && <SampleResult {...sampleResult} />}
  </section>
}
