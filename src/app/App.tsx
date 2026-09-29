import { AuthProvider } from '../auth/AuthProvider'
import { ApprovedApp } from '../auth/ApprovedApp'
import type { AuthApi } from '../auth/api'
import type { ApiTransport } from '../api/client'
import type { AdminApi } from '../admin/types'
import { LearningRouter } from './LearningRouter'

export { ApprovedApp, LearningRouter }

export interface AppProps {
  readonly authClient?: AuthApi
  readonly adminApi?: AdminApi
  readonly transport?: ApiTransport
}

export const App = ({ authClient, adminApi, transport }: AppProps = {}) => (
  <AuthProvider client={authClient} transport={transport}>
    <ApprovedApp adminApi={adminApi} transport={transport} />
  </AuthProvider>
)
