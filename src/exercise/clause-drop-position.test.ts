import { describe, expect, it } from 'vitest'
import { findClauseDropPosition } from './clause-drop-position'

const viewport = { left: 0, top: 40, right: 320, bottom: 190 }
const placements = [
  { id: 'select', left: 60, right: 100, top: 52, bottom: 96 },
  { id: 'name', left: 110, right: 170, top: 52, bottom: 96 },
  { id: 'from', left: 16, right: 61, top: 102, bottom: 146 },
  { id: 'employees', left: 70, right: 145, top: 102, bottom: 146 },
  { id: 'offscreen', left: 16, right: 61, top: 195, bottom: 239 },
]

describe('findClauseDropPosition', () => {
  it('keeps the end of a wrapped row at that row instead of jumping to the next row', () => {
    expect(findClauseDropPosition(placements, 'employees', { x: 255, y: 73 }, viewport))
      .toEqual({ id: 'name', edge: 'after' })
  })

  it('finds the visible row first, then the edge of a token on that row', () => {
    expect(findClauseDropPosition(placements, 'select', { x: 21, y: 116 }, viewport))
      .toEqual({ id: 'from', edge: 'before' })
    expect(findClauseDropPosition(placements, 'select', { x: 155, y: 118 }, viewport))
      .toEqual({ id: 'employees', edge: 'after' })
  })

  it('ignores the original token, the sticky header and points outside the board', () => {
    expect(findClauseDropPosition(placements, 'select', { x: 80, y: 71 }, viewport)).toBeNull()
    expect(findClauseDropPosition(placements, 'select', { x: 80, y: 32 }, viewport)).toBeNull()
    expect(findClauseDropPosition(placements, 'select', { x: 321, y: 130 }, viewport)).toBeNull()
  })
})
