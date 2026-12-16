import { useState, type KeyboardEvent, type Ref } from 'react'
import { groupForDisplay } from '../composer/composer'
import type { SemanticSlotState, SqlAnswer, TokenPlacement } from '../composer/types'
import type { ClauseKind } from '../course'
import type { ValidationResult } from '../validation/validate-answer'
import { AppIcon } from '../ui/AppIcon'
import { SqlToken } from '../ui/SqlToken'

const labels: Record<ClauseKind | 'ungrouped', string> = {
  select: 'SELECT', from: 'FROM', join: 'JOIN', where: 'WHERE', groupBy: 'GROUP BY', having: 'HAVING', orderBy: 'ORDER BY', limit: 'LIMIT', ungrouped: '未归类',
}
const statusLabels = { correct: '正确', missing: '缺少', extra: '多余', token: '令牌不匹配', order: '顺序不正确' } as const

export interface SlotSelection { readonly placementId: string; readonly slotId: string; readonly accepts: readonly import('../course').TokenKind[] }

export interface ClauseBoardProps {
  readonly answer: SqlAnswer
  readonly disabled?: boolean
  readonly feedback: ValidationResult | null
  readonly selectedSlot: SlotSelection | null
  readonly ref?: Ref<HTMLElement>
  readonly onMove: (placementId: string, direction: -1 | 1) => void
  readonly onRemove: (placementId: string) => void
  readonly onSelectSlot: (slot: SemanticSlotState) => void
}

const statusFor = (actualGroupIndex: number, feedback: ValidationResult | null) =>
  feedback?.clauses.find((clause) => clause.actualGroupIndex === actualGroupIndex)?.status

export const ClauseBoard = ({ answer, disabled = false, feedback, selectedSlot, ref, onMove, onRemove, onSelectSlot }: ClauseBoardProps) => {
  const [editingTokens, setEditingTokens] = useState(false)
  const slotsFor = (placement: TokenPlacement) => answer.semanticSlots.filter((slot) => slot.semanticPlacementId === placement.id)
  const handleKey = (event: KeyboardEvent<HTMLDivElement>, placement: TokenPlacement) => {
    if (disabled || !event.altKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
    event.preventDefault()
    onMove(placement.id, event.key === 'ArrowLeft' ? -1 : 1)
  }
  return <section ref={ref} tabIndex={0} className="clause-board" aria-label="答案编辑区" data-board-state={feedback ? 'checked' : 'building'} data-editing-tokens={editingTokens && !disabled || undefined}>
    <div className="clause-board__header">
      <h2><span aria-hidden="true">&gt;_</span>查询管线</h2>
      {!disabled && answer.placements.length > 0 && <button type="button" className="clause-board__edit" aria-pressed={editingTokens} onClick={() => setEditingTokens(!editingTokens)}>
        编辑令牌
      </button>}
    </div>
    {groupForDisplay(answer).map((group, groupIndex) => {
      const status = statusFor(groupIndex, feedback)
      return <section tabIndex={-1} className="clause-board__group" key={`${group.kind}-${groupIndex}`} data-clause-index={groupIndex} data-clause={group.kind} data-clause-status={status ?? 'building'} data-error-motion={status !== undefined && status !== 'correct' ? 'clause' : undefined}>
        <h3>{labels[group.kind]} 子句</h3>{status && <p><AppIcon name={status === 'correct' ? 'check' : 'error'} />{' '}状态：{statusLabels[status]}</p>}
        {group.placements.map((placement) => {
          const position = answer.placements.findIndex((candidate) => candidate.id === placement.id)
          const placementContext = `${labels[group.kind]} 子句，第 ${position + 1} 个`
          return <div className="clause-board__placement" key={placement.id} data-testid="placed-token" data-placement-id={placement.id}>
            <div role="group" tabIndex={disabled ? undefined : 0} onKeyDown={(event) => handleKey(event, placement)} aria-label={`${placement.token.label}，${placementContext}`}>
              <SqlToken token={placement.token} />
            </div>
            {slotsFor(placement).map((slot) => <button key={slot.slot.id} type="button" aria-label={`${placement.token.label}，${placementContext}，槽位 ${slot.slot.id}${slot.value ? `，已填入 ${slot.value.label}` : '，未填充'}`} disabled={disabled} aria-pressed={selectedSlot?.placementId === placement.id && selectedSlot.slotId === slot.slot.id} onClick={() => onSelectSlot(slot)}>
              {slot.value?.label ?? `${slot.slot.id}（选择）`}
            </button>)}
            <div className="clause-board__controls"><button type="button" aria-label={`前移 ${placement.token.label}，${placementContext}`} disabled={disabled || position === 0} onClick={() => onMove(placement.id, -1)}><AppIcon name="arrow-left" /><span className="visually-hidden">前移 {placement.token.label}</span></button>
            <button type="button" aria-label={`后移 ${placement.token.label}，${placementContext}`} disabled={disabled || position === answer.placements.length - 1} onClick={() => onMove(placement.id, 1)}><AppIcon name="arrow-right" /><span className="visually-hidden">后移 {placement.token.label}</span></button>
            <button type="button" aria-label={`删除 ${placement.token.label}，${placementContext}`} disabled={disabled} onClick={() => onRemove(placement.id)}><AppIcon name="remove" /><span className="visually-hidden">删除 {placement.token.label}</span></button></div>
          </div>
        })}
      </section>
    })}
    {answer.placements.length === 0 && <p>从令牌库按你的顺序搭建查询。</p>}
  </section>
}
