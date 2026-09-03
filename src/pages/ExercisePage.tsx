import { useMemo, useRef, useState } from 'react'
import { validateCourse, type CourseDefinition, type SqlQuestion, type SqlTokenDefinition } from '../course'
import { nextIncompleteQuestion } from '../course/selectors'
import { addToken, emptyAnswer, fillSemanticSlot, movePlacement, removePlacement } from '../composer/composer'
import { validateAnswer, type ValidationResult } from '../validation/validate-answer'
import { formatRoute } from '../app/hash-route'
import { useProgress } from '../progress/ProgressProvider'
import { ClauseBoard, type SlotSelection } from '../exercise/ClauseBoard'
import { FeedbackPanel } from '../exercise/FeedbackPanel'
import { TokenBank } from '../exercise/TokenBank'
import { DatabaseBuddy } from '../ui/DatabaseBuddy'
import { shuffleWithSeed } from '../exercise/challenge'

export type ExercisePhase = 'building' | 'incorrect' | 'correct'

export interface ExercisePageProps {
  readonly question?: SqlQuestion
  readonly chapterId: string
  readonly questionId?: string
  readonly mode?: 'lesson' | 'challenge'
  /** Injected by the route/test boundary; consumed once per mounted challenge attempt. */
  readonly challengeSeed?: string | number
}

export const ExercisePage = ({ question, chapterId, questionId, mode = 'lesson', challengeSeed = 0 }: ExercisePageProps) => {
  const { state, actions, persistent, persistencePending } = useProgress()
  const [answer, setAnswer] = useState(emptyAnswer)
  const [phase, setPhase] = useState<ExercisePhase>('building')
  const [feedback, setFeedback] = useState<ValidationResult | null>(null)
  const [hintCount, setHintCount] = useState(0)
  const [selectedSlot, setSelectedSlot] = useState<SlotSelection | null>(null)
  const [submissionXp, setSubmissionXp] = useState<number | null>(null)
  const challengeCompletionSent = useRef(false)
  const diagnosticQuestionId = question?.id ?? questionId ?? '未知'
  const configurationErrors = useMemo(() => {
    if (!question) return ['Missing question']
    const singleQuestionCourse: CourseDefinition = {
      version: 1,
      chapters: [{ id: chapterId, title: 'Exercise validation', accent: '#000000', questions: [question] }],
    }
    return validateCourse(singleQuestionCourse)
  }, [chapterId, question])
  if (!question || configurationErrors.length > 0) return <section data-page="exercise-error"><h1>练习配置无法加载</h1><p>题目 ID：{diagnosticQuestionId}</p><a href="#/learn">返回学习路径</a></section>

  const challenge = mode === 'challenge'
  // State initialization deliberately makes the order stable across feedback and slot-selection rerenders.
  const [challengeTokens] = useState(() => challenge ? shuffleWithSeed(question.tokens, challengeSeed) : null)
  const visibleTokens = challengeTokens ?? question.tokens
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
    if (challenge) {
      setFeedback(result)
      setPhase(result.correct ? 'correct' : 'incorrect')
      if (result.correct && !challengeCompletionSent.current) {
        challengeCompletionSent.current = true
        actions.completeChallenge(chapterId)
      }
      return
    }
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
  const challengeCompleted = state.challenges[chapterId]?.completed === true
  const challengeHandoffReady = challengeCompleted && !persistencePending
  return <section className="exercise-shell" data-page="exercise" data-mode={mode} data-phase={phase}>
    <header className="exercise-shell__header"><a href="#/learn">退出练习</a>{challenge ? <p>章节挑战：完成后解锁下一章。</p> : <p>练习进度：{state.questions[question.id]?.attempts ?? 0} 次检查</p>}</header>
    <div className="exercise-shell__workspace"><section className="question-panel"><p className="page-kicker">QUERY PIPELINE</p><h1>{challenge ? `章节挑战：${question.title.replace(/^章节挑战：/, '')}` : question.title}</h1><p>{question.prompt}</p><p>目标：{question.objective}</p>
      <h2>数据表</h2>{question.schema.map((table) => <div className="schema-scroll" role="region" aria-label={`${table.name} 数据表，可横向滚动`} key={table.name}><table><caption>{table.name}</caption><thead><tr>{table.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead><tbody>{table.sampleRows.map((row, index) => <tr key={index}>{row.map((value, cell) => <td key={cell}>{value}</td>)}</tr>)}</tbody></table></div>)}</section>
    <div className="exercise-shell__composer"><ClauseBoard answer={answer} disabled={frozen} feedback={feedback} selectedSlot={selectedSlot} onSelectSlot={(slot) => setSelectedSlot({ placementId: slot.semanticPlacementId, slotId: slot.slot.id, accepts: slot.slot.accepts })} onMove={(id, direction) => !frozen && setAnswer(movePlacement(answer, id, direction))} onRemove={(id) => { if (!frozen) { setAnswer(removePlacement(answer, id)); if (selectedSlot?.placementId === id) setSelectedSlot(null) } }} />
    {selectedSlot && !frozen && <button className="slot-cancel" type="button" onClick={() => setSelectedSlot(null)}>取消填充槽位</button>}
    <TokenBank tokens={visibleTokens} mode={mode} disabled={frozen} acceptedKinds={selectedSlot?.accepts ?? null} onAdd={add} /></div></div>
    <section className="exercise-actions">{!challenge && <><button type="button" disabled={frozen || hintCount >= question.hints.length} onClick={revealHint}>提示</button>{hintCount > 0 && <ol>{question.hints.slice(0, hintCount).map((hint, index) => <li key={index}>{hint}</li>)}</ol>}</>}<button className="exercise-actions__check" type="button" disabled={frozen} onClick={submit}>检查答案</button></section>
    <FeedbackPanel result={feedback} />
    {phase === 'correct' && (challenge
      ? <section role="status" aria-live="polite"><DatabaseBuddy /><p>章节挑战完成！本次获得 0 XP。</p>{challengeHandoffReady && <>
        {!persistent && <p>站内进度未保存，但你仍可继续手写练习。可复制地址：<code>{question.externalPracticeUrl}</code></p>}
        <a className="pressable-button" data-tone="mint" href={question.externalPracticeUrl} target="_blank" rel="noreferrer">去牛客手写同类题</a>
      </>}<a className="pressable-button" data-tone="secondary" href="#/learn">返回学习路径</a></section>
      : <section role="status"><DatabaseBuddy /><p>完成！本次获得 {earnedXp} XP。</p><a className="pressable-button" data-tone="mint" href={nextHref}>下一步</a></section>)}
  </section>
}
