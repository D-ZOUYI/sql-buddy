import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { course, validateCourse, type CourseDefinition, type SqlQuestion, type SqlTokenDefinition } from '../course'
import { chapterIndex, isAccessibleQuestion, nextIncompleteQuestion } from '../course/selectors'
import { addTokenToClause, emptyAnswer, fillSemanticSlot, removePlacement, reorderPlacement } from '../composer/composer'
import type { SqlAnswer } from '../composer/types'
import { clauseName, validateAnswer, type ValidationResult } from '../validation/validate-answer'
import { formatRoute, type ExerciseSource } from '../app/hash-route'
import { useProgress } from '../progress/ProgressProvider'
import { progressErrorMessage } from '../progress/error-message'
import { ClauseBoard, type SlotSelection } from '../exercise/ClauseBoard'
import { FeedbackPanel } from '../exercise/FeedbackPanel'
import { sampleResultFeedback } from '../exercise/sample-result-feedback'
import { compileSampleQuery, type CompiledSampleQuery } from '../exercise/sample-query'
import { useSampleQuery } from '../exercise/use-sample-query'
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

const returnLabels: Record<ExerciseSource, string> = { practice: '返回自由练习', mistakes: '返回错题本' }

export interface ExercisePageProps {
  readonly question?: SqlQuestion
  readonly chapterId: string
  readonly questionId?: string
  readonly mode?: 'lesson' | 'challenge'
  readonly returnTo?: ExerciseSource
  readonly exitHref?: string
  readonly initialAnswer?: SqlAnswer
  readonly onDraftChange?: (answer: SqlAnswer | undefined) => void
  /** Injected by the route/test boundary; consumed once per mounted challenge attempt. */
  readonly challengeSeed?: string | number
}

