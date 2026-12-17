import { useId, useMemo, useState } from 'react'
import { formatRoute } from '../app/hash-route'
import { useProgress } from '../progress/ProgressProvider'
import { buildDailyQuests } from '../progress/quests/daily-quests'
import { useBeijingDate } from '../progress/use-beijing-date'
import { AppIcon } from './AppIcon'
import { GrowthBuddy } from './GrowthBuddy'
import { PressableButton } from './PressableButton'
import { ProgressBar } from './ProgressBar'

interface ClaimNotice {
  readonly date: string
  readonly text: string
  readonly error: boolean
}

export const DailyQuests = () => {
  const { state, actions, readOnly, persistencePending } = useProgress()
  const today = useBeijingDate()
  const plan = useMemo(() => buildDailyQuests(state, today), [state, today])
  const id = useId()
  const [claiming, setClaiming] = useState(false)
  const [notice, setNotice] = useState<ClaimNotice | null>(null)
  const currentNotice = notice?.date === today ? notice : null
  const clockBehind = today < state.lastObservedDate
  const disabled = !plan.ready || plan.claimed || readOnly || claiming || persistencePending || clockBehind
  const buttonLabel = plan.claimed ? '今日奖励已领取' : claiming ? '领取中…' : plan.ready ? `领取 ${plan.rewardGems} 宝石` : '完成任务后领取'

  const claim = async () => {
    if (disabled) return
    setClaiming(true)
    setNotice(null)
    try {
      const result = await actions.claimDailyQuests()
      const text = result.reason === 'claimed' ? `已领取 ${result.gems} 宝石`
        : result.reason === 'already-claimed' ? '今日奖励已领取，没有重复发放。'
        : result.reason === 'not-ready' ? '进度已更新，完成两项任务后再领取。'
        : '设备时间异常，请校准时间后重试。'
      setNotice({ date: today, text, error: result.reason === 'clock-backward' || result.reason === 'invalid-date' })
    } catch {
      setNotice({ date: today, text: '奖励未确认，请重试。若已保存，重试不会重复发放。', error: true })
    } finally {
      setClaiming(false)
    }
  }

  return <section className="daily-quests" aria-labelledby={`${id}-title`} data-quest-state={plan.claimed ? 'claimed' : plan.ready ? 'ready' : 'pending'}>
    <header className="daily-quests__header">
      <div><p className="page-kicker">SMALL STEPS, EVERY DAY</p><h2 id={`${id}-title`} className="heading-with-icon"><AppIcon name="calendar" />每日任务</h2></div>
      <time dateTime={today}>{today} · 北京时间</time>
    </header>
    <p className="daily-quests__intro">{plan.reviewMode === 'review' ? '复习题也计入上面的两道题，两项达成即可领奖。' : '暂无历史复习内容，今天先做新题；同一道题可计入两项任务。'}</p>
    <ol className="daily-quests__tasks" aria-label="今日学习任务">
      {plan.tasks.map((task) => <li key={task.id} className="daily-quests__task" data-complete={task.complete}>
        <span className="daily-quests__task-icon"><AppIcon name={task.complete ? 'check' : task.id === 'practice' ? 'practice' : 'review'} /></span>
        <div className="daily-quests__task-copy">
          <h3>{task.label}</h3>
          <div className="daily-quests__progress"><ProgressBar label={`任务进度：${task.label}`} value={task.count} total={task.target} /><span aria-hidden="true">{task.count}/{task.target}</span></div>
        </div>
        {task.complete ? <span className="daily-quests__done"><AppIcon name="check" />已完成</span>
          : task.recommended ? <PressableButton tone="secondary" className="daily-quests__start" href={formatRoute({ kind: 'exercise', chapterId: task.recommended.chapterId, questionId: task.recommended.questionId })}>
            {task.id === 'practice' ? '开始练习' : plan.reviewMode === 'review' ? '开始复习' : '开始新题'}
          </PressableButton> : <span className="daily-quests__done">暂无可练题目</span>}
      </li>)}
    </ol>
    <footer className="daily-quests__footer">
      <div className="daily-quests__reward"><GrowthBuddy kind="gems" motion={currentNotice && !currentNotice.error && plan.claimed ? 'reward' : 'none'} />
        <div><span>今日任务奖励</span><strong>{plan.rewardGems} 宝石</strong></div>
      </div>
      <PressableButton tone={plan.ready && !plan.claimed ? 'primary' : 'secondary'} action="daily-quest-claim" disabled={disabled} onClick={() => void claim()} icon={plan.claimed ? 'check' : undefined}>{buttonLabel}</PressableButton>
    </footer>
    {currentNotice && <p className="daily-quests__notice" role={currentNotice.error ? 'alert' : 'status'}>{currentNotice.text}</p>}
    {clockBehind && <p className="daily-quests__note">设备时间早于账号记录，请校准时间后领取。</p>}
    <p className="daily-quests__note">{readOnly ? '离线只展示已同步进度，连接后才能领取。' : '每天 00:00 重置 · 奖励需当天领取 · 原有每日打卡奖励不变。'}</p>
  </section>
}
