import { useState } from 'react'
import type { SqlQuestion, SqlTokenDefinition } from '../course'
import { nextIncompleteQuestion } from '../course/selectors'
import { addToken, emptyAnswer, fillSemanticSlot, movePlacement, removePlacement } from '../composer/composer'
import { validateAnswer, type ValidationResult } from '../validation/validate-answer'
import { formatRoute } from '../app/hash-route'
import { useProgress } from '../progress/ProgressProvider'
import { ClauseBoard, type SlotSelection } from '../exercise/ClauseBoard'
import { FeedbackPanel } from '../exercise/FeedbackPanel'
import { TokenBank } from '../exercise/TokenBank'
import { DatabaseBuddy } from '../ui/DatabaseBuddy'

export type ExercisePhase = 'building' | 'incorrect' | 'correct'

export interface ExercisePageProps {
  readonly question?: SqlQuestion
  readonly chapterId: string
  readonly questionId?: string
}

const hasUsableConfiguration = (question: SqlQuestion | undefined): question is SqlQuestion => {
  if (!question || question.tokens.length === 0 || question.acceptedAnswers.length === 0 || question.hints.length === 0) return false
  const tokens = new Map(question.tokens.map((token) => [token.id, token]))
  if (tokens.size !== question.tokens.length) return false
  return question.acceptedAnswers.every((pattern) => pattern.length > 0 && pattern.every((clause) => {
    const first = tokens.get(clause.tokenIds[0])
    return clause.tokenIds.length > 0 && first?.startsClause === clause.kind && clause.tokenIds.every((id) => tokens.has(id))
  }))
}

export const ExercisePage = ({ question, chapterId, questionId }: ExercisePageProps) => {
  const { state, actions } = useProgress()
  const [answer, setAnswer] = useState(emptyAnswer)
  const [phase, setPhase] = useState<ExercisePhase>('building')
  const [feedback, setFeedback] = useState<ValidationResult | null>(null)
  const [hintCount, setHintCount] = useState(0)
  const [selectedSlot, setSelectedSlot] = useState<SlotSelection | null>(null)
  const [submissionXp, setSubmissionXp] = useState<number | null>(null)
  const diagnosticQuestionId = question?.id ?? questionId ?? '未知'
  if (!hasUsableConfiguration(question)) return <section data-page="exercise-error"><h1>练习配置无法加载</h1><p>题目 ID：{diagnosticQuestionId}</p><a href="#/learn">返回学习路径</a></section>

  const frozen = phase === 'correct'
  const add = (token: SqlTokenDefinition) => {
    if (frozen) return
    if (selectedSlot) {
      const filled = fillSemanticSlot(answer, selectedSlot.placementId, selectedSlot.slotId, token)
      if (filled.accepted) setAnswer(filled.answer)
      return
    }
    setAnswer(addToken(answer, token))
  }
  const submit = () => {
    if (frozen) return
    const result = validateAnswer(answer, question)
    const previous = state.questions[question.id]
    actions.submit(question.id, result.correct)
    setFeedback(result)
    if (result.correct) setSubmissionXp(previous?.completed ? 0 : (previous?.attempts ?? 0) === 0 ? 15 : 10)
    setPhase(result.correct ? 'correct' : 'incorrect')
  }
  const revealHint = () => {
    if (frozen || hintCount >= question.hints.length) return
    actions.hint(question.id)
    setHintCount((current) => current + 1)
  }
  const next = nextIncompleteQuestion(state)
  const nextHref = next ? formatRoute({ kind: 'exercise', chapterId: next.chapter.id, questionId: next.question.id }) : formatRoute({ kind: 'challenge', chapterId })
  const earnedXp = submissionXp ?? 0
  return <main className="exercise-shell" data-page="exercise" data-phase={phase}>
    <header><a href="#/learn">退出练习</a><p>练习进度：{state.questions[question.id]?.attempts ?? 0} 次检查</p></header>
    <section className="question-panel"><p>QUERY PIPELINE</p><h1>{question.title}</h1><p>{question.prompt}</p><p>目标：{question.objective}</p>
      <h2>数据表</h2>{question.schema.map((table) => <table key={table.name}><caption>{table.name}</caption><thead><tr>{table.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead><tbody>{table.sampleRows.map((row, index) => <tr key={index}>{row.map((value, cell) => <td key={cell}>{value}</td>)}</tr>)}</tbody></table>)}</section>
    <ClauseBoard answer={answer} disabled={frozen} feedback={feedback} selectedSlot={selectedSlot} onSelectSlot={(slot) => setSelectedSlot({ placementId: slot.semanticPlacementId, slotId: slot.slot.id, accepts: slot.slot.accepts })} onMove={(id, direction) => !frozen && setAnswer(movePlacement(answer, id, direction))} onRemove={(id) => { if (!frozen) { setAnswer(removePlacement(answer, id)); if (selectedSlot?.placementId === id) setSelectedSlot(null) } }} />
    {selectedSlot && !frozen && <button type="button" onClick={() => setSelectedSlot(null)}>取消填充槽位</button>}
    <TokenBank tokens={question.tokens} disabled={frozen} acceptedKinds={selectedSlot?.accepts ?? null} onAdd={add} />
    <section className="exercise-actions"><button type="button" disabled={frozen || hintCount >= question.hints.length} onClick={revealHint}>提示</button>{hintCount > 0 && <ol>{question.hints.slice(0, hintCount).map((hint, index) => <li key={index}>{hint}</li>)}</ol>}<button type="button" disabled={frozen} onClick={submit}>检查答案</button></section>
    <FeedbackPanel result={feedback} />
    {phase === 'correct' && <section role="status"><DatabaseBuddy /><p>完成！本次获得 {earnedXp} XP。</p><a href={nextHref}>下一步</a></section>}
  </main>
}
