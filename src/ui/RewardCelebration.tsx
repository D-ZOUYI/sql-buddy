import type { RewardReceipt } from '../progress/growth/types'
import { GrowthBuddy } from './GrowthBuddy'

const SPARK_CLASSES = ['reward-spark--one', 'reward-spark--two', 'reward-spark--three'] as const

export interface RewardCelebrationProps {
  readonly receipt: RewardReceipt
}

export const RewardCelebration = ({ receipt }: RewardCelebrationProps) => {
  const gemReward = receipt.dailyGems + receipt.milestoneGems

  if (receipt.xp === 0 && receipt.dailyGems === 0 && receipt.milestoneGems === 0 && !receipt.newLearningDay) return null

  return <div className="reward-celebration" data-reward-celebration data-testid="reward-celebration" aria-hidden="true">
    {receipt.xp > 0 && <div className="reward-pop reward-pop--xp" data-reward-kind="xp"><GrowthBuddy kind="xp" motion="reward" /><span>+{receipt.xp} XP</span></div>}
    {gemReward > 0 && <div className="reward-pop reward-pop--gems" data-reward-kind="gems"><GrowthBuddy kind="gems" motion="reward" /><span>+{gemReward} 宝石</span></div>}
    {receipt.milestoneGems > 0 && <div className="reward-pop reward-pop--streak" data-reward-kind="streak"><GrowthBuddy kind="streak" motion="milestone" /><span>连续 {receipt.streakAfter} 天</span></div>}
    {SPARK_CLASSES.map((sparkClass) => <span className={`reward-spark ${sparkClass}`} data-reward-spark aria-hidden="true" key={sparkClass} />)}
  </div>
}
