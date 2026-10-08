import { formatRoute } from '../app/hash-route'
import { completedQuestionCount, unlockedChapters } from '../course/selectors'
import { useProgress } from '../progress/ProgressProvider'
import { DifficultyBadge } from '../ui/DifficultyBadge'

export const PracticePage = () => {
  const { state } = useProgress()
  return <section className="page-section practice-page" data-page="practice" aria-labelledby="practice-title"><p className="page-kicker">FREE QUERY LAB</p><h1 id="practice-title">自由练习</h1>
    <p className="difficulty-guide">各章题目按难度递增排列；中等及以上普通题可查看参考答案。</p>
    {unlockedChapters(state).map((chapter) => <article key={chapter.id} className="practice-skill" data-skill={chapter.id}>
      <h2>{chapter.title}</h2><p>{completedQuestionCount(state, chapter.id)}/{chapter.questions.length} 题完成</p>
      <ul>{chapter.questions.map((question) => <li key={question.id}><a className="question-link" aria-label={question.title} aria-describedby={`practice-difficulty-${question.id}`} href={formatRoute({ kind: 'exercise', chapterId: chapter.id, questionId: question.id })}><span className="question-link__title">{question.title}</span><DifficultyBadge difficulty={question.difficulty} id={`practice-difficulty-${question.id}`} /></a></li>)}</ul>
    </article>)}
  </section>
}
