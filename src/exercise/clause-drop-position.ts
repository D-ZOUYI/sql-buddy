interface Bounds {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

interface PlacementBounds extends Bounds {
  readonly id: string
}

interface Point {
  readonly x: number
  readonly y: number
}

interface Row {
  top: number
  bottom: number
  placements: PlacementBounds[]
}

const contains = (bounds: Bounds, point: Point) =>
  point.x >= bounds.left && point.x <= bounds.right && point.y >= bounds.top && point.y <= bounds.bottom

const rowDistance = (row: Row, y: number) => Math.max(row.top - y, y - row.bottom, 0)

export const findClauseDropPosition = (
  placements: readonly PlacementBounds[],
  activeId: string,
  point: Point,
  viewport: Bounds,
): { readonly id: string; readonly edge: 'before' | 'after' } | null => {
  if (!contains(viewport, point)) return null

  const rows: Row[] = []
  for (const placement of placements) {
    if (placement.bottom <= viewport.top || placement.top >= viewport.bottom) continue
    if (placement.id === activeId && contains(placement, point)) return null

    const row = rows.at(-1)
    if (row && placement.top < row.bottom && placement.bottom > row.top) {
      row.top = Math.min(row.top, placement.top)
      row.bottom = Math.max(row.bottom, placement.bottom)
      row.placements.push(placement)
    } else {
      rows.push({ top: placement.top, bottom: placement.bottom, placements: [placement] })
    }
  }

  const row = rows.reduce<Row | undefined>((nearest, candidate) =>
    !nearest || rowDistance(candidate, point.y) < rowDistance(nearest, point.y) ? candidate : nearest, undefined)
  const candidates = row?.placements.filter(({ id }) => id !== activeId) ?? []
  const next = candidates.find(({ left, right }) => point.x < (left + right) / 2)
  if (next) return { id: next.id, edge: 'before' }
  const last = candidates.at(-1)
  return last ? { id: last.id, edge: 'after' } : null
}
