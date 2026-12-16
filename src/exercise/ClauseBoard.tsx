import { useRef, useState, type PointerEvent as ReactPointerEvent, type Ref } from 'react'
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
  readonly recentPlacementId?: string | null
  readonly onReorder: (placementId: string, beforePlacementId: string | null) => void
  readonly onRemove: (placementId: string) => void
  readonly onSelectSlot: (slot: SemanticSlotState) => void
}

interface DragState {
  readonly pointerId: number
  readonly placementId: string
  readonly captureTarget: HTMLElement
  beforeId: string | null
}

const statusFor = (actualGroupIndex: number, feedback: ValidationResult | null) =>
  feedback?.clauses.find((clause) => clause.actualGroupIndex === actualGroupIndex)?.status

export const ClauseBoard = ({ answer, disabled = false, feedback, selectedSlot, ref, recentPlacementId = null, onReorder, onRemove, onSelectSlot }: ClauseBoardProps) => {
  const dragRef = useRef<DragState | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropBeforeId, setDropBeforeId] = useState<string | null | undefined>(undefined)
  const slotsFor = (placement: TokenPlacement) => answer.semanticSlots.filter((slot) => slot.semanticPlacementId === placement.id)

  const startDrag = (placement: TokenPlacement, event: ReactPointerEvent<HTMLElement>) => {
    if (disabled || dragRef.current) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const target = event.target instanceof Element ? event.target : null
    if (event.pointerType !== 'mouse' && !target?.closest('.clause-board__drag-handle')) return
    if (target?.closest('button')) return
    event.preventDefault()
    const captureTarget = event.currentTarget
    try {
      captureTarget.setPointerCapture(event.pointerId)
    } catch {
      // Synthetic events in tests may not support pointer capture.
    }
    const placementIndex = answer.placements.findIndex((candidate) => candidate.id === placement.id)
    const beforeId = answer.placements[placementIndex + 1]?.id ?? null
    dragRef.current = { pointerId: event.pointerId, placementId: placement.id, captureTarget, beforeId }
    setDraggingId(placement.id)
    setDropBeforeId(beforeId)
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    event.preventDefault()
    const board = event.currentTarget
    const boardRect = board.getBoundingClientRect()
    if (event.clientY < boardRect.top + 48) board.scrollTop -= 10
    else if (event.clientY > boardRect.bottom - 48) board.scrollTop += 10
    const candidates = Array.from(board.querySelectorAll<HTMLElement>('[data-testid="placed-token"]'))
      .filter((element) => element.dataset.placementId !== drag.placementId)
    let beforeId: string | null = null
    for (const element of candidates) {
      const rect = element.getBoundingClientRect()
      const isBefore = event.clientY < rect.top || (event.clientY <= rect.bottom && event.clientX < rect.left + rect.width / 2)
      if (isBefore) {
        beforeId = element.dataset.placementId ?? null
        break
      }
    }
    if (beforeId !== drag.beforeId) {
      drag.beforeId = beforeId
      setDropBeforeId(beforeId)
    }
  }

  const finishDrag = (event: ReactPointerEvent<HTMLElement>, commit: boolean) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    try {
      if (drag.captureTarget.hasPointerCapture(event.pointerId)) drag.captureTarget.releasePointerCapture(event.pointerId)
    } catch {
      // Ignore browsers or tests without pointer capture support.
    }
    setDraggingId(null)
    setDropBeforeId(undefined)
    if (commit && !disabled) onReorder(drag.placementId, drag.beforeId)
  }

  const groups = groupForDisplay(answer)
  return <section
    ref={ref}
    tabIndex={0}
    className="clause-board"
    aria-label="答案编辑区"
    data-board-state={feedback ? 'checked' : 'building'}
    data-dragging={draggingId !== null ? 'true' : undefined}
    onPointerMove={handlePointerMove}
    onPointerUp={(event) => finishDrag(event, true)}
    onPointerCancel={(event) => finishDrag(event, false)}
  >
    <div className="clause-board__header">
      <h2><span aria-hidden="true">&gt;_</span>查询管线</h2>
      {!disabled && answer.placements.length > 0 && <p className="clause-board__hint">拖动令牌调整顺序</p>}
    </div>
    {groups.map((group, groupIndex) => {
      const status = statusFor(groupIndex, feedback)
      const isLastGroup = groupIndex === groups.length - 1
      return <section tabIndex={-1} className="clause-board__group" key={`${group.kind}-${groupIndex}`} data-clause-index={groupIndex} data-clause={group.kind} data-clause-status={status ?? 'building'} data-error-motion={status !== undefined && status !== 'correct' ? 'clause' : undefined}>
        <h3>{labels[group.kind]} 子句</h3>
        {status && <p><AppIcon name={status === 'correct' ? 'check' : 'error'} />{' '}状态：{statusLabels[status]}</p>}
        <div className="clause-board__placements">
          {group.placements.map((placement) => {
            const position = answer.placements.findIndex((candidate) => candidate.id === placement.id)
            const placementContext = `${labels[group.kind]} 子句，第 ${position + 1} 个`
            const slots = slotsFor(placement)
            return <div
              className="clause-board__placement"
              key={placement.id}
              data-testid="placed-token"
              data-placement-id={placement.id}
              data-dragging={draggingId === placement.id ? 'true' : undefined}
              data-recent={recentPlacementId === placement.id ? 'true' : undefined}
            >
              {draggingId !== null && dropBeforeId === placement.id && <span className="clause-board__drop-line" aria-hidden="true" />}
              <span
                className="clause-board__drag-handle"
                aria-hidden="true"
                onPointerDown={(event) => startDrag(placement, event)}
              />
              <div
                role="group"
                tabIndex={disabled ? undefined : 0}
                className="clause-board__token"
                onPointerDown={(event) => startDrag(placement, event)}
                aria-label={`${placement.token.label}，${placementContext}`}
              >
                <SqlToken token={placement.token} />
              </div>
              {slots.map((slot, slotIndex) => <button
                key={slot.slot.id}
                type="button"
                className="clause-board__slot"
                aria-label={`${placement.token.label}，${placementContext}，槽位 ${slot.slot.id}${slot.value ? `，已填入 ${slot.value.label}` : '，未填充'}`}
                disabled={disabled}
                aria-pressed={selectedSlot?.placementId === placement.id && selectedSlot.slotId === slot.slot.id}
                onClick={() => onSelectSlot(slot)}
              >
                {slot.value?.label ?? (slots.length > 1 ? `选择值 ${slotIndex + 1}` : '选择值')}
              </button>)}
              <div className="clause-board__controls">
                <button type="button" className="clause-board__remove" aria-label={`删除 ${placement.token.label}，${placementContext}`} disabled={disabled} onClick={() => onRemove(placement.id)}><AppIcon name="remove" /><span className="visually-hidden">删除 {placement.token.label}</span></button>
              </div>
            </div>
          })}
          {isLastGroup && draggingId !== null && dropBeforeId === null && <span className="clause-board__drop-line clause-board__drop-line--end" aria-hidden="true" />}
        </div>
      </section>
    })}
    {answer.placements.length === 0 && <p>从令牌库按你的顺序搭建查询。</p>}
  </section>
}
