import { useMemo, useState } from 'react'
import { validateCourse, type CourseDefinition, type SqlQuestion, type SqlTokenDefinition } from '../course'
import { nextIncompleteQuestion } from '../course/selectors'
import { addToken, emptyAnswer, fillSemanticSlot, movePlacement, removePlacement } from '../composer/composer'
import { validateAnswer, type ValidationResult } from '../validation/validate-answer'
import { formatRoute } from '../app/hash-route'
import { useProgress } from '../progress/ProgressProvider'
import { progressErrorMessage } from '../progress/error-message'
import { ClauseBoard, type SlotSelection } from '../exercise/ClauseBoard'
import { FeedbackPanel } from '../exercise/FeedbackPanel'
import { TokenBank } from '../exercise/TokenBank'
import { AppIcon } from '../ui/AppIcon'
import { DatabaseBuddy } from '../ui/DatabaseBuddy'
import { RewardCelebration } from '../ui/RewardCelebration'
import { shuffleWithSeed } from '../exercise/challenge'
import type { RewardReceipt } from '../progress/growth/types'
import { canViewReferenceAnswer } from '../course/difficulty'
import { ReferenceAnswer } from '../exercise/ReferenceAnswer'
import { DifficultyBadge } from '../ui/DifficultyBadge'
import { QueryDemo } from '../exercise/QueryDemo'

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
  const { state, actions, persistent, persistencePending, clockWarning, readOnly } = useProgress()
  const [answer, setAnswer] = useState(emptyAnswer)
  const [phase, setPhase] = useState<ExercisePhase>('building')
  const [feedback, setFeedback] = useState<ValidationResult | null>(null)
  const [hintCount, setHintCount] = useState(0)
  const [selectedSlot, setSelectedSlot] = useState<SlotSelection | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [receipt, setReceipt] = useState<RewardReceipt | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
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
  const frozen = phase === 'correct' || submitting || readOnly
  const add = (token: SqlTokenDefinition) => {
    if (frozen) return
    setSaveError(null)
    if (selectedSlot) {
      const filled = fillSemanticSlot(answer, selectedSlot.placementId, selectedSlot.slotId, token)
      if (filled.accepted) setAnswer(filled.answer)
      return
    }
    setAnswer(addToken(answer, token))
  }
  const submit = async () => {
    if (frozen) return
    setSaveError(null)
    const result = validateAnswer(answer, question)
    setFeedback(result)
    if (challenge && !result.correct) {
      setPhase('incorrect')
      return
    }
    setSubmitting(true)
    try {
      const action = challenge
        ? await actions.completeChallenge(chapterId)
        : await actions.submit(question.id, result.correct)
      if (!action.accepted) {
        setReceipt(null)
        setPhase('building')
        return
      }
      setReceipt(action.receipt)
      setPhase(result.correct ? 'correct' : 'incorrect')
    } catch (error) {
      setReceipt(null)
      setPhase('building')
      setSaveError(progressErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }
  const revealHint = async () => {
    if (frozen || hintCount >= question.hints.length) return
    setSaveError(null)
    setSubmitting(true)
    try {
      const result = await actions.hint(question.id)
      if (result.accepted) setHintCount((current) => current + 1)
    } catch (error) {
      setSaveError(progressErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }
  const next = nextIncompleteQuestion(state)
  const nextHref = next ? formatRoute({ kind: 'exercise', chapterId: next.chapter.id, questionId: next.question.id }) : formatRoute({ kind: 'challenge', chapterId })
  const rewardSummary = receipt && receipt.xp > 0
    ? `本次获得 ${receipt.xp} XP。`
    : '今日奖励已获得，本次不重复增加 XP。'
  const dailyRewardSummary = receipt && receipt.dailyGems > 0
    ? `今日学习奖励：+${receipt.dailyGems} 宝石。`
    : null
  const challengeHandoffReady = phase === 'correct' && !submitting && !persistencePending
  return <section className="exercise-shell" data-page="exercise" data-mode={mode} data-phase={phase}>
    <header className="exercise-shell__header"><a href="#/learn"><AppIcon name="arrow-left" />退出练习</a>{challenge ? <p>章节挑战：完成后解锁下一章。</p> : <p>练习进度：{state.questions[question.id]?.attempts ?? 0} 次检查</p>}</header>
    <div className="exercise-shell__workspace"><section className="question-panel"><div className="question-panel__meta"><p className="page-kicker">QUERY PIPELINE</p><DifficultyBadge difficulty={question.difficulty} /></div><h1>{challenge ? `章节挑战：${question.title.replace(/^章节挑战：/, '')}` : question.title}</h1><p>{question.prompt}</p><p>目标：{question.objective}</p>
      <h2>数据表</h2>{question.schema.map((table) => <div className="schema-scroll" role="region" aria-label={`${table.name} 数据表，可横向滚动`} key={table.name}><table><caption>{table.name}</caption><thead><tr>{table.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead><tbody>{table.sampleRows.map((row, index) => <tr key={index}>{row.map((value, cell) => <td key={cell}>{value}</td>)}</tr>)}</tbody></table></div>)}</section>
    <div className="exercise-shell__composer"><ClauseBoard answer={answer} disabled={frozen} feedback={feedback} selectedSlot={selectedSlot} onSelectSlot={(slot) => setSelectedSlot({ placementId: slot.semanticPlacementId, slotId: slot.slot.id, accepts: slot.slot.accepts })} onMove={(id, direction) => !frozen && setAnswer(movePlacement(answer, id, direction))} onRemove={(id) => { if (!frozen) { setAnswer(removePlacement(answer, id)); if (selectedSlot?.placementId === id) setSelectedSlot(null) } }} />
    {selectedSlot && !frozen && <button className="slot-cancel" type="button" onClick={() => setSelectedSlot(null)}>取消填充槽位</button>}
    <TokenBank tokens={visibleTokens} mode={mode} disabled={frozen} acceptedKinds={selectedSlot?.accepts ?? null} onAdd={add} /></div></div>
    <section className="exercise-actions">{!challenge && <><button type="button" disabled={frozen || hintCount >= question.hints.length} onClick={() => { void revealHint() }}><AppIcon name="hint" />提示</button>{hintCount > 0 && <ol>{question.hints.slice(0, hintCount).map((hint, index) => <li key={index}>{hint}</li>)}</ol>}</>}<button className="exercise-actions__check" type="button" disabled={frozen} onClick={() => { void submit() }}><AppIcon name="check" />{submitting ? '正在保存…' : '检查答案'}</button></section>
    <FeedbackPanel result={feedback} />
    {!challenge && <QueryDemo key={question.id} question={question} unlocked={persistent && state.questions[question.id]?.completed === true} />}
    {!challenge && canViewReferenceAnswer(question) && <ReferenceAnswer question={question} completed={state.questions[question.id]?.completed === true} readOnly={readOnly} busy={submitting || persistencePending} onReveal={async () => state.questions[question.id]?.completed === true || (await actions.viewAnswer(question.id)).accepted} />}
    {saveError !== null && <p role="alert">{saveError}</p>}
    {clockWarning && <p role="alert">系统日期早于最近学习记录，请校准日期后重试。</p>}
    {submitting && feedback?.correct && <section role="status" aria-live="polite"><p>答案正确，正在保存奖励…</p></section>}
    {phase === 'correct' && (challenge
      ? <section role="status" aria-live="polite"><DatabaseBuddy />{receipt && <RewardCelebration receipt={receipt} />}<p>章节挑战完成！{rewardSummary}</p>{dailyRewardSummary && <p>{dailyRewardSummary}</p>}{receipt && receipt.milestoneGems > 0 && <p>连续 {receipt.streakAfter} 天里程碑：+{receipt.milestoneGems} 宝石。</p>}{challengeHandoffReady && <>
        {!persistent && <p>本次进度仅本页有效，尚未保存；你仍可继续手写练习。可复制地址：<code>{question.externalPracticeUrl}</code></p>}
        <a className="pressable-button" data-tone="mint" href={question.externalPracticeUrl} target="_blank" rel="noreferrer"><AppIcon name="external" />去牛客手写同类题</a>
      </>}<a className="pressable-button" data-tone="secondary" href="#/learn"><AppIcon name="learn" />返回学习路径</a></section>
      : <section role="status"><DatabaseBuddy />{receipt && <RewardCelebration receipt={receipt} />}<p>完成！{rewardSummary}</p>{dailyRewardSummary && <p>{dailyRewardSummary}</p>}{receipt && receipt.milestoneGems > 0 && <p>连续 {receipt.streakAfter} 天里程碑：+{receipt.milestoneGems} 宝石。</p>}<a className="pressable-button" data-tone="mint" href={nextHref}><AppIcon name="arrow-right" />下一步</a></section>)}
  </section>
}
