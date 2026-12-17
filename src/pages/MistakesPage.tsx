import { formatRoute } from '../app/hash-route'
import { course } from '../course'
import { useProgress } from '../progress/ProgressProvider'
import { AppIcon } from '../ui/AppIcon'
import { DatabaseBuddy } from '../ui/DatabaseBuddy'
import { DifficultyBadge } from '../ui/DifficultyBadge'
import { SmartReviewSchedule } from '../ui/SmartReview'

const sections = [
  { status: 'pending', title: '待复习', icon: 'mistakes', empty: '还没有待复习的错题' },
  { status: 'mastered', title: '已掌握', icon: 'complete', empty: '完成复习后会显示在这里' },
] as const

export const MistakesPage = () => {
  const { state } = useProgress()
  const entries = Object.entries(state.mistakes).flatMap(([questionId, progress]) => {
    const chapter = course.chapters.find((item) => item.questions.some((question) => question.id === questionId))
    const question = chapter?.questions.find((item) => item.id === questionId)
    return question && chapter ? [{ question, chapter, progress }] : []
  })
  return <section className="page-section mistakes-page" data-page="mistakes" aria-labelledby="mistakes-title"><p className="page-kicker">REVIEW QUEUE</p><h1 id="mistakes-title">错题本</h1>
    <SmartReviewSchedule />
    {sections.map(({ status, title, icon, empty }) => {
      const questions = entries.filter(({ progress }) => progress.status === status)
      return <section key={status} aria-label={title}>
        <h2 className="heading-with-icon"><AppIcon name={icon} />{title}</h2>
        {questions.length === 0 ? <p>{empty}</p> : <ul>{questions.map(({ question, chapter }) => <li key={question.id}>
          <a aria-label={question.title} aria-describedby={`mistake-difficulty-${question.id}`} href={formatRoute({ kind: 'exercise', source: 'mistakes', chapterId: chapter.id, questionId: question.id })}>
            <AppIcon name="review" />
            <span className="question-link__title">{question.title}</span>
            <DifficultyBadge difficulty={question.difficulty} id={`mistake-difficulty-${question.id}`} />
          </a>
        </li>)}</ul>}
      </section>
    })}
    {entries.length === 0 && <div className="empty-state"><DatabaseBuddy decorative /><a className="pressable-button" data-tone="mint" href="#/learn">去学习路径</a></div>}
  </section>
}
