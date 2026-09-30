import { jsonResponse } from './json.js'

/** A hint is never authority; it only rejects work captured under another account. */
export const checkAccountIdentity = (request: Request, authenticatedUserId: string): Response | null => {
  const expected = request.headers.get('x-sql-buddy-user')
  if (expected === null || expected === authenticatedUserId) return null
  return jsonResponse({ error: { code: 'account_changed', message: '登录账号已切换，正在重新确认账号状态' } }, 403)
}
