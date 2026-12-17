import type { ProgressState } from '../progress/types'
import { AppIcon } from './AppIcon'
import { PressableButton } from './PressableButton'
import { ProgressBar } from './ProgressBar'

export interface TodayLearningCardProps {
  readonly state: ProgressState
  readonly practiceHref: string
}

export const TodayLearningCard = ({ state, practiceHref }: TodayLearningCardProps) => {
  const todayLearned = state.activity[state.lastObservedDate]?.kind === 'learned'
  const completedMilestone = todayLearned && state.streak > 0 && state.streak % 7 === 0
  const progress = completedMilestone ? 7 : state.streak % 7
  const nextMilestone = completedMilestone
    ? state.streak + 7
    : state.streak + (7 - state.streak % 7)
  const remaining = nextMilestone - state.streak
  return <section className="today-learning" aria-labelledby="today-learning-title" data-today-state={todayLearned ? 'complete' : 'pending'}>
    <div className="today-learning__copy">
      <p className="page-kicker">DAILY QUERY</p>
      <h2 id="today-learning-title" className="heading-with-icon"><AppIcon name={todayLearned ? 'complete' : 'calendar'} />{todayLearned ? '今天已打卡' : '今天还差一次正确完成'}</h2>
      <p>{completedMilestone
        ? `${state.streak} 天里程碑已达成 · 下一个是 ${nextMilestone} 天`
        : `再坚持 ${remaining} 天，到达 ${nextMilestone} 天里程碑`}</p>
    </div>
    <div className="today-learning__progress">
      <ProgressBar label="连续里程碑进度" value={progress} total={7} />
      <span>{progress}/7</span>
    </div>
    <PressableButton href={practiceHref} tone={todayLearned ? 'secondary' : 'primary'} action="daily-practice" icon="practice">
      {todayLearned ? '再练一道' : '开始今日练习'}
    </PressableButton>
  </section>
}
