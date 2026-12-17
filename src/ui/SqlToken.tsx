import type { StoredSqlTokenDefinition } from '../composer/types'

export interface SqlTokenProps {
  readonly token: Pick<StoredSqlTokenDefinition, 'label' | 'kind'>
  readonly action?: 'add' | 'placed'
  readonly onClick?: () => void
  readonly disabled?: boolean
  readonly tokenId?: string
  readonly children?: never
}

export const SqlToken = ({ token, action = 'placed', onClick, disabled = false, tokenId }: SqlTokenProps) => onClick
  ? <button type="button" className="sql-token" data-token-kind={token.kind} data-token-id={tokenId} onClick={onClick} disabled={disabled} aria-label={action === 'add' ? `添加 ${token.label}` : token.label}>{token.label}</button>
  : <span className="sql-token" data-testid="sql-token" data-token-kind={token.kind} data-token-action={action}>{token.label}</span>
