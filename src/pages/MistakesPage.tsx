import { formatRoute } from '../app/hash-route'
import { isAccessibleQuestion, questionById } from '../course/selectors'
import { course } from '../course'
import { useProgress } from '../progress/ProgressProvider'
import { AppIcon } from '../ui/AppIcon'
import { DatabaseBuddy } from '../ui/DatabaseBuddy'
import { DifficultyBadge } from '../ui/DifficultyBadge'
import { SmartReviewSchedule } from '../ui/SmartReview'

const ownerForQuestion = (questionId: string) => course.chapters.find((chapter) => chapter.questions.some((question) => question.id === questionId))

export const MistakesPage = () => {
  const { state } = useProgress()
  const entries = Object.entries(state.mistakes).flatMap(([questionId, progress]) => {
    const question = questionById(questionId)
    const chapter = ownerForQuestion(questionId)
    return question && chapter ? [{ question, chapter, progress }] : []
  })
  const pending = entries.filter((entry) => entry.progress.status === 'pending')
  const mastered = entries.filter((entry) => entry.progress.status === 'mastered')
  return <section className="page-section mistakes-page" data-page="mistakes" aria-labelledby="mistakes-title"><p className="page-kicker">REVIEW QUEUE</p><h1 id="mistakes-title">错题本</h1>
    <SmartReviewSchedule />
    <section aria-label="待复习"><h2 className="heading-with-icon"><AppIcon name="mistakes" />待复习</h2>{pending.length === 0 ? <p>还没有待复习的错题</p> : <ul>{pending.map(({ question, chapter }) => <li key={question.id}>{isAccessibleQuestion(state, chapter.id, question.id) ? <a aria-label={question.title} aria-describedby={`mistake-difficulty-${question.id}`} href={formatRoute({ kind: 'exercise', chapterId: chapter.id, questionId: question.id })}><AppIcon name="review" /><span className="question-link__title">{question.title}</span><DifficultyBadge difficulty={question.difficulty} id={`mistake-difficulty-${question.id}`} /></a> : <span><span className="question-link__title">{question.title}（章节尚未解锁）</span><DifficultyBadge difficulty={question.difficulty} /></span>}</li>)}</ul>}</section>
    <section aria-label="已掌握"><h2 className="heading-with-icon"><AppIcon name="complete" />已掌握</h2>{mastered.length === 0 ? <p>完成复习后会显示在这里</p> : <ul>{mastered.map(({ question, chapter }) => <li key={question.id}>{isAccessibleQuestion(state, chapter.id, question.id) ? <a aria-label={question.title} aria-describedby={`mistake-difficulty-${question.id}`} href={formatRoute({ kind: 'exercise', chapterId: chapter.id, questionId: question.id })}><AppIcon name="review" /><span className="question-link__title">{question.title}</span><DifficultyBadge difficulty={question.difficulty} id={`mistake-difficulty-${question.id}`} /></a> : <span><span className="question-link__title">{question.title}（章节尚未解锁）</span><DifficultyBadge difficulty={question.difficulty} /></span>}</li>)}</ul>}</section>
    {entries.length === 0 && <div className="empty-state"><DatabaseBuddy decorative /><a className="pressable-button" data-tone="mint" href="#/learn">去学习路径</a></div>}
  </section>
}
