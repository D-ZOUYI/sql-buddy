import type { Ref } from 'react'
import { compareSampleResults } from './compare-sample-results'
import type { SampleQueryRows, SampleQueryState } from './sample-query'

interface FeedbackPanelProps {
  readonly correct: boolean
  readonly queryResult: SampleQueryState | null
  readonly ref?: Ref<HTMLElement>
}

const ResultTable = ({ title, result, showRowCount = false }: {
  readonly title: string
  readonly result: SampleQueryRows
  readonly showRowCount?: boolean
}) => {
  const rowCount = result.rows.length
  return <section className="feedback-panel__table" aria-label={title}>
    <div className="schema-scroll" role="region" aria-label={`${title}，可横向滚动`} tabIndex={0}>
      <table>
        <caption>{title}</caption>
        <thead><tr>{result.columns.map((column, index) => <th scope="col" key={index}>{column}</th>)}</tr></thead>
        <tbody>{result.rows.map((row, index) => <tr key={index}>
          {row.map((cell, cellIndex) => <td key={cellIndex}>{cell ?? 'NULL'}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
    {(showRowCount || rowCount === 0 || result.truncated) && <p>{result.truncated ? `显示前 ${rowCount} 行` : `${rowCount} 行`}</p>}
  </section>
}

const QueryTables = ({ result, correct }: {
  readonly result: Extract<SampleQueryState, { kind: 'rows' }>
  readonly correct: boolean
}) => {
  const { actual, expected, ordered } = result
  const comparison = expected ? compareSampleResults(actual, expected, ordered) : null
  if (expected && comparison !== 'matched') return <>
    {comparison === 'different' && <h2 className="feedback-panel__incorrect">查询结果不正确</h2>}
    <div className="feedback-panel__comparison">
      <ResultTable title="实际运行结果" result={actual} />
      <ResultTable title="预期运行结果" result={expected} />
    </div>
  </>

  return <>
    <h2>{correct ? '查询正确' : '实际运行结果'}</h2>
    {!expected && <p>暂时无法生成预期运行结果。</p>}
    <ResultTable title="实际运行结果" result={actual} showRowCount />
  </>
}

export const FeedbackPanel = ({ correct, queryResult, ref }: FeedbackPanelProps) => {
  if (!queryResult) return <section aria-live="polite" aria-label="答案反馈" className="visually-hidden" />
  return <section ref={ref} tabIndex={-1} aria-label="答案反馈" aria-live="polite" className="feedback-panel">
    {queryResult.kind === 'rows' ? <QueryTables result={queryResult} correct={correct} />
      : <section aria-label="实际运行结果">
        <h2>实际运行结果</h2>
        {queryResult.kind === 'running'
          ? <p>正在运行当前查询…</p>
          : <p className="feedback-panel__error">{queryResult.message}</p>}
      </section>}
  </section>
}
