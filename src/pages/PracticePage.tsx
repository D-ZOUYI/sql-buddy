import { formatRoute } from '../app/hash-route'
import { course, type QuestionDifficulty } from '../course'
import { DIFFICULTY_LABELS, DIFFICULTY_LEVELS, isQuestionDifficulty } from '../course/difficulty'
import { useProgress } from '../progress/ProgressProvider'
import { DifficultyBadge } from '../ui/DifficultyBadge'

export interface PracticeFilters {
  readonly topic: string
  readonly difficulty: QuestionDifficulty | ''
}

export const defaultPracticeFilters: PracticeFilters = { topic: '', difficulty: '' }
const totalQuestions = course.chapters.reduce((total, chapter) => total + chapter.questions.length, 0)

interface PracticePageProps {
  readonly filters: PracticeFilters
  readonly onFiltersChange: (filters: PracticeFilters) => void
}

export const PracticePage = ({ filters, onFiltersChange }: PracticePageProps) => {
  const { state } = useProgress()
  const groups = course.chapters
    .filter((chapter) => !filters.topic || chapter.id === filters.topic)
    .map((chapter) => ({ ...chapter, questions: chapter.questions.filter((question) => !filters.difficulty || question.difficulty === filters.difficulty) }))
    .filter((chapter) => chapter.questions.length > 0)
  const matchingQuestions = groups.reduce((total, chapter) => total + chapter.questions.length, 0)

  return <section className="page-section practice-page" data-page="practice" aria-labelledby="practice-title">
    <p className="page-kicker">FREE QUERY LAB</p>
    <h1 id="practice-title">自由练习</h1>
    <p className="difficulty-guide">全部常规题均可直接练习。中等及以上题目提供参考答案。</p>
    <div className="practice-filters" role="group" aria-label="题目筛选">
      <label>知识点
        <select value={filters.topic} onChange={(event) => onFiltersChange({ ...filters, topic: event.target.value })}>
          <option value="">全部知识点</option>
          {course.chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.title}</option>)}
        </select>
      </label>
      <label>难度
        <select value={filters.difficulty} onChange={(event) => {
          const value = event.target.value
          onFiltersChange({ ...filters, difficulty: isQuestionDifficulty(value) ? value : '' })
        }}>
          <option value="">全部难度</option>
          {DIFFICULTY_LEVELS.map((difficulty) => <option key={difficulty} value={difficulty}>{DIFFICULTY_LABELS[difficulty]}</option>)}
        </select>
      </label>
      <button type="button" onClick={() => onFiltersChange(defaultPracticeFilters)} disabled={!filters.topic && !filters.difficulty}>清除筛选</button>
    </div>
    <p className="practice-results" role="status">显示 {matchingQuestions} / {totalQuestions} 道题{matchingQuestions === 0 && '。没有符合条件的题目，请调整筛选。'}</p>
    {groups.map((chapter) => <article key={chapter.id} className="practice-skill" data-skill={chapter.id} aria-labelledby={`practice-skill-${chapter.id}`}>
      <h2 id={`practice-skill-${chapter.id}`}>{chapter.title}</h2>
      <p>{chapter.questions.filter((question) => state.questions[question.id]?.completed).length}/{chapter.questions.length} 题完成</p>
      <ul>{chapter.questions.map((question) => <li key={question.id}>
        <a className="question-link" aria-label={question.title} aria-describedby={`practice-difficulty-${question.id}`} href={formatRoute({ kind: 'exercise', source: 'practice', chapterId: chapter.id, questionId: question.id })}>
          <span className="question-link__title">{question.title}</span>
          <DifficultyBadge difficulty={question.difficulty} id={`practice-difficulty-${question.id}`} />
        </a>
      </li>)}</ul>
    </article>)}
  </section>
}
