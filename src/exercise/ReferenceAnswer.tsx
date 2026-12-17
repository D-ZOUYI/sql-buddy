import { useEffect, useId, useRef, useState } from 'react'
import { trapDialogFocus, useBodyScrollLock } from '../admin/dialog-focus'
import type { ClauseKind, SqlQuestion } from '../course'
import { referenceSolution, type ReferenceSolution } from '../course/reference-solution'
import { progressErrorMessage } from '../progress/error-message'
import { PressableButton } from '../ui/PressableButton'

const clauseNames: Record<ClauseKind, string> = {
  select: 'SELECT', from: 'FROM', join: 'JOIN', where: 'WHERE', groupBy: 'GROUP BY', having: 'HAVING', orderBy: 'ORDER BY', limit: 'LIMIT',
}

interface ReferenceAnswerProps {
  readonly question: SqlQuestion
  readonly completed: boolean
  readonly readOnly: boolean
  readonly busy: boolean
  readonly onReveal: () => Promise<boolean>
}

export const ReferenceAnswer = ({ question, completed, readOnly, busy, onReveal }: ReferenceAnswerProps) => {
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [solution, setSolution] = useState<ReferenceSolution | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const cancelRef = useRef<HTMLButtonElement | null>(null)
  const dialogRef = useRef<HTMLElement | null>(null)
  const titleRef = useRef<HTMLHeadingElement | null>(null)
  const id = useId()
  const disabled = busy || saving || (readOnly && !completed)
  useBodyScrollLock(confirming)

  const cancel = () => { setConfirming(false); setError(null); triggerRef.current?.focus() }
  const reveal = async () => {
    if (disabled) return
    setSaving(true)
    setError(null)
    try {
      const material = referenceSolution(question)
      if (!await onReveal()) {
        setError('暂时无法保存复习记录，请检查网络和系统日期后重试。')
        return
      }
      setSolution(material)
      setConfirming(false)
      setExpanded(true)
    } catch (cause) {
      setError(progressErrorMessage(cause))
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!confirming) return
    if (saving) dialogRef.current?.focus()
    else cancelRef.current?.focus()
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !saving) cancel() }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [confirming, saving])

  useEffect(() => { if (expanded) titleRef.current?.focus() }, [expanded])

  const toggle = () => {
    if (disabled) return
    if (expanded) setExpanded(false)
    else if (solution) setExpanded(true)
    else if (completed) void reveal()
    else { setError(null); setConfirming(true) }
  }

  return <section className="reference-answer-control" aria-label="参考答案帮助">
    <PressableButton ref={triggerRef} icon="review" disabled={disabled} aria-expanded={expanded} aria-controls={`${id}-solution`} onClick={toggle}>{saving ? '正在保存…' : expanded ? '收起答案' : '查看答案'}</PressableButton>
    <p className="reference-answer-control__note">{completed ? '已完成题目可查看解析，不改变进度和积分。' : '先尝试提示；查看答案后仍需自己拼接并提交。'}</p>
    {!confirming && error !== null && <p role="alert">{error}</p>}
    {confirming && <div className="modal-backdrop" role="presentation"><section ref={dialogRef} tabIndex={-1} className="reset-dialog reference-answer-dialog" role="dialog" aria-modal="true" aria-labelledby={`${id}-confirm-title`} aria-describedby={`${id}-confirm-description`} onKeyDown={(event) => trapDialogFocus(event, dialogRef.current)}>
      <h2 id={`${id}-confirm-title`}>查看参考答案？</h2>
      <p id={`${id}-confirm-description`}>这道题会加入错题本，方便再次练习。查看答案不会自动填入 SQL、完成题目或获得 XP 和宝石，你仍需自己拼接并提交。</p>
      {error !== null && <p role="alert">{error}</p>}
      <div className="reset-dialog__actions"><PressableButton ref={cancelRef} disabled={saving} onClick={cancel}>继续自己尝试</PressableButton><PressableButton tone="primary" disabled={disabled} onClick={() => void reveal()}>{saving ? '正在保存…' : '确认查看答案'}</PressableButton></div>
    </section></div>}
    {expanded && solution && <section id={`${id}-solution`} className="reference-answer" aria-labelledby={`${id}-solution-title`}>
      <header className="reference-answer__header"><p className="page-kicker">QUERY EXPLAINED</p><h2 ref={titleRef} tabIndex={-1} id={`${id}-solution-title`}>参考答案</h2><p>下面是一种正确写法，也可能存在其他可接受写法。读懂后，收起答案自己再拼一次。</p></header>
      <pre className="reference-answer__sql" aria-label="参考 SQL" tabIndex={0}><code>{solution.sql}</code></pre>
      <ol className="reference-answer__steps">{solution.clauses.map((clause, index) => <li key={`${clause.kind}-${index}`}><h3>{clauseNames[clause.kind]} 子句</h3><p>{clause.explanation}</p></li>)}</ol>
    </section>}
  </section>
}
