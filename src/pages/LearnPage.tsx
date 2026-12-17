import { course } from '../course'
import { completedQuestionCount, isChapterChallengeUnlocked, isUnlockedChapter, nextIncompleteQuestion } from '../course/selectors'
import { useProgress } from '../progress/ProgressProvider'
import { formatRoute } from '../app/hash-route'
import { AppIcon } from '../ui/AppIcon'
import { ProgressBar } from '../ui/ProgressBar'
import { TodayLearningCard } from '../ui/TodayLearningCard'
import { DifficultyBadge } from '../ui/DifficultyBadge'
import { SmartReviewSummary } from '../ui/SmartReview'
import { DailyQuests } from '../ui/DailyQuests'

export const LearnPage = () => {
  const { state } = useProgress()
  const next = nextIncompleteQuestion(state)
  const review = course.chapters.flatMap((chapter) => chapter.questions.map((question) => ({ chapter, question })))
    .find(({ question }) => state.questions[question.id]?.completed)
  const dailyTarget = next ?? review ?? { chapter: course.chapters[0], question: course.chapters[0].questions[0] }
  const dailyHref = formatRoute({ kind: 'exercise', chapterId: dailyTarget.chapter.id, questionId: dailyTarget.question.id })
  return <section className="learning-path page-section" data-page="learn" aria-labelledby="learn-title">
    <p className="page-kicker">QUERY PIPELINE</p><h1 id="learn-title">学习路径</h1>
    <p className="difficulty-guide">每章由易到难，同级题按知识点逐步练习。中等及以上普通题可查看参考答案。</p>
    <TodayLearningCard state={state} practiceHref={dailyHref} />
    <DailyQuests />
    <SmartReviewSummary />
    {!next && <p role="status">当前已解锁内容全部完成；可继续复习，或完成章节挑战解锁新内容。</p>}
    <ol className="learning-path__chapters">
      {course.chapters.map((chapter, index) => {
        const unlocked = isUnlockedChapter(state, chapter.id)
        const completed = completedQuestionCount(state, chapter.id)
        const challengeUnlocked = isChapterChallengeUnlocked(state, chapter.id)
        const challengeCompleted = state.challenges[chapter.id]?.completed === true
        return <li key={chapter.id} className="learning-path__chapter" data-chapter-state={unlocked ? 'unlocked' : 'locked'} data-challenge-state={challengeCompleted ? 'completed' : challengeUnlocked ? 'ready' : 'locked'}>
          <p className="learning-path__index">{String(index + 1).padStart(2, '0')}</p>
          <h2 className={unlocked ? undefined : 'heading-with-icon'}>{unlocked ? <a href={formatRoute({ kind: 'exercise', chapterId: chapter.id, questionId: chapter.questions[0].id })}>{chapter.title}</a> : <><AppIcon name="lock" /><span aria-disabled="true">{chapter.title}</span></>}</h2>
          <ProgressBar label={`${chapter.title}进度`} value={completed} total={chapter.questions.length} />
          <p>{unlocked ? `${completed}/${chapter.questions.length} 题完成` : '尚未解锁'}</p>
          {unlocked && <div className="learning-path__levels" aria-label={`${chapter.title}关卡`}>{chapter.questions.map((question, questionIndex) => <a key={question.id} className="learning-path__question question-link" aria-label={question.title} aria-describedby={`learn-difficulty-${question.id}`} href={formatRoute({ kind: 'exercise', chapterId: chapter.id, questionId: question.id })}><AppIcon name={state.questions[question.id]?.completed === true ? 'complete' : 'practice'} /><span aria-hidden="true">{questionIndex + 1}</span><span className="question-link__title">{question.title}</span><DifficultyBadge difficulty={question.difficulty} id={`learn-difficulty-${question.id}`} /></a>)}</div>}
          {unlocked && <p>{challengeCompleted ? <a href={formatRoute({ kind: 'challenge', chapterId: chapter.id })}><AppIcon name="challenge" />再次挑战</a> : challengeUnlocked ? <a href={formatRoute({ kind: 'challenge', chapterId: chapter.id })}><AppIcon name="challenge" />开启章节挑战</a> : '完成本章题目后解锁挑战'}</p>}
        </li>
      })}
    </ol>
  </section>
}
