import { useState, type ReactNode, type Ref } from 'react'
import { createPortal } from 'react-dom'
import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, useDndContext, useDraggable,
  useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent,
} from '@dnd-kit/core'
import { groupForDisplay } from '../composer/composer'
import type { SemanticSlotState, SqlAnswer, TokenPlacement } from '../composer/types'
import type { ClauseKind } from '../course'
import type { ValidationResult } from '../validation/validate-answer'
import { AppIcon } from '../ui/AppIcon'
import { findClauseDropPosition } from './clause-drop-position'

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
  readonly selectedClauseId?: string | null
  readonly ref?: Ref<HTMLElement>
  readonly recentPlacementId?: string | null
  readonly onReorder: (placementId: string, beforePlacementId: string | null) => void
  readonly onRemove: (placementId: string) => void
  readonly onSelectClause?: (clauseId: string) => void
  readonly onSelectSlot: (slot: SemanticSlotState) => void
}

const statusFor = (actualGroupIndex: number, feedback: ValidationResult | null) =>
  feedback?.clauses.find((clause) => clause.actualGroupIndex === actualGroupIndex)?.status

interface ClausePlacementProps {
  readonly placement: TokenPlacement
  readonly disabled: boolean
  readonly recent: boolean
  readonly children: (activator: Pick<ReturnType<typeof useDraggable>, 'attributes' | 'listeners' | 'setNodeRef'>) => ReactNode
}

const ClausePlacement = ({ placement, disabled, recent, children }: ClausePlacementProps) => {
  const { id, token } = placement
  const { setNodeRef: setDropRef } = useDroppable({ id, disabled })
  const draggable = useDraggable({ id, disabled, data: { label: token.label } })
  const { collisions } = useDndContext()
  const hit = collisions?.[0]

  return <div
    ref={setDropRef}
    className="clause-board__placement"
    data-testid="placed-token"
    data-placement-id={id}
    data-dragging={draggable.isDragging || undefined}
    data-recent={recent || undefined}
    data-drop-edge={hit?.id === id ? hit.data?.edge : undefined}
  >
    {children(draggable)}
  </div>
}

const boardAutoScroll = {
  canScroll: (element: Element) => element.classList.contains('clause-board'),
  threshold: { x: 0, y: .22 },
  acceleration: 6,
}