export const ExercisePage = ({ question, chapterId, questionId, mode = 'lesson', returnTo, challengeSeed = 0, exitHref = '#/learn', initialAnswer, onDraftChange }: ExercisePageProps) => {
  const { state, actions, persistent, persistencePending, clockWarning, readOnly } = useProgress()
  const [answer, setAnswer] = useState(() => initialAnswer ?? emptyAnswer())
  const [phase, setPhase] = useState<ExercisePhase>('building')
  const [submission, setSubmission] = useState<{ feedback: ValidationResult; query: CompiledSampleQuery } | null>(null)
  const feedback = submission?.feedback ?? null
  const queryResult = useSampleQuery(question?.schema, submission?.query ?? null)
  const [hintCount, setHintCount] = useState(0)
  const [defaultSchemaOpen] = useState(() => !globalThis.matchMedia?.('(max-width: 680px)').matches)
  const [selectedSlot, setSelectedSlot] = useState<SlotSelection | null>(null)
  const [selectedClauseId, setSelectedClauseId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [receipt, setReceipt] = useState<RewardReceipt | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [recentPlacementId, setRecentPlacementId] = useState<string | null>(null)
  const feedbackRef = useRef<HTMLElement>(null)
  const boardRef = useRef<HTMLElement>(null)
  const bankRef = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (!recentPlacementId) return
    const board = boardRef.current
    const placement = board?.querySelector<HTMLElement>(`[data-placement-id="${recentPlacementId}"]`)
    if (!board || !placement) return
    const boardRect = board.getBoundingClientRect()
    const placementRect = placement.getBoundingClientRect()
    const topInset = 56
    const bottomInset = 12
    if (placementRect.top < boardRect.top + topInset) board.scrollTop -= boardRect.top + topInset - placementRect.top
    else if (placementRect.bottom > boardRect.bottom - bottomInset) board.scrollTop += placementRect.bottom - boardRect.bottom + bottomInset
  }, [recentPlacementId, answer.placements.length])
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
  const empty = answer.placements.length === 0
  const activeClauseId = frozen || selectedSlot ? null : selectedClauseId
  const activeClauseKind = answer.placements.find((placement) => placement.id === activeClauseId)?.token.startsClause
  const selectClause = (id: string) => {
    setSelectedSlot(null)
    setSelectedClauseId(activeClauseId === id ? null : id)
  }
  const updateAnswer = (next: SqlAnswer) => {
    if (next === answer) return
    setAnswer(next)
    setSubmission(null)
    setPhase('building')
    setSaveError(null)
    onDraftChange?.(next.placements.length > 0 ? next : undefined)
  }
  const add = (token: SqlTokenDefinition) => {
    if (frozen) return
    setSaveError(null)
    if (selectedSlot) {
      const filled = fillSemanticSlot(answer, selectedSlot.placementId, selectedSlot.slotId, token)
      if (filled.accepted) updateAnswer(filled.answer)
      return
    }
    const nextAnswer = addTokenToClause(answer, token, activeClauseId)
    if (token.startsClause) setSelectedClauseId(null)
    const added = nextAnswer.placements.find((placement, index) => placement.id !== answer.placements[index]?.id)
    setRecentPlacementId(added?.id ?? null)
    updateAnswer(nextAnswer)
  }
  const submit = async () => {
    if (frozen || empty) return
    setSaveError(null)
    setSelectedSlot(null)
    const result = validateAnswer(answer, question)
    setSubmission({ feedback: result, query: compileSampleQuery(answer, question) })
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
      if (result.correct) onDraftChange?.(undefined)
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
  const returnHref = returnTo ? formatRoute({ kind: returnTo }) : undefined
  const next = returnTo ? undefined : nextIncompleteQuestion(state)
  const nextHref = returnHref ?? (next
    ? formatRoute({ kind: 'exercise', chapterId: next.chapter.id, questionId: next.question.id })
    : formatRoute({ kind: 'challenge', chapterId }))
  const rewardSummary = receipt && receipt.xp > 0
    ? `本次获得 ${receipt.xp} XP。`
    : '今日奖励已获得，本次不重复增加 XP。'
  const dailyRewardSummary = receipt && receipt.dailyGems > 0
    ? `今日学习奖励：+${receipt.dailyGems} 宝石。`
    : null
  const challengeHandoffReady = phase === 'correct' && !submitting && !persistencePending
  const currentChapterIndex = chapterIndex(chapterId)
  const currentChapter = course.chapters[currentChapterIndex]
  const nextChapter = challenge && currentChapter ? course.chapters[currentChapterIndex + 1] : undefined
  const nextChapterQuestion = nextChapter?.questions[0]
  const nextChapterHref = nextChapter && nextChapterQuestion && isAccessibleQuestion(state, nextChapter.id, nextChapterQuestion.id)
    ? formatRoute({ kind: 'exercise', chapterId: nextChapter.id, questionId: nextChapterQuestion.id })
    : null
  const firstIssue = feedback?.clauses.find((clause) => clause.status !== 'correct')
  const feedbackSummary = feedback?.correct ? '答案正确。'
    : firstIssue ? `答错了。请检查 ${clauseName[firstIssue.kind]} 子句。` : '请调整查询后再检查。'
  const focusTarget = (target: HTMLElement | null | undefined) => {
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'start', inline: 'nearest' })
  }
  const locateIssue = ({ kind, actualGroupIndex }: ValidationResult['clauses'][number]) => {
    if (actualGroupIndex !== undefined) {
      focusTarget(boardRef.current?.querySelector<HTMLElement>(`[data-clause-index="${actualGroupIndex}"]`))
      return
    }
    const token = visibleTokens.find((item) => item.startsClause === kind && !item.distractor)
    const bank = bankRef.current
    const button = Array.from(bank?.querySelectorAll<HTMLButtonElement>('button[data-token-id]:enabled') ?? [])
      .find((item) => item.dataset.tokenId === token?.id)
    focusTarget(button ?? bank)
  }
  return <section className="exercise-shell" data-page="exercise" data-mode={mode} data-phase={phase}>
    <header className="exercise-shell__header">
      <a href={returnHref ?? exitHref}><AppIcon name="arrow-left" />退出练习</a>
      {currentChapter && <span>{currentChapter.title}</span>}
      <p>{challenge ? '章节挑战：完成后解锁下一章。' : `练习进度：${state.questions[question.id]?.attempts ?? 0} 次检查`}</p>
    </header>
    <div className="exercise-shell__workspace">
      <section className="question-panel" aria-labelledby="exercise-question">
        <DifficultyBadge difficulty={question.difficulty} />
        <h1 id="exercise-question">{challenge ? `章节挑战：${question.title.replace(/^章节挑战：/, '')}` : question.title}</h1>
        <p>{question.prompt}</p>
        <p className="question-panel__objective"><strong>练习目标</strong> {question.objective}</p>
        <details className="question-panel__schema" open={defaultSchemaOpen}>
          <summary>数据表 <span>{question.schema.map((table) => table.name).join(' · ')}</span></summary>
          {question.schema.map((table) => <div className="schema-scroll" role="region" aria-label={`${table.name} 数据表，可横向滚动`} tabIndex={0} key={table.name}>
            <table>
              <caption className={question.schema.length === 1 ? 'visually-hidden' : undefined}>{table.name}</caption>
              <thead><tr>{table.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
              <tbody>{table.sampleRows.map((row, index) => <tr key={index}>{row.map((value, cell) => <td key={cell}>{value}</td>)}</tr>)}</tbody>
            </table>
          </div>)}
        </details>
      </section>
      <div className="exercise-shell__composer">
        <ClauseBoard
          ref={boardRef}
          answer={answer}
          disabled={frozen}
          feedback={feedback}
          selectedSlot={selectedSlot}
          selectedClauseId={activeClauseId}
          recentPlacementId={recentPlacementId}
          onReorder={(id, beforeId) => { if (!frozen) { setRecentPlacementId(null); updateAnswer(reorderPlacement(answer, id, beforeId)) } }}
          onSelectClause={selectClause}
          onSelectSlot={(slot) => setSelectedSlot({ placementId: slot.semanticPlacementId, slotId: slot.slot.id, accepts: slot.slot.accepts })}
          onRemove={(id) => {
            if (frozen) return
            updateAnswer(removePlacement(answer, id))
            if (selectedClauseId === id) setSelectedClauseId(null)
            if (selectedSlot?.placementId === id) setSelectedSlot(null)
          }}
        />
        {selectedSlot && !frozen && <div className="slot-banner">
          <p role="status">正在填充语义槽位，只显示可用令牌。</p>
          <button className="slot-cancel" type="button" onClick={() => setSelectedSlot(null)}>取消填充槽位</button>
        </div>}
        <TokenBank ref={bankRef} tokens={visibleTokens} mode={mode} disabled={frozen} acceptedKinds={selectedSlot?.accepts ?? null} destinationClause={activeClauseKind ? clauseName[activeClauseKind] : undefined} onAdd={add} />
        <section className="exercise-actions" aria-label="练习操作">
          {!challenge && <button type="button" disabled={frozen || hintCount >= question.hints.length} onClick={() => { void revealHint() }}><AppIcon name="hint" />提示</button>}
          <button className="exercise-actions__check" type="button" disabled={frozen || empty} onClick={() => { void submit() }}><AppIcon name="check" />{submitting ? '正在保存…' : '检查答案'}</button>
          {hintCount > 0 && <ol>{question.hints.slice(0, hintCount).map((hint, index) => <li key={index}>{hint}</li>)}</ol>}
          <div className={feedback ? 'exercise-actions__result' : 'visually-hidden'}>
            <p aria-live="polite" aria-atomic="true">{feedback ? feedbackSummary : ''}</p>
            {feedback && <button type="button" onClick={() => focusTarget(feedbackRef.current)}>查看详细反馈</button>}
          </div>
        </section>
      </div>
    </div>
    <FeedbackPanel result={feedback} queryResult={queryResult} sampleResult={!challenge && feedback ? sampleResultFeedback(question, answer, feedback.correct) : undefined} ref={feedbackRef} onLocate={locateIssue} />
    {!challenge && <QueryDemo key={question.id} question={question} unlocked={persistent && state.questions[question.id]?.completed === true} />}
    {!challenge && canViewReferenceAnswer(question) && <ReferenceAnswer question={question} completed={state.questions[question.id]?.completed === true} readOnly={readOnly} busy={submitting || persistencePending} onReveal={async () => state.questions[question.id]?.completed === true || (await actions.viewAnswer(question.id)).accepted} />}
    {saveError !== null && <p role="alert">{saveError}</p>}
    {clockWarning && <p role="alert">系统日期早于最近学习记录，请校准日期后重试。</p>}
    {submitting && feedback?.correct && <section role="status" aria-live="polite"><p>答案正确，正在保存奖励…</p></section>}
    {phase === 'correct' && (challenge
      ? <section role="status" aria-live="polite"><DatabaseBuddy />{receipt && <RewardCelebration receipt={receipt} />}<p>章节挑战完成！{rewardSummary}</p>{dailyRewardSummary && <p>{dailyRewardSummary}</p>}{receipt && receipt.milestoneGems > 0 && <p>连续 {receipt.streakAfter} 天里程碑：+{receipt.milestoneGems} 宝石。</p>}{challengeHandoffReady && <>
        {persistent && nextChapterHref !== null && <a className="pressable-button" data-tone="primary" href={nextChapterHref}><AppIcon name="arrow-right" />开始{nextChapter?.title}</a>}
        {!persistent && <p>本次进度仅本页有效，尚未保存；你仍可继续手写练习。可复制地址：<code>{question.externalPracticeUrl}</code></p>}
        <a className="pressable-button" data-tone="mint" href={question.externalPracticeUrl} target="_blank" rel="noreferrer"><AppIcon name="external" />去牛客手写同类题</a>
      </>}<a className="pressable-button" data-tone="secondary" href="#/learn"><AppIcon name="learn" />返回学习路径</a></section>
      : <section role="status"><DatabaseBuddy />{receipt && <RewardCelebration receipt={receipt} />}<p>完成！{rewardSummary}</p>{dailyRewardSummary && <p>{dailyRewardSummary}</p>}{receipt && receipt.milestoneGems > 0 && <p>连续 {receipt.streakAfter} 天里程碑：+{receipt.milestoneGems} 宝石。</p>}<a className="pressable-button" data-tone="mint" href={nextHref}><AppIcon name="arrow-right" />{returnTo ? returnLabels[returnTo] : '下一步'}</a></section>)}
  </section>
}
