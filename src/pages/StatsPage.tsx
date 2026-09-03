import { useEffect, useRef, useState } from 'react'
import { course } from '../course'
import { completedQuestionCount } from '../course/selectors'
import { useProgress } from '../progress/ProgressProvider'
import { PressableButton } from '../ui/PressableButton'
import { ProgressBar } from '../ui/ProgressBar'

export const StatsPage = () => {
  const { state, reset } = useProgress()
  const [confirming, setConfirming] = useState(false)
  const resetTriggerRef = useRef<HTMLButtonElement | null>(null)
  const cancelRef = useRef<HTMLButtonElement | null>(null)
  const firstTry = Object.values(state.questions).filter((question) => question.earnedXp === 15).length
  const closeConfirmation = () => {
    setConfirming(false)
    resetTriggerRef.current?.focus()
  }
  const confirmReset = () => { reset(); closeConfirmation() }
  useEffect(() => {
    if (!confirming) return
    cancelRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeConfirmation()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [confirming])
  return <section className="page-section stats-page" data-page="stats" aria-labelledby="stats-title"><p className="page-kicker">LOCAL SCOREBOARD</p><h1 id="stats-title">学习统计</h1>
    <dl className="stats-grid"><div><dt>XP</dt><dd data-testid="stats-xp">{state.xp}</dd></div><div><dt>连续学习</dt><dd data-testid="stats-streak">{state.streak}</dd></div><div><dt>完成题目</dt><dd data-testid="stats-completed">{completedQuestionCount(state)}</dd></div><div><dt>一次通过</dt><dd data-testid="stats-first-try">{firstTry}</dd></div></dl>
    <section aria-label="章节进度"><h2>章节进度</h2>{course.chapters.map((chapter) => <div key={chapter.id}><p>{chapter.title} · {completedQuestionCount(state, chapter.id)}/{chapter.questions.length}</p><ProgressBar label={`${chapter.title}完成度`} value={completedQuestionCount(state, chapter.id)} total={chapter.questions.length} /></div>)}</section>
    <PressableButton ref={resetTriggerRef} tone="secondary" action="reset-progress" onClick={() => setConfirming(true)}>重置本地进度</PressableButton>
    {confirming && <div className="modal-backdrop" role="presentation"><section className="reset-dialog" role="dialog" aria-modal="true" aria-labelledby="reset-dialog-title" aria-describedby="reset-dialog-description"><h2 id="reset-dialog-title">确认重置本地进度</h2><p id="reset-dialog-description">这会清除本设备的学习记录。</p><div className="reset-dialog__actions"><PressableButton ref={cancelRef} onClick={closeConfirmation}>取消</PressableButton><PressableButton tone="danger" onClick={confirmReset}>确认重置</PressableButton></div></section></div>}
  </section>
}
