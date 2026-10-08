import { useEffect, useId, useMemo, useState } from 'react'
import type { SqlQuestion } from '../course'
import { buildQueryDemo } from '../course/query-demo/build-query-demo'
import type { DemoTable } from '../course/query-demo/types'
import { AppIcon } from '../ui/AppIcon'
import { PressableButton } from '../ui/PressableButton'

interface QueryDemoProps {
  readonly question: SqlQuestion
  readonly unlocked: boolean
}

const DemoDataTable = ({ table }: { readonly table: DemoTable }) => {
  const notes = table.rows.some(row => row.note !== undefined)
  return <div className="query-demo__table">
    <div className="query-demo__scroll" role="region" aria-label={`${table.label}，可横向滚动`} tabIndex={0}>
      <table>
        <caption>{table.label}</caption>
        <thead><tr>{table.columns.map(column => <th scope="col" key={column}>{column}</th>)}{notes && <th scope="col">处理说明</th>}</tr></thead>
        <tbody>{table.rows.length === 0
          ? <tr><td colSpan={table.columns.length + Number(notes)} className="query-demo__empty">没有结果行</td></tr>
          : table.rows.map((row, index) => <tr key={index} data-row-kind={row.kind}>
            {row.cells.map((cell, column) => <td key={column}>{cell}</td>)}
            {notes && <td><span className="query-demo__decision" data-kind={row.kind}>
              {row.kind && <AppIcon name={row.kind === 'removed' ? 'remove' : 'check'} />}{row.note ?? '—'}
            </span></td>}
          </tr>)}</tbody>
      </table>
    </div>
    <p className="query-demo__row-count"><span className="query-demo__scroll-hint"><AppIcon name="arrow-right" />宽表可左右滑动</span><span>{table.rows.length} 行</span></p>
  </div>
}

export const QueryDemo = ({ question, unlocked }: QueryDemoProps) => {
  const result = useMemo(() => buildQueryDemo(question), [question])
  const [expanded, setExpanded] = useState(false)
  const [stepIndex, setStepIndex] = useState(0)
  const id = useId()
  useEffect(() => {
    if (!unlocked) { setExpanded(false); setStepIndex(0) }
  }, [unlocked])
  if (result.kind === 'unsupported') return null
  if (!unlocked) return <section className="query-demo query-demo--locked" aria-label="查询过程演示">
    <AppIcon name="lock" /><div><h2>查询过程演示</h2><p>答对并保存后解锁查询演示</p></div>
  </section>
  if (result.kind === 'unavailable') return <section className="query-demo query-demo--unavailable" aria-label="查询过程演示">
    <h2>查询过程演示</h2><p>演示暂时不可用，你仍可继续拼题和提交答案。</p>
  </section>

  const demo = result.demo
  const current = demo.steps[stepIndex]
  const toggle = () => { setStepIndex(0); setExpanded(value => !value) }
  return <section className="query-demo" aria-labelledby={`${id}-title`}>
    <header className="query-demo__header">
      <div><p className="query-demo__eyebrow"><AppIcon name="learn" />示例数据演示</p><h2 id={`${id}-title`}>查询过程演示</h2><p>看一看数据怎样变成查询结果。</p></div>
      <PressableButton icon="review" aria-expanded={expanded} aria-controls={`${id}-steps`} onClick={toggle}>{expanded ? '收起查询过程' : '查看查询过程'}</PressableButton>
    </header>
    {expanded && <div className="query-demo__body" id={`${id}-steps`}>
      <ol className="query-demo__steps" aria-label="查询逻辑步骤">{demo.steps.map((step, index) => <li key={index} aria-current={index === stepIndex ? 'step' : undefined} data-state={index === stepIndex ? 'current' : index < stepIndex ? 'past' : 'future'}>
        <span className="query-demo__step-number" aria-hidden="true">{index + 1}</span><span>{step.clause}</span>
      </li>)}</ol>
      <p className="query-demo__position" role="status" aria-live="polite" aria-atomic="true">第 {stepIndex + 1} / {demo.steps.length} 步 · {current.title}</p>
      <div className="query-demo__stage" key={stepIndex}>
        <h3>{current.title}</h3><p className="query-demo__description">{current.description}</p>
        <div className="query-demo__tables">{current.tables.length === 0
          ? <p className="query-demo__empty">示例数据中没有可分组的记录。</p>
          : current.tables.map((table, index) => <DemoDataTable table={table} key={`${table.label}-${index}`} />)}</div>
      </div>
      <div className="query-demo__controls">
        <PressableButton icon="arrow-left" disabled={stepIndex === 0} onClick={() => setStepIndex(value => Math.max(0, value - 1))}>上一步</PressableButton>
        <PressableButton tone="primary" icon="arrow-right" disabled={stepIndex === demo.steps.length - 1} onClick={() => setStepIndex(value => Math.min(demo.steps.length - 1, value + 1))}>下一步</PressableButton>
        <PressableButton icon="reset" onClick={() => setStepIndex(0)}>重新演示</PressableButton>
      </div>
      <p className="query-demo__note">这是本题预置示例数据的逻辑处理过程，不是 SQL 书写顺序或数据库执行计划。没有 ORDER BY 时，结果行顺序不作保证；这里的排列仅用于演示。</p>
    </div>}
  </section>
}
