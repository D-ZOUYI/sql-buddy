import { useProgress } from '../progress/ProgressProvider'
import { GrowthBuddy } from './GrowthBuddy'

export const GrowthStatus = ({ variant = 'desktop' }: { readonly variant?: 'desktop' | 'compact' }) => {
  const { state, persistenceWarning, clockWarning } = useProgress()
  return <section className={`growth-status growth-status--${variant}`} aria-label="成长状态">
    <h2 className="growth-status__label">成长状态</h2>
    <div className="growth-status__metrics">
      <span className="growth-metric growth-metric--xp" aria-label={`累计 ${state.xp} XP`}>
        <span className="growth-metric__label" aria-hidden="true">{variant === 'desktop' ? '经验' : 'XP'}</span>
        <span className="growth-metric__buddy"><GrowthBuddy kind="xp" /></span>
        <strong className="growth-metric__value">{variant === 'desktop' ? `${state.xp} XP` : state.xp}</strong>
      </span>
      <a className="growth-metric growth-metric--gems" href="#/stats" aria-label={`${state.gems} 宝石，前往学习统计`}>
        <span className="growth-metric__label" aria-hidden="true">宝石</span>
        <span className="growth-metric__buddy"><GrowthBuddy kind="gems" /></span>
        <strong className="growth-metric__value">{state.gems}</strong>
      </a>
      <span className="growth-metric growth-metric--streak" aria-label={`连续学习 ${state.streak} 天`}>
        <span className="growth-metric__label" aria-hidden="true">连续</span>
        <span className="growth-metric__buddy"><GrowthBuddy kind="streak" /></span>
        <strong className="growth-metric__value">{state.streak} 天</strong>
      </span>
      <a className="growth-metric growth-metric--freeze" href="#/stats" aria-label={`${state.freezes} 个连续保护，前往冻结兑换`}>
        <span className="growth-metric__label" aria-hidden="true">保护</span>
        <span className="growth-metric__buddy"><GrowthBuddy kind="freeze" /></span>
        <strong className="growth-metric__value">{state.freezes}/2</strong>
      </a>
    </div>
    {persistenceWarning && <p className="growth-status__warning" role="status">仅本页有效，尚未保存</p>}
    {clockWarning && <p className="growth-status__clock" role="alert">设备日期早于已有记录，请检查系统时间</p>}
  </section>
}
