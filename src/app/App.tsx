import { AuthProvider } from '../auth/AuthProvider'
import { ApprovedApp } from '../auth/ApprovedApp'
import type { AuthApi } from '../auth/api'
import type { ApiTransport } from '../api/client'
import { LearningRouter } from './LearningRouter'

export { ApprovedApp, LearningRouter }

export interface AppProps {
  readonly authClient?: AuthApi
  readonly transport?: ApiTransport
}

export const App = ({ authClient, transport }: AppProps = {}) => (
  <AuthProvider client={authClient} transport={transport}>
    <ApprovedApp />
  </AuthProvider>
)
