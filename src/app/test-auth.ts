import type { AuthApi } from '../auth/api'
import type { AccountUser } from '../auth/types'

export const testAuthExpiry = '2099-01-01T00:00:00.000Z'
export const approvedTestUser: AccountUser = {
  id: 'test-approved-user',
  username: '测试学员',
  role: 'learner',
  status: 'approved',
  applicationReason: '测试学习 SQL',
  rejectionReason: null,
}

export const createApprovedAuthClient = (overrides: Partial<AuthApi> = {}): AuthApi => ({
  session: async () => ({ user: approvedTestUser, expiresAt: testAuthExpiry }),
  register: async () => ({ user: approvedTestUser, expiresAt: testAuthExpiry }),
  login: async () => ({ user: approvedTestUser, expiresAt: testAuthExpiry }),
  logout: async () => undefined,
  resubmit: async () => approvedTestUser,
  ...overrides,
})
