import type { StoredSqlTokenDefinition } from '../composer/types'

export interface SqlTokenProps {
  readonly token: Pick<StoredSqlTokenDefinition, 'label' | 'kind'>
  readonly label?: string
  readonly action?: 'add' | 'placed'
  readonly onClick?: () => void
  readonly disabled?: boolean
  readonly tokenId?: string
  readonly children?: never
}

export const SqlToken = ({ token, label = token.label, action = 'placed', onClick, disabled = false, tokenId }: SqlTokenProps) => onClick
  ? <button type="button" className="sql-token" data-token-kind={token.kind} data-token-id={tokenId} onClick={onClick} disabled={disabled} aria-label={action === 'add' ? `添加 ${label}` : label}>{label}</button>
  : <span className="sql-token" data-testid="sql-token" data-token-kind={token.kind} data-token-action={action}>{label}</span>
