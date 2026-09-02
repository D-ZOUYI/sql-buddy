import { useEffect, useState } from 'react'
import { chapterById, isAccessibleQuestion, isChapterChallengeUnlocked } from '../course/selectors'
import { AppShell } from '../layout/AppShell'
import { LearnPage } from '../pages/LearnPage'
import { MistakesPage } from '../pages/MistakesPage'
import { PracticePage } from '../pages/PracticePage'
import { StatsPage } from '../pages/StatsPage'
import { ExercisePage } from '../pages/ExercisePage'
import { ProgressProvider, useProgress } from '../progress/ProgressProvider'
import { formatRoute, navigateToRoute, readHashRoute, subscribeToHashRoute, type AppRoute } from './hash-route'

const learnRoute: AppRoute = { kind: 'learn' }
const ReturnToLearning = () => <a href="#/learn">返回学习路径</a>
const LockedExercise = () => <section data-page="locked-exercise"><h1>这一关还未解锁</h1><p>先完成前面的章节挑战，再继续推进。</p><ReturnToLearning /></section>
const LockedChallenge = () => <section data-page="locked-challenge"><h1>挑战尚未解锁</h1><p>完成本章所有题目后即可开启挑战。</p><ReturnToLearning /></section>
const normalizeRoute = (route: AppRoute | null): AppRoute => {
  if (route === null) return learnRoute
  if (route.kind === 'exercise') return chapterById(route.chapterId)?.questions.some((question) => question.id === route.questionId) ? route : learnRoute
  if (route.kind === 'challenge') return chapterById(route.chapterId) ? route : learnRoute
  return route
}

const RouteContent = ({ route }: { readonly route: AppRoute }) => {
  const { state } = useProgress()
  if (route.kind === 'learn') return <LearnPage />
  if (route.kind === 'practice') return <PracticePage />
  if (route.kind === 'mistakes') return <MistakesPage />
  if (route.kind === 'stats') return <StatsPage />
  if (route.kind === 'exercise') {
    const chapter = chapterById(route.chapterId)
    const question = chapter?.questions.find((item) => item.id === route.questionId)
    if (!chapter || !question) return <LearnPage />
    if (!isAccessibleQuestion(state, route.chapterId, route.questionId)) return <LockedExercise />
    return <ExercisePage key={`${chapter.id}:${question.id}`} question={question} chapterId={chapter.id} />
  }
  const chapter = chapterById(route.chapterId)
  if (!chapter) return <LearnPage />
  if (!isChapterChallengeUnlocked(state, route.chapterId)) return <LockedChallenge />
  return <section data-page="challenge-placeholder"><h1>{chapter.title}挑战</h1><p>挑战编辑器将在下一步接入。</p><ReturnToLearning /></section>
}

const Router = () => {
  const [route, setRoute] = useState<AppRoute>(() => normalizeRoute(readHashRoute()))
  const { actions } = useProgress()
  useEffect(() => subscribeToHashRoute((next) => setRoute(normalizeRoute(next))), [])
  useEffect(() => { actions.setLastRoute(formatRoute(route)) }, [actions, route])
  useEffect(() => { if (formatRoute(normalizeRoute(readHashRoute())) !== window.location.hash) navigateToRoute(route, true) }, [route])
  return <AppShell routeKind={route.kind}><RouteContent route={route} /></AppShell>
}

export const App = () => <ProgressProvider><Router /></ProgressProvider>
