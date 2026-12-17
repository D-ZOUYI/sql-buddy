import { useId } from 'react'
import { formatRoute } from '../app/hash-route'
import { useReviewPlan } from '../progress/review/use-review-plan'
import { AppIcon } from './AppIcon'
import { DifficultyBadge } from './DifficultyBadge'
import { PressableButton } from './PressableButton'

const RECOMMENDATION_LIMIT = 5

export const SmartReviewSummary = () => {
  const { plan, today } = useReviewPlan()
  const id = useId()
  const next = plan.upcoming[0]
  return <section className="smart-review-summary" aria-labelledby={`${id}-title`}>
    <AppIcon name="review" className="smart-review-summary__icon" />
    <div className="smart-review-summary__copy"><h2 id={`${id}-title`}>今日复习</h2>
      <p>{plan.due.length > 0 ? `${plan.due.length} 道题到期，先巩固错题和之前学过的内容。`
        : next ? `今天没有到期题目，下次复习：${next.dueOn}。`
        : '先完成一道题，系统会为你安排后续复习。'}</p>
      <span className="smart-review-summary__date">北京时间 <time dateTime={today}>{today}</time></span>
    </div>
    <PressableButton href="#/mistakes" tone="secondary" action="smart-review" icon="arrow-right">查看复习安排</PressableButton>
  </section>
}

export const SmartReviewSchedule = () => {
  const { plan, today, readOnly } = useReviewPlan()
  const id = useId()
  const due = plan.due.slice(0, RECOMMENDATION_LIMIT)
  const upcoming = plan.upcoming.slice(0, RECOMMENDATION_LIMIT)
  const remaining = plan.due.length - due.length
  return <section className="smart-review-schedule" aria-labelledby={`${id}-title`}>
    <header className="smart-review-schedule__header"><div><h2 id={`${id}-title`} className="heading-with-icon"><AppIcon name="calendar" />智能复习</h2>
      <p>{plan.due.length > 0 ? `今天有 ${plan.due.length} 道题到期，优先巩固错题。`
        : upcoming.length > 0 ? '今天没有到期题目，接下来的安排在下方。'
        : '先完成一道题，再按安排回来复习。'}</p></div><time className="smart-review-schedule__date" dateTime={today}>{today}</time></header>
    {readOnly && <p className="smart-review-schedule__offline">离线可浏览复习安排，恢复连接后才能提交。</p>}
    {due.length > 0 && <ol className="smart-review-list" aria-label="今日推荐复习">{due.map((item) => <li key={item.question.id}>
      <a href={formatRoute({ kind: 'exercise', source: 'mistakes', chapterId: item.chapter.id, questionId: item.question.id })} aria-label={`复习 ${item.question.title}`} aria-describedby={`${id}-${item.question.id}-reason ${id}-${item.question.id}-difficulty`}>
        <span className="smart-review-list__title"><span>{item.question.title}</span><DifficultyBadge difficulty={item.question.difficulty} id={`${id}-${item.question.id}-difficulty`} /></span>
        <span className="smart-review-list__meta" id={`${id}-${item.question.id}-reason`}><span className="smart-review-reason" data-reason={item.reason}>{item.reason === 'mistake' ? '错题巩固' : '间隔复习'}</span><span>{item.overdueDays > 0 ? `逾期 ${item.overdueDays} 天` : '今天到期'}</span><span>安排日期 <time dateTime={item.dueOn}>{item.dueOn}</time></span></span>
      </a>
    </li>)}</ol>}
    {remaining > 0 && <p className="smart-review-schedule__remaining">另有 {remaining} 道题到期，完成后自动补充到推荐列表。</p>}
    {upcoming.length > 0 && <section className="smart-review-upcoming" aria-label="接下来的复习"><h3>接下来的复习</h3><ul>{upcoming.map((item) => <li key={item.question.id}><span>{item.question.title}</span><time dateTime={item.dueOn}>{item.dueOn}</time></li>)}</ul></section>}
    <details className="smart-review-explanation"><summary>复习怎么安排？</summary><p>首次正确完成后，次日回来练习。根据跨日正确记录，复习间隔逐步变为 1、3、7、14、30 天；同日重复提交不会提高阶段。待复习错题按最近记录的次日安排。查看列表不会增加积分或标记掌握，正确提交仍按原规则奖励。</p></details>
  </section>
}
