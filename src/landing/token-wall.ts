export type TokenTone = 'plain' | 'blue' | 'purple'

export type WallToken = {
  readonly id: string
  readonly text: string
  readonly tone: TokenTone
}

const tokenBank: readonly (readonly [string, TokenTone])[] = [
  ['SELECT', 'blue'], ['FROM', 'plain'], ['WHERE', 'plain'], ['AND', 'purple'],
  ['OR', 'plain'], ['ORDER BY', 'plain'], ['GROUP BY', 'blue'], ['HAVING', 'plain'],
  ['JOIN', 'plain'], ['ON', 'purple'], ['LIMIT', 'plain'], ['AS', 'plain'],
  ['DISTINCT', 'blue'], ['COUNT(*)', 'plain'], ['SUM(amount)', 'plain'], ['AVG(score)', 'purple'],
  ['OVER()', 'plain'], ['PARTITION BY', 'blue'], ['ROW_NUMBER()', 'plain'], ['CASE WHEN', 'plain'],
  ['END', 'purple'], ['DESC', 'plain'], ['ASC', 'plain'], ['VALUES', 'plain'],
  ['LEFT JOIN', 'blue'], ['NOT NULL', 'plain'], ['BETWEEN', 'plain'], ['INSERT INTO', 'plain'],
]

export const wallTokens: readonly WallToken[] = tokenBank.map(([text, tone], index) => ({
  id: `token-${index}`,
  text,
  tone,
}))

export const columnsForWidth = (width: number): number => (width <= 767 ? 3 : 6)

export const buildColumns = (
  tokens: readonly WallToken[],
  columns: number,
): readonly (readonly WallToken[])[] => {
  const grouped = Array.from({ length: columns }, () => [] as WallToken[])
  tokens.forEach((token, index) => {
    grouped[index % columns]!.push(token)
  })
  return grouped
}

export const correctSqlTokens: readonly string[] = [
  'SELECT', 'name', 'FROM', 'students', 'WHERE', 'score', '>', '90',
]

export type ClickPoint = {
  readonly x: number
  readonly y: number
}

/** 随机感的点击落点（相对令牌墙的 0~1 比例），y 严格递增 = 从上往下。 */
export const clickPath: readonly ClickPoint[] = [
  { x: 0.62, y: 0.08 },
  { x: 0.18, y: 0.2 },
  { x: 0.82, y: 0.33 },
  { x: 0.42, y: 0.46 },
  { x: 0.1, y: 0.59 },
  { x: 0.7, y: 0.72 },
  { x: 0.32, y: 0.85 },
]

export const timing = {
  moveSeconds: 0.5,
  clickSeconds: 0.12,
  clickGapSeconds: 0.25,
  rippleSeconds: 0.42,
  convergeSeconds: 0.4,
  answerDelaySeconds: 0.45,
  checkHoldSeconds: 2.0,
  resetSeconds: 0.5,
  cursorLeadSeconds: 0.25,
} as const
