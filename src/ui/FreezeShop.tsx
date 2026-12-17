import { useState } from 'react'
import { useProgress } from '../progress/ProgressProvider'
import { progressErrorMessage } from '../progress/error-message'
import type { PurchaseReason } from '../progress/growth/types'
import { GrowthBuddy } from './GrowthBuddy'
import { PressableButton } from './PressableButton'

const messages: Record<PurchaseReason, string> = {
  purchased: '兑换成功，关键时刻会自动保护连续记录。',
  'already-processed': '这笔兑换已处理，没有重复扣除宝石。',
  'inventory-full': '库存已满，最多可持有 2 个连续保护。',
  'insufficient-gems': '宝石不足，完成每日学习可以继续积攒。',
}

let fallbackActionSequence = 0
const purchaseActionId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  fallbackActionSequence += 1
  return `freeze-${Date.now()}-${fallbackActionSequence}`
}

export const FreezeShop = () => {
  const { state, actions, readOnly } = useProgress()
  const [purchasing, setPurchasing] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [purchaseCelebration, setPurchaseCelebration] = useState(0)
  const full = state.freezes >= 2
  const shortfall = Math.max(0, 50 - state.gems)
  const disabled = readOnly || purchasing || full || shortfall > 0
  const buttonLabel = full ? '连续保护库存已满' : shortfall > 0 ? '宝石不足，无法兑换' : '兑换 1 个连续保护'

  const purchase = async () => {
    if (disabled) return
    setPurchasing(true)
    setMessage(null)
    try {
      const result = await actions.purchaseFreeze(purchaseActionId())
      setMessage(messages[result.reason])
      if (result.reason === 'purchased') setPurchaseCelebration((count) => count + 1)
    } catch (error) {
      setMessage(progressErrorMessage(error))
    } finally {
      setPurchasing(false)
    }
  }

  return <section className="freeze-shop" aria-labelledby="freeze-shop-title">
    <div className="freeze-shop__icon"><GrowthBuddy key={purchaseCelebration} kind="freeze" motion={purchaseCelebration > 0 ? 'shield' : 'idle'} label="连续保护搭子" /></div>
    <div className="freeze-shop__copy">
      <p className="freeze-shop__eyebrow">STREAK_INSURANCE</p>
      <h2 id="freeze-shop-title">连续保护</h2>
      <p>漏学一天时自动消耗，连续天数不会中断。最多持有 2 个。</p>
      <p className="freeze-shop__balance"><span>现有 {state.freezes}/2</span><span>价格 50 宝石</span></p>
      {!full && shortfall > 0 && <p className="freeze-shop__shortfall">还差 {shortfall} 宝石</p>}
      {full && <p className="freeze-shop__shortfall">保护库存已满</p>}
      {message && <p className="freeze-shop__message" role="status">{message}</p>}
    </div>
    <PressableButton className="freeze-shop__button" tone="primary" disabled={disabled} onClick={() => void purchase()}>
      {purchasing ? '兑换中…' : buttonLabel}
    </PressableButton>
  </section>
}
