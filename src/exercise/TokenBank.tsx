import type { Ref } from 'react'
import type { SqlTokenDefinition, TokenKind } from '../course'
import { subqueryControlLabel } from '../course/query-structure'
import { SqlToken } from '../ui/SqlToken'

const kindLabel: Record<TokenKind, string> = {
  keyword: '关键字', field: '字段', operator: '运算符', literal: '值', semantic: '语义块',
}

export interface TokenBankProps {
  readonly tokens: readonly SqlTokenDefinition[]
  readonly disabled?: boolean
  readonly acceptedKinds?: readonly TokenKind[] | null
  readonly mode?: 'lesson' | 'challenge'
  readonly ref?: Ref<HTMLElement>
  readonly destinationClause?: string
  readonly onAdd: (token: SqlTokenDefinition) => void
}

export const TokenBank = ({ tokens, disabled = false, acceptedKinds = null, mode = 'lesson', ref, destinationClause, onAdd }: TokenBankProps) => {
  const visible = acceptedKinds === null ? tokens : tokens.filter((token) => acceptedKinds.includes(token.kind))
  const challenge = mode === 'challenge'
  const renderToken = (token: SqlTokenDefinition) => <SqlToken key={token.id} token={token}
    label={subqueryControlLabel(token.startsClause)} tokenId={token.id} action="add" disabled={disabled} onClick={() => onAdd(token)} />
  return <section ref={ref} tabIndex={-1} className="token-bank" aria-label={challenge ? '章节挑战选项' : 'SQL 令牌库'}>
    <div className="token-bank__header">
      <h2>{challenge ? '挑战选项' : '令牌库'}</h2>
      {acceptedKinds === null && (destinationClause || !challenge) && <p aria-live="polite" className={destinationClause ? 'token-bank__destination' : undefined}>
        {destinationClause ? `字段将加入 ${destinationClause}` : '点击令牌，加入查询管线'}
      </p>}
    </div>
    {challenge
      ? <section aria-label="挑战选项">{visible.map(renderToken)}</section>
      : (() => {
        const renderGroup = (kind: TokenKind) => {
          const group = visible.filter((token) => token.kind === kind)
          if (group.length === 0) return null
          return <section key={kind} aria-label={kindLabel[kind]} data-token-group={kind}>
            <h3>{kindLabel[kind]}</h3>
            <div className="token-bank__tiles">
              {group.map(renderToken)}
            </div>
          </section>
        }
        const kinds = Object.keys(kindLabel) as TokenKind[]
        const primaryKinds = kinds.filter((kind) => kind !== 'operator' && kind !== 'literal')
        const inlineKinds = kinds.filter((kind) => kind === 'operator' || kind === 'literal')
        const inlineGroups = inlineKinds.map(renderGroup).filter((group) => group !== null)
        return <>
          {primaryKinds.map(renderGroup)}
          {inlineGroups.length > 0 && <div className="token-bank__inline-groups">{inlineGroups}</div>}
        </>
      })()}
  </section>
}
