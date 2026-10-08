export interface DemoRow {
  readonly cells: readonly string[]
  readonly kind?: 'kept' | 'removed' | 'matched'
  readonly note?: string
}

export interface DemoTable {
  readonly label: string
  readonly columns: readonly string[]
  readonly rows: readonly DemoRow[]
}

export interface DemoStep {
  readonly clause: 'FROM' | 'WHERE' | 'GROUP BY' | 'JOIN' | 'SELECT'
  readonly title: string
  readonly description: string
  readonly tables: readonly DemoTable[]
}

export interface QueryDemo {
  readonly questionId: string
  readonly steps: readonly DemoStep[]
}

export type QueryDemoResult =
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'ready'; readonly demo: QueryDemo }
