import { useEffect, useState } from 'react'
import { chapterById, isAccessibleQuestion, isChapterChallengeUnlocked } from '../course/selectors'
import { AppShell } from '../layout/AppShell'
import { LearnPage } from '../pages/LearnPage'
import { MistakesPage } from '../pages/MistakesPage'
import { PracticePage, defaultPracticeFilters, type PracticeFilters } from '../pages/PracticePage'
import { StatsPage } from '../pages/StatsPage'
import { ExercisePage } from '../pages/ExercisePage'
import { deriveChapterChallenge } from '../exercise/challenge'
import type { SqlAnswer } from '../composer/types'
import { useProgress } from '../progress/ProgressProvider'
import { formatRoute, navigateToRoute, readHashRoute, subscribeToHashRoute, type AppRoute } from './hash-route'

const learnRoute: AppRoute = { kind: 'learn' }
let challengeAttemptCounter = 0
const nextChallengeAttemptSeed = (): string => `${Date.now()}-${++challengeAttemptCounter}`
const challengeSeedForSession = (chapterId: string): string => {
  const key = `sql-buddy-challenge-seed-${chapterId}`
  if (typeof window === 'undefined') return `server-${chapterId}`
  try {
    const existing = window.sessionStorage.getItem(key)
    if (existing) return existing
    const seed = nextChallengeAttemptSeed()
    window.sessionStorage.setItem(key, seed)
    return seed
  } catch {
    return nextChallengeAttemptSeed()
  }
}
const ReturnToLearning = () => <a href="#/learn">返回学习路径</a>
const LockedExercise = () => <section data-page="locked-exercise"><h1>这一关还未解锁</h1><p>先完成前面的章节挑战，再继续推进。</p><ReturnToLearning /></section>
const LockedChallenge = () => <section data-page="locked-challenge"><h1>挑战尚未解锁</h1><p>本章解锁且常规题全部完成后，即可开启挑战。</p><ReturnToLearning /></section>
const normalizeRoute = (route: AppRoute | null): AppRoute => {
  if (route === null) return learnRoute
  if (route.kind === 'exercise') return chapterById(route.chapterId)?.questions.some((question) => question.id === route.questionId) ? route : learnRoute
  if (route.kind === 'challenge') return chapterById(route.chapterId) ? route : learnRoute
  return route
}

interface RouteContentProps {
  readonly route: AppRoute
  readonly exitHref: string
  readonly practiceFilters: PracticeFilters
  readonly setPracticeFilters: (filters: PracticeFilters) => void
  readonly drafts: Readonly<Record<string, SqlAnswer | undefined>>
  readonly saveDraft: (key: string, answer: SqlAnswer | undefined) => void
}

const RouteContent = ({ route, exitHref, practiceFilters, setPracticeFilters, drafts, saveDraft }: RouteContentProps) => {
  const { state } = useProgress()
  if (route.kind === 'learn') return <LearnPage />
  if (route.kind === 'practice') return <PracticePage filters={practiceFilters} onFiltersChange={setPracticeFilters} />
  if (route.kind === 'mistakes') return <MistakesPage />
  if (route.kind === 'stats') return <StatsPage />
  if (route.kind === 'exercise') {
    const chapter = chapterById(route.chapterId)
    const question = chapter?.questions.find((item) => item.id === route.questionId)
    if (!chapter || !question) return <LearnPage />
    const canPracticeEarly = route.source === 'practice' || (route.source === 'mistakes' && state.mistakes[question.id] !== undefined)
    if (!canPracticeEarly && !isAccessibleQuestion(state, route.chapterId, route.questionId)) return <LockedExercise />
    const draftKey = formatRoute({ kind: 'exercise', chapterId: chapter.id, questionId: question.id })
    return <ExercisePage key={formatRoute(route)} question={question} chapterId={chapter.id} returnTo={route.source} exitHref={exitHref} initialAnswer={drafts[draftKey]} onDraftChange={(answer) => saveDraft(draftKey, answer)} />
  }
  if (route.kind !== 'challenge') return <LearnPage />
  const chapter = chapterById(route.chapterId)
  if (!chapter) return <LearnPage />
  if (!isChapterChallengeUnlocked(state, route.chapterId)) return <LockedChallenge />
  const challenge = deriveChapterChallenge(chapter)
  if (!challenge.question || !challenge.baseQuestion) return <section data-page="challenge-error"><h1>挑战配置无法加载</h1><p>章节 ID：{chapter.id}</p><p>题目 ID：{chapter.questions.at(-1)?.id ?? '未知'}</p><ReturnToLearning /></section>
  const key = formatRoute(route)
  return <ExercisePage key={key} question={challenge.question} chapterId={chapter.id} mode="challenge" challengeSeed={challengeSeedForSession(chapter.id)} exitHref={exitHref} initialAnswer={drafts[key]} onDraftChange={(answer) => saveDraft(key, answer)} />
}

export interface LearningRouterProps {
  readonly statusMessage?: string | null
}

export const LearningRouter = ({ statusMessage = null }: LearningRouterProps = {}) => {
  const [{ route, exitHref }, setNavigation] = useState(() => ({ route: normalizeRoute(readHashRoute()), exitHref: '#/learn' }))
  const [practiceFilters, setPracticeFilters] = useState(defaultPracticeFilters)
  const [drafts, setDrafts] = useState<RouteContentProps['drafts']>({})
  const { actions, readOnly } = useProgress()
  useEffect(() => subscribeToHashRoute((next) => setNavigation((previous) => {
    const from = previous.route.kind
    const nextExit = from === 'practice' || from === 'mistakes' || from === 'stats'
      ? formatRoute(previous.route)
      : from === 'exercise' || from === 'challenge' ? previous.exitHref : '#/learn'
    return { route: normalizeRoute(next), exitHref: nextExit }
  })), [])
  useEffect(() => { if (!readOnly) void actions.setLastRoute(formatRoute(route)).catch(() => undefined) }, [actions, readOnly, route])
  useEffect(() => { if (formatRoute(normalizeRoute(readHashRoute())) !== window.location.hash) navigateToRoute(route, true) }, [route])
  return <AppShell routeKind={route.kind}>
    {statusMessage !== null ? <p role="status" aria-live="polite" className="app-route-status">{statusMessage}</p> : null}
    <RouteContent route={route} exitHref={exitHref} practiceFilters={practiceFilters} setPracticeFilters={setPracticeFilters} drafts={drafts} saveDraft={(key, answer) => setDrafts((current) => ({ ...current, [key]: answer }))} />
  </AppShell>
}
