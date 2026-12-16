import type { Ref } from 'react'
import type { SqlTokenDefinition, TokenKind } from '../course'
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
  readonly onAdd: (token: SqlTokenDefinition) => void
}

export const TokenBank = ({ tokens, disabled = false, acceptedKinds = null, mode = 'lesson', ref, onAdd }: TokenBankProps) => {
  const visible = acceptedKinds === null ? tokens : tokens.filter((token) => acceptedKinds.includes(token.kind))
  const challenge = mode === 'challenge'
  return <section ref={ref} tabIndex={-1} className="token-bank" aria-label={challenge ? '章节挑战选项' : 'SQL 令牌库'}>
    <div className="token-bank__header">
      <h2>{challenge ? '挑战选项' : '令牌库'}</h2>
      {!challenge && acceptedKinds === null && <p>点击令牌，加入查询管线</p>}
    </div>
    {acceptedKinds !== null && <p role="status">正在填充语义槽位，只显示可用令牌。</p>}
    {challenge
      ? <section aria-label="挑战选项">{visible.map((token) => <SqlToken key={token.id} token={token} tokenId={token.id} action="add" disabled={disabled} onClick={() => onAdd(token)} />)}</section>
      : (Object.keys(kindLabel) as TokenKind[]).map((kind) => {
      const group = visible.filter((token) => token.kind === kind)
      if (group.length === 0) return null
      return <section key={kind} aria-label={kindLabel[kind]} data-token-group={kind}>
        <h3>{kindLabel[kind]}</h3>
        <div className="token-bank__tiles">
          {group.map((token) => <SqlToken key={token.id} token={token} tokenId={token.id} action="add" disabled={disabled} onClick={() => onAdd(token)} />)}
        </div>
      </section>
    })}
  </section>
}