export const ClauseBoard = ({ answer, disabled = false, feedback, selectedSlot, selectedClauseId, ref, recentPlacementId = null, onReorder, onRemove, onSelectClause, onSelectSlot }: ClauseBoardProps) => {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  )
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [selectedPlacementId, setSelectedPlacementId] = useState<string | null>(null)
  const slotsFor = (placement: TokenPlacement) => answer.semanticSlots.filter((slot) => slot.semanticPlacementId === placement.id)

  const collisionDetection: CollisionDetection = ({ active, droppableContainers, droppableRects, pointerCoordinates }) => {
    const board = droppableContainers[0]?.node.current?.closest('.clause-board')
    if (!board || !pointerCoordinates) return []
    const { left, right, top, bottom } = board.getBoundingClientRect()
    const headerBottom = board.querySelector('.clause-board__header')?.getBoundingClientRect().bottom ?? top
    const placements = answer.placements.flatMap(({ id }) => {
      const rect = droppableRects.get(id)
      return rect ? [{ id, ...rect }] : []
    })
    const drop = findClauseDropPosition(placements, String(active.id), pointerCoordinates, {
      left, right, top: Math.max(top, headerBottom, 0), bottom: Math.min(bottom, window.innerHeight),
    })
    return drop ? [{ id: drop.id, data: { edge: drop.edge } }] : []
  }

  const finishDrag = ({ active, collisions }: DragEndEvent) => {
    setDraggingId(null)
    const hit = collisions?.[0]
    if (disabled || !hit) return
    const index = answer.placements.findIndex(({ id }) => id === hit.id)
    if (index === -1) return
    const beforeId = hit.data?.edge === 'after'
      ? answer.placements.slice(index + 1).find(({ id }) => id !== active.id)?.id ?? null
      : answer.placements[index].id
    onReorder(String(active.id), beforeId)
  }

  const groups = groupForDisplay(answer)
  const dragToken = answer.placements.find(({ id }) => id === draggingId)?.token
  const board = <section
    ref={ref}
    tabIndex={0}
    className="clause-board"
    aria-label="答案编辑区"
    data-board-state={feedback ? 'checked' : 'building'}
    data-dragging={draggingId !== null ? 'true' : undefined}
  >
    <div className="clause-board__header">
      <h2><span aria-hidden="true">&gt;_</span>查询管线</h2>
    </div>
    {groups.map((group, groupIndex) => {
      const status = statusFor(groupIndex, feedback)
      const clauseId = group.placements[0].id
      const select = !disabled && group.kind !== 'ungrouped' ? onSelectClause : undefined
      const selectedClause = select !== undefined && selectedClauseId === clauseId
      const label = `${labels[group.kind]} 子句`
      return <section
        tabIndex={-1}
        className="clause-board__group"
        key={clauseId}
        data-clause-index={groupIndex}
        data-clause={group.kind}
        data-clause-status={status ?? 'building'}
        data-selectable={select !== undefined || undefined}
        data-clause-selected={selectedClause || undefined}
        data-error-motion={status !== undefined && status !== 'correct' ? 'clause' : undefined}
        onClick={select && ((event) => {
          if (event.target instanceof Element && !event.target.closest('button')) select(clauseId)
        })}
      >
        <h3>{select
          ? <button className="clause-board__clause-button" type="button" aria-pressed={selectedClause} onClick={() => select(clauseId)}><span>{label}</span></button>
          : <span>{label}</span>}
        </h3>
        {status && <p><AppIcon name={status === 'correct' ? 'check' : 'error'} />{' '}状态：{statusLabels[status]}</p>}
        <div className="clause-board__placements">
          {group.placements.map((placement) => {
            const position = answer.placements.findIndex((candidate) => candidate.id === placement.id)
            const placementContext = `${labels[group.kind]} 子句，第 ${position + 1} 个`
            const slots = slotsFor(placement)
            const selected = !disabled && selectedPlacementId === placement.id
            return <ClausePlacement
              placement={placement}
              key={placement.id}
              disabled={disabled}
              recent={recentPlacementId === placement.id}
            >
              {({ attributes, setNodeRef, listeners }) => <>
                <div
                  className="clause-board__chip sql-token"
                  data-token-kind={placement.token.kind}
                  data-selected={selected || undefined}
                  onBlur={(event) => {
                    if (selected && !event.currentTarget.contains(event.relatedTarget)) setSelectedPlacementId(null)
                  }}
                  onKeyDown={(event) => {
                    if (!selected || event.key !== 'Escape') return
                    event.preventDefault()
                    event.currentTarget.querySelector('button')?.focus({ preventScroll: true })
                    setSelectedPlacementId(null)
                  }}
                >
                  <button
                    ref={setNodeRef}
                    type="button"
                    className="clause-board__token"
                    data-testid="sql-token"
                    aria-label={`${placement.token.label}，${placementContext}`}
                    aria-describedby={disabled ? undefined : attributes['aria-describedby']}
                    aria-pressed={selected}
                    disabled={disabled}
                    {...listeners}
                    onClick={() => setSelectedPlacementId((current) => current === placement.id ? null : placement.id)}
                  >
                    {placement.token.label}
                  </button>
                  {selected && <button
                    type="button"
                    className="clause-board__remove"
                    aria-label={`删除 ${placement.token.label}，${placementContext}`}
                    onClick={(event) => {
                      event.currentTarget.closest<HTMLElement>('.clause-board')?.focus({ preventScroll: true })
                      setSelectedPlacementId(null)
                      onRemove(placement.id)
                    }}
                  >
                    <span aria-hidden="true">×</span>
                  </button>}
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
              </>}
            </ClausePlacement>
          })}
        </div>
        {selectedClause && <span className="clause-board__destination">添加到这里</span>}
      </section>
    })}
    {answer.placements.length === 0 && <p>从令牌库按你的顺序搭建查询。</p>}
  </section>

  return <DndContext
    sensors={sensors}
    collisionDetection={collisionDetection}
    autoScroll={boardAutoScroll}
    onDragStart={({ active }) => setDraggingId(String(active.id))}
    onDragEnd={finishDrag}
    onDragCancel={() => setDraggingId(null)}
    accessibility={{
      screenReaderInstructions: { draggable: '用鼠标拖动令牌，或在触屏上按住后拖动。' },
      announcements: {
        onDragStart: ({ active }) => `正在移动 ${active.data.current?.label}`,
        onDragOver: () => undefined,
        onDragEnd: ({ over }) => over ? '已放下令牌' : '已取消移动',
        onDragCancel: () => '已取消移动',
      },
    }}
  >
    {board}
    {typeof document !== 'undefined' && createPortal(
      <DragOverlay style={{ pointerEvents: 'none' }} dropAnimation={globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? null : undefined}>
        {dragToken && <span aria-hidden="true" className="clause-board__drag-preview sql-token" data-token-kind={dragToken.kind} data-testid="clause-drag-preview">{dragToken.label}</span>}
      </DragOverlay>,
      document.body,
    )}
  </DndContext>
}
