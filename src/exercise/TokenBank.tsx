import type { SqlTokenDefinition, TokenKind } from '../course'
import { SqlToken } from '../ui/SqlToken'

const kindLabel: Record<TokenKind, string> = {
  keyword: '关键字', field: '字段', operator: '运算符', literal: '值', semantic: '语义块',
}

export interface TokenBankProps {
  readonly tokens: readonly SqlTokenDefinition[]
  readonly disabled?: boolean
  readonly acceptedKinds?: readonly TokenKind[] | null
  readonly onAdd: (token: SqlTokenDefinition) => void
}

export const TokenBank = ({ tokens, disabled = false, acceptedKinds = null, onAdd }: TokenBankProps) => {
  const visible = acceptedKinds === null ? tokens : tokens.filter((token) => acceptedKinds.includes(token.kind))
  return <section className="token-bank" aria-label="SQL 令牌库">
    <h2>令牌库</h2>
    {acceptedKinds !== null && <p role="status">正在填充语义槽位，只显示可用令牌。</p>}
    {(Object.keys(kindLabel) as TokenKind[]).map((kind) => {
      const group = visible.filter((token) => token.kind === kind)
      if (group.length === 0) return null
      return <section key={kind} aria-label={kindLabel[kind]}>
        <h3>{kindLabel[kind]}</h3>
        {group.map((token) => <SqlToken key={token.id} token={token} action="add" disabled={disabled} onClick={() => onAdd(token)} />)}
      </section>
    })}
  </section>
}
