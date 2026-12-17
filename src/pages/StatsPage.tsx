import { useEffect, useRef, useState } from 'react'
import { trapDialogFocus, useBodyScrollLock } from '../admin/dialog-focus'
import { course } from '../course'
import { completedQuestionCount } from '../course/selectors'
import { useProgress } from '../progress/ProgressProvider'
import { progressErrorMessage } from '../progress/error-message'
import { ActivityCalendar } from '../ui/ActivityCalendar'
import { FreezeShop } from '../ui/FreezeShop'
import { AppIcon } from '../ui/AppIcon'
import { GrowthBuddy } from '../ui/GrowthBuddy'
import { PressableButton } from '../ui/PressableButton'
import { ProgressBar } from '../ui/ProgressBar'

export const StatsPage = () => {
  const { state, reset, readOnly } = useProgress()
  const [confirming, setConfirming] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)
  const resetTriggerRef = useRef<HTMLButtonElement | null>(null)
  const cancelRef = useRef<HTMLButtonElement | null>(null)
  const dialogRef = useRef<HTMLElement | null>(null)
  useBodyScrollLock(confirming)
  const firstTry = Object.values(state.questions).filter((question) => question.earnedXp === 15).length
  const closeConfirmation = () => {
    setConfirming(false)
    resetTriggerRef.current?.focus()
  }
  const confirmReset = async () => {
    if (readOnly || resetting) return
    setResetting(true)
    setResetError(null)
    try {
      await reset()
      closeConfirmation()
    } catch (error) {
      setResetError(progressErrorMessage(error))
    } finally {
      setResetting(false)
    }
  }
  useEffect(() => {
    if (!confirming) return
    if (resetting) dialogRef.current?.focus()
    else cancelRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !resetting) closeConfirmation()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [confirming, resetting])
  return <section className="page-section stats-page" data-page="stats" aria-labelledby="stats-title"><p className="page-kicker">YOUR LEARNING SCOREBOARD</p><h1 id="stats-title">学习统计</h1>
    <dl className="stats-grid"><div data-metric="xp"><GrowthBuddy kind="xp" /><dt>XP</dt><dd data-testid="stats-xp">{state.xp}</dd></div><div data-metric="gems"><GrowthBuddy kind="gems" /><dt>宝石</dt><dd data-testid="stats-gems">{state.gems}</dd></div><div data-metric="streak"><GrowthBuddy kind="streak" /><dt>连续学习</dt><dd data-testid="stats-streak">{state.streak} 天</dd></div><div data-metric="freezes"><GrowthBuddy kind="freeze" /><dt>连续保护</dt><dd data-testid="stats-freezes">{state.freezes}/2</dd></div><div data-metric="completed"><AppIcon name="complete" /><dt>完成题目</dt><dd data-testid="stats-completed">{completedQuestionCount(state)}</dd></div><div data-metric="first-try"><AppIcon name="challenge" /><dt>一次通过</dt><dd data-testid="stats-first-try">{firstTry}</dd></div></dl>
    <ActivityCalendar state={state} />
    <FreezeShop />
    <section aria-label="章节进度"><h2>章节进度</h2>{course.chapters.map((chapter) => <div key={chapter.id}><p>{chapter.title} · {completedQuestionCount(state, chapter.id)}/{chapter.questions.length}</p><ProgressBar label={`${chapter.title}完成度`} value={completedQuestionCount(state, chapter.id)} total={chapter.questions.length} /></div>)}</section>
    <PressableButton ref={resetTriggerRef} tone="secondary" action="reset-progress" disabled={readOnly} onClick={() => { setResetError(null); setConfirming(true) }}>重置学习进度</PressableButton>
    {confirming && <div className="modal-backdrop" role="presentation"><section ref={dialogRef} tabIndex={-1} onKeyDown={(event) => trapDialogFocus(event, dialogRef.current)} className="reset-dialog" role="dialog" aria-modal="true" aria-labelledby="reset-dialog-title" aria-describedby="reset-dialog-description"><h2 id="reset-dialog-title">确认重置学习进度</h2><p id="reset-dialog-description">这会清除此账号的题目进度、XP、宝石、连续天数、连续保护和学习日历，影响所有设备，且无法撤销。不会删除账号。</p>{resetError !== null && <p role="alert">{resetError}</p>}<div className="reset-dialog__actions"><PressableButton ref={cancelRef} disabled={resetting} onClick={closeConfirmation}>取消</PressableButton><PressableButton tone="danger" disabled={resetting || readOnly} onClick={() => void confirmReset()}>{resetting ? '正在重置…' : '确认重置'}</PressableButton></div></section></div>}
  </section>
}
