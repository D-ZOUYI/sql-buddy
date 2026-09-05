import { useProgress } from '../progress/ProgressProvider'

export const GrowthStatus = ({ variant = 'desktop' }: { readonly variant?: 'desktop' | 'compact' }) => {
  const { state, persistenceWarning, clockWarning } = useProgress()
  return <section className={`growth-status growth-status--${variant}`} aria-label="成长状态">
    <p className="growth-status__label">LEARNING STATUS</p>
    <div className="growth-status__metrics">
      <span className="growth-metric growth-metric--xp" aria-label={`累计 ${state.xp} XP`}><span aria-hidden="true">XP</span><strong>{variant === 'desktop' ? `${state.xp} XP` : state.xp}</strong></span>
      <a className="growth-metric growth-metric--gems" href="#/stats" aria-label={`${state.gems} 宝石，前往学习统计`}><span aria-hidden="true">◆</span><strong>{state.gems}</strong></a>
      <span className="growth-metric growth-metric--streak" aria-label={`连续学习 ${state.streak} 天`}><span aria-hidden="true">✦</span><strong>{state.streak}</strong></span>
      <a className="growth-metric growth-metric--freeze" href="#/stats" aria-label={`${state.freezes} 个连续保护，前往冻结兑换`}><span aria-hidden="true">◇</span><strong>{state.freezes}/2</strong></a>
    </div>
    {persistenceWarning && <p className="growth-status__warning" role="status">仅本页有效，尚未保存</p>}
    {clockWarning && <p className="growth-status__clock" role="alert">设备日期早于已有记录，请检查系统时间</p>}
  </section>
}
