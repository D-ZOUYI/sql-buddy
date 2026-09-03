import { formatRoute } from '../app/hash-route'
import { completedQuestionCount, unlockedChapters } from '../course/selectors'
import { useProgress } from '../progress/ProgressProvider'

export const PracticePage = () => {
  const { state } = useProgress()
  return <section className="page-section practice-page" data-page="practice" aria-labelledby="practice-title"><p className="page-kicker">FREE QUERY LAB</p><h1 id="practice-title">自由练习</h1>
    {unlockedChapters(state).map((chapter) => <article key={chapter.id} className="practice-skill" data-skill={chapter.id}>
      <h2>{chapter.title}</h2><p>{completedQuestionCount(state, chapter.id)}/{chapter.questions.length} 题完成</p>
      <ul>{chapter.questions.map((question) => <li key={question.id}><a className="question-link" href={formatRoute({ kind: 'exercise', chapterId: chapter.id, questionId: question.id })}>{question.title}</a></li>)}</ul>
    </article>)}
  </section>
}
