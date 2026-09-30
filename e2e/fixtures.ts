import { resolve } from 'node:path'
import { expect, request as createRequest, test as base } from '@playwright/test'

const FIXTURE_ADMIN_STATE_FILE = resolve('test-results/fixture-admin-state.json')
const LEARNER_PASSWORD = '12345678'

const numericHash = (value: string): number => Array.from(value)
  .reduce((hash, character) => (hash * 31 + character.codePointAt(0)!) >>> 0, 7)

const usernameFor = (testInfo: {
  readonly file: string
  readonly title: string
  readonly project: { readonly name: string }
  readonly workerIndex: number
  readonly retry: number
}): string => {
  const identity = [
    testInfo.file,
    testInfo.title,
    testInfo.project.name,
    String(testInfo.workerIndex),
    String(testInfo.retry),
  ].join('|')
  // The hash is numeric so every generated name stays within the server's
  // Han/ASCII username contract while retaining all test identity inputs.
  return `学员${numericHash(identity)}`
}

export const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    const baseURL = testInfo.project.use.baseURL as string
    const origin = new URL(baseURL).origin
    const username = usernameFor(testInfo)

    await page.context().clearCookies()
    await page.goto('/#/auth')
    await page.evaluate(() => localStorage.clear())

    const registered = await page.request.post('/api/auth/register', {
      headers: { origin },
      data: {
        username,
        password: LEARNER_PASSWORD,
        confirmPassword: LEARNER_PASSWORD,
        reason: '自动化学习流程',
      },
    })
    expect(registered.status()).toBe(201)
    const registeredBody = await registered.json() as { user?: { id?: string; username?: string } }
    const learnerId = registeredBody.user?.id
    expect(learnerId).toEqual(expect.any(String))

    const admin = await createRequest.newContext({
      baseURL,
      storageState: FIXTURE_ADMIN_STATE_FILE,
      extraHTTPHeaders: { origin },
    })
    try {
      const pendingResponse = await admin.get('/api/admin/users?status=pending')
      expect(pendingResponse.ok()).toBe(true)
      const pending = await pendingResponse.json() as {
        users?: Array<{ id: string; username: string }>
      }
      const learner = pending.users?.find((candidate) => candidate.id === learnerId && candidate.username === username)
      expect(learner).toBeDefined()
      const approval = await admin.post(`/api/admin/users/${encodeURIComponent(learner!.id)}/approve`, {
        headers: { origin },
      })
      expect(approval.ok()).toBe(true)
    } finally {
      await admin.dispose()
    }

    // Registration creates a pending session. Replace it with a fresh approved
    // learner session after the isolated admin approval.
    const loggedIn = await page.request.post('/api/auth/login', {
      headers: { origin },
      data: { username, password: LEARNER_PASSWORD },
    })
    expect(loggedIn.ok()).toBe(true)

    // page.request shares cookies with the browser context, but React's
    // AuthProvider only observes the new session after a document reload.
    await page.reload()
    await page.goto('/#/learn')
    await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()
    await use(page)
  },
})

export { expect }
