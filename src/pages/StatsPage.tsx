import { useState } from 'react'
import { course } from '../course'
import { completedQuestionCount } from '../course/selectors'
import { useProgress } from '../progress/ProgressProvider'
import { PressableButton } from '../ui/PressableButton'
import { ProgressBar } from '../ui/ProgressBar'

export const StatsPage = () => {
  const { state, reset } = useProgress()
  const [confirming, setConfirming] = useState(false)
  const firstTry = Object.values(state.questions).filter((question) => question.earnedXp === 15).length
  const confirmReset = () => { reset(); setConfirming(false) }
  return <section data-page="stats" aria-labelledby="stats-title"><p className="page-kicker">LOCAL SCOREBOARD</p><h1 id="stats-title">学习统计</h1>
    <dl className="stats-grid"><div><dt>XP</dt><dd data-testid="stats-xp">{state.xp}</dd></div><div><dt>连续学习</dt><dd data-testid="stats-streak">{state.streak}</dd></div><div><dt>完成题目</dt><dd data-testid="stats-completed">{completedQuestionCount(state)}</dd></div><div><dt>一次通过</dt><dd data-testid="stats-first-try">{firstTry}</dd></div></dl>
    <section aria-label="章节进度"><h2>章节进度</h2>{course.chapters.map((chapter) => <div key={chapter.id}><p>{chapter.title} · {completedQuestionCount(state, chapter.id)}/{chapter.questions.length}</p><ProgressBar label={`${chapter.title}完成度`} value={completedQuestionCount(state, chapter.id)} total={chapter.questions.length} /></div>)}</section>
    <PressableButton tone="danger" onClick={() => setConfirming(true)}>重置本地进度</PressableButton>
    {confirming && <div role="dialog" aria-modal="true" aria-label="确认重置本地进度"><p>这会清除本设备的学习记录。</p><PressableButton onClick={() => setConfirming(false)}>取消</PressableButton><PressableButton tone="danger" onClick={confirmReset}>确认重置</PressableButton></div>}
  </section>
}
