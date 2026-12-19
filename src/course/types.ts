export type ClauseKind = 'select' | 'from' | 'join' | 'where' | 'groupBy' | 'having' | 'orderBy' | 'limit'
  | 'with' | 'subqueryStart' | 'subqueryEnd'
export type TokenKind = 'keyword' | 'field' | 'operator' | 'literal' | 'semantic'
export type QuestionDifficulty = 'intro' | 'easy' | 'medium' | 'hard' | 'expert'

export interface SqlTokenDefinition {
  id: string
  label: string
  kind: TokenKind
  startsClause?: ClauseKind
  slots?: Array<{ id: string; accepts: TokenKind[] }>
  distractor?: boolean
}

export interface ClausePattern {
  kind: ClauseKind
  tokenIds: string[]
}

export interface SqlQuestion {
  id: string
  difficulty: QuestionDifficulty
  sourceReference: string
  title: string
  prompt: string
  objective: string
  schema: Array<{ name: string; columns: string[]; sampleRows: string[][] }>
  tokens: SqlTokenDefinition[]
  acceptedAnswers: ClausePattern[][]
  hints: string[]
  explanations: Partial<Record<ClauseKind, string>>
  externalPracticeUrl: string
}

export interface CourseChapter {
  id: string
  title: string
  accent: string
  questions: SqlQuestion[]
}

export interface CourseDefinition {
  version: 1
  chapters: CourseChapter[]
}
