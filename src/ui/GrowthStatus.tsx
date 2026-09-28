import { useProgress } from '../progress/ProgressProvider'
import { GrowthBuddy } from './GrowthBuddy'

export const GrowthStatus = ({ variant = 'desktop' }: { readonly variant?: 'desktop' | 'compact' }) => {
  const { state, persistenceWarning, clockWarning } = useProgress()
  return <section className={`growth-status growth-status--${variant}`} aria-label="成长状态">
    <p className="growth-status__label">LEARNING STATUS</p>
    <div className="growth-status__metrics">
      <span className="growth-metric growth-metric--xp" aria-label={`累计 ${state.xp} XP`}><GrowthBuddy kind="xp" /><span className="growth-metric__copy"><span aria-hidden="true">XP</span><strong>{variant === 'desktop' ? `${state.xp} XP` : state.xp}</strong></span></span>
      <a className="growth-metric growth-metric--gems" href="#/stats" aria-label={`${state.gems} 宝石，前往学习统计`}><GrowthBuddy kind="gems" /><span className="growth-metric__copy"><span aria-hidden="true">宝石</span><strong>{state.gems}</strong></span></a>
      <span className="growth-metric growth-metric--streak" aria-label={`连续学习 ${state.streak} 天`}><GrowthBuddy kind="streak" /><span className="growth-metric__copy"><span aria-hidden="true">连续</span><strong>{state.streak} 天</strong></span></span>
      <a className="growth-metric growth-metric--freeze" href="#/stats" aria-label={`${state.freezes} 个连续保护，前往冻结兑换`}><GrowthBuddy kind="freeze" /><span className="growth-metric__copy"><span aria-hidden="true">保护</span><strong>{state.freezes}/2</strong></span></a>
    </div>
    {persistenceWarning && <p className="growth-status__warning" role="status">仅本页有效，尚未保存</p>}
    {clockWarning && <p className="growth-status__clock" role="alert">设备日期早于已有记录，请检查系统时间</p>}
  </section>
}
