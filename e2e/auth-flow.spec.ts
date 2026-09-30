import { resolve } from 'node:path'
import { expect, request as createRequest, test, type Page, type TestInfo } from '@playwright/test'
import { createInitialProgress, submitProgress } from '../src/progress/rules'
import { beijingDate } from '../src/progress/growth/dates'
import { PROGRESS_STORAGE_KEY } from '../src/progress/storage'
import { cloudProgressCacheKey } from '../src/progress/remote/cache'
import { E2E_ADMIN_PASSWORD, E2E_ADMIN_USERNAME } from '../server/scripts/prepare-e2e'

const ADMIN_STATE_FILE = resolve('test-results/fixture-admin-state.json')
const LEARNER_PASSWORD = '12345678'
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'

const numericHash = (value: string): number => Array.from(value)
  .reduce((hash, character) => (hash * 31 + character.codePointAt(0)!) >>> 0, 11)

const usernameFor = (testInfo: TestInfo): string => `账号${numericHash([
  testInfo.file,
  testInfo.title,
  testInfo.project.name,
  String(testInfo.workerIndex),
  String(testInfo.retry),
].join('|'))}`

const clearBrowserSession = async (page: Page): Promise<void> => {
  await page.context().clearCookies()
  await page.goto('/#/auth')
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  await expect(page.getByRole('heading', { name: '登录 SQL 搭子' })).toBeVisible()
}

const fillRegistration = async (page: Page, username: string, reason: string): Promise<void> => {
  await page.getByRole('tab', { name: '注册' }).click()
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码', { exact: true }).fill(LEARNER_PASSWORD)
  await page.getByLabel('确认密码').fill(LEARNER_PASSWORD)
  await page.getByLabel('申请理由').fill(reason)
  await page.getByRole('button', { name: '提交注册申请' }).click()
}

const loginInUi = async (page: Page, username: string, password = LEARNER_PASSWORD): Promise<void> => {
  await page.goto('/#/auth')
  await page.getByRole('tab', { name: '登录' }).click()
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码', { exact: true }).fill(password)
  await page.getByRole('button', { name: '登录' }).click()
}

interface LearnerIdentity {
  readonly id: string
  readonly username: string
}

const registerThroughApi = async (page: Page, testInfo: TestInfo): Promise<LearnerIdentity> => {
  const username = usernameFor(testInfo)
  const response = await page.request.post('/api/auth/register', {
    headers: { origin: ADMIN_ORIGIN },
    data: {
      username,
      password: LEARNER_PASSWORD,
      confirmPassword: LEARNER_PASSWORD,
      reason: '账号流程自动化测试',
    },
  })
  expect(response.status()).toBe(201)
  const body = await response.json() as { user?: { id?: string; username?: string } }
  expect(body.user?.id).toEqual(expect.any(String))
  expect(body.user?.username).toBe(username)
  return { id: body.user!.id!, username }
}

const registerThroughUi = async (page: Page, testInfo: TestInfo): Promise<LearnerIdentity> => {
  const username = usernameFor(testInfo)
  await fillRegistration(page, username, '希望系统学习 SQL')
  await expect(page.getByRole('heading', { name: '账号正在审核' })).toBeVisible()
  const session = await page.request.get('/api/auth/session')
  expect(session.ok()).toBe(true)
  const body = await session.json() as { user?: { id?: string; username?: string } }
  expect(body.user?.id).toEqual(expect.any(String))
  expect(body.user?.username).toBe(username)
  return { id: body.user!.id!, username }
}

const withAdmin = async <T,>(operation: (admin: Awaited<ReturnType<typeof createRequest.newContext>>) => Promise<T>): Promise<T> => {
  const admin = await createRequest.newContext({
    baseURL: ADMIN_ORIGIN,
    storageState: ADMIN_STATE_FILE,
    extraHTTPHeaders: { origin: ADMIN_ORIGIN },
  })
  try {
    return await operation(admin)
  } finally {
    await admin.dispose()
  }
}

const approve = (learnerId: string): Promise<void> => withAdmin(async (admin) => {
  const response = await admin.post(`/api/admin/users/${encodeURIComponent(learnerId)}/approve`, { headers: { origin: ADMIN_ORIGIN } })
  expect(response.ok()).toBe(true)
})

const reject = (learnerId: string, reason: string): Promise<void> => withAdmin(async (admin) => {
  const response = await admin.post(`/api/admin/users/${encodeURIComponent(learnerId)}/reject`, {
    headers: { origin: ADMIN_ORIGIN },
    data: { reason },
  })
  expect(response.ok()).toBe(true)
})

const suspend = (learnerId: string, reason: string): Promise<void> => withAdmin(async (admin) => {
  const response = await admin.post(`/api/admin/users/${encodeURIComponent(learnerId)}/suspend`, {
    headers: { origin: ADMIN_ORIGIN },
    data: { reason },
  })
  expect(response.ok()).toBe(true)
})

const approveAndLogin = async (page: Page, testInfo: TestInfo): Promise<LearnerIdentity> => {
  const learner = await registerThroughApi(page, testInfo)
  await approve(learner.id)
  const login = await page.request.post('/api/auth/login', {
    headers: { origin: ADMIN_ORIGIN },
    data: { username: learner.username, password: LEARNER_PASSWORD },
  })
  expect(login.ok()).toBe(true)
  await page.reload()
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('#/learn')
  return learner
}

const logoutFromAccountMenu = async (page: Page): Promise<void> => {
  const mobileToggle = page.getByRole('button', { name: '打开账号菜单' })
  if (await mobileToggle.isVisible().catch(() => false)) {
    await mobileToggle.click()
    await page.getByRole('button', { name: '退出登录', exact: true }).click()
  } else {
    await page.getByRole('button', { name: '退出登录', exact: true }).click()
  }
}

const localProgress = (): string => {
  const today = beijingDate(new Date())
  return JSON.stringify(submitProgress(
    createInitialProgress(today),
    { questionId: 'filter-1', correct: true, localDate: today },
  ).state)
}

test('registration approval and first login reaches the learning path', async ({ page }, testInfo) => {
  await clearBrowserSession(page)
  const learner = await registerThroughUi(page, testInfo)
  await approve(learner.id)

  await page.getByRole('button', { name: '退出登录', exact: true }).click()
  await page.getByRole('tab', { name: '登录' }).click()
  await expect(page.getByRole('heading', { name: '登录 SQL 搭子' })).toBeVisible()
  await loginInUi(page, learner.username)
  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()
})

test('administrator can approve a pending learner from the review table', async ({ browser, page }, testInfo) => {
  await clearBrowserSession(page)
  const learner = await registerThroughApi(page, testInfo)
  const adminContext = await browser.newContext({
    baseURL: ADMIN_ORIGIN,
    storageState: ADMIN_STATE_FILE,
  })
  try {
    const adminPage = await adminContext.newPage()
    await adminPage.goto('/#/admin')
    await expect(adminPage.getByRole('heading', { name: '审核后台' })).toBeVisible()
    await adminPage.getByRole('button', { name: `通过 ${learner.username}`, exact: true }).click()
    await adminPage.getByRole('button', { name: '确认通过', exact: true }).click()
    await expect(adminPage.getByRole('status').filter({ hasText: `已通过${learner.username}` })).toBeVisible()
  } finally {
    // Closing this isolated page context must not call logout: the fixture
    // admin token remains available for all subsequent API approvals.
    await adminContext.close()
  }

  const login = await page.request.post('/api/auth/login', {
    headers: { origin: ADMIN_ORIGIN },
    data: { username: learner.username, password: LEARNER_PASSWORD },
  })
  expect(login.ok()).toBe(true)
  await page.reload()
  await page.goto('/#/learn')
  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()
})

test('rejected applications show the reason and can be resubmitted', async ({ page }, testInfo) => {
  await clearBrowserSession(page)
  const learner = await registerThroughUi(page, testInfo)
  await reject(learner.id, '请补充学习目标')

  await page.reload()
  await expect(page.getByRole('heading', { name: '申请需要补充信息' })).toBeVisible()
  await expect(page.getByText('驳回理由：请补充学习目标')).toBeVisible()
  await page.getByLabel('申请理由').fill('已补充具体的 SQL 学习目标')
  await page.getByRole('button', { name: '重新提交申请' }).click()
  await expect(page.getByRole('heading', { name: '账号正在审核' })).toBeVisible()
})

test('a suspended account loses access when its session is checked again', async ({ page }, testInfo) => {
  await clearBrowserSession(page)
  const learner = await approveAndLogin(page, testInfo)
  await page.goto('/#/learn')
  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()

  await suspend(learner.id, '暂停核查账号状态')
  await page.reload()
  await expect(page.getByRole('heading', { name: '账号已停用' })).toBeVisible()
})

test('an ordinary learner is redirected away from the admin route', async ({ page }, testInfo) => {
  await clearBrowserSession(page)
  await approveAndLogin(page, testInfo)
  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()
  await page.goto('/#/admin')
  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()
  await expect(page.getByText('你没有权限访问审核后台，已返回学习路径。', { exact: true })).toBeVisible()
})

test('a cloud revision conflict announces the refresh before retrying the action', async ({ page }, testInfo) => {
  await clearBrowserSession(page)
  await approveAndLogin(page, testInfo)
  await page.goto('/#/learn')
  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()

  // Navigation persists lastRoute. Let that write settle before injecting
  // conflicts, otherwise the coordinator's first-conflict replay silently
  // consumes the interception and the UI never reaches its second-conflict
  // guidance path.
  const routeSave = page.waitForResponse((response) => (
    response.url().endsWith('/api/progress')
      && response.request().method() === 'PUT'
      && response.ok()
  ))
  await page.goto('/#/exercise/filtering/filter-1')
  await routeSave
  await expect(page.getByRole('heading', { name: '找出高薪员工' })).toBeVisible()

  let conflictsSent = 0
  await page.route('**/api/progress', async (route) => {
    if (conflictsSent < 2 && route.request().method() === 'PUT') {
      conflictsSent += 1
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'progress_conflict', message: 'progress_conflict' } }),
      })
      return
    }
    await route.continue()
  })
  for (const label of ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000']) {
    await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  }
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect(page.getByText('另一台设备更新了进度，正在刷新云端记录。请重新尝试刚才的操作。', { exact: true })).toBeVisible()
  await expect(page.getByText(/完成！本次获得/)).not.toBeVisible()

  await page.unroute('**/api/progress')
  for (const label of ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000']) {
    await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
  }
  await page.getByRole('button', { name: '检查答案', exact: true }).click()
  await expect(page.getByText(/完成！本次获得 \d+ XP。/)).toBeVisible()
})

test('first login can import local progress without deleting the original local record', async ({ page }, testInfo) => {
  await clearBrowserSession(page)
  const raw = localProgress()
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: PROGRESS_STORAGE_KEY, value: raw })
  await approveAndLogin(page, testInfo)
  await page.goto('/#/learn')

  const dialog = page.getByRole('dialog', { name: '发现本机学习进度' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('15 XP')
  await dialog.getByRole('button', { name: '导入本机进度' }).click()
  await expect(dialog).not.toBeVisible()
  await page.goto('/#/stats')
  await expect(page.getByTestId('stats-xp')).toHaveText('15')
  await expect(page.evaluate((key) => localStorage.getItem(key), PROGRESS_STORAGE_KEY)).resolves.toBe(raw)
})

test('first login can choose cloud progress and preserve local progress for later recovery', async ({ page }, testInfo) => {
  await clearBrowserSession(page)
  const raw = localProgress()
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: PROGRESS_STORAGE_KEY, value: raw })
  await approveAndLogin(page, testInfo)
  await page.goto('/#/learn')

  const dialog = page.getByRole('dialog', { name: '发现本机学习进度' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '使用云端进度' }).click()
  await expect(dialog).not.toBeVisible()
  await page.goto('/#/stats')
  await expect(page.getByTestId('stats-xp')).toHaveText('0')
  await expect(page.evaluate((key) => localStorage.getItem(key), PROGRESS_STORAGE_KEY)).resolves.toBe(raw)
})

test('logout clears the learning shell and returns to the account form', async ({ page }, testInfo) => {
  await clearBrowserSession(page)
  await approveAndLogin(page, testInfo)
  await page.goto('/#/learn')
  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()

  await logoutFromAccountMenu(page)
  await expect(page.getByRole('heading', { name: '登录 SQL 搭子' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '学习路径' })).not.toBeVisible()
})

test('switching accounts in another tab replaces the old learning owner without mixing progress', async ({ page }, testInfo) => {
  await clearBrowserSession(page)
  const first = await approveAndLogin(page, testInfo)
  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()
  await expect.poll(async () => {
    const response = await page.request.get('/api/progress')
    return (await response.json() as { state: { lastRoute: string } }).state.lastRoute
  }).toBe('#/learn')
  const initialResponse = await page.request.get('/api/progress')
  const initial = await initialResponse.json() as { state: ReturnType<typeof createInitialProgress>; revision: number }
  const earned = submitProgress(initial.state, {
    questionId: 'filter-1', correct: true, localDate: beijingDate(new Date()),
  }).state
  const saved = await page.request.put('/api/progress', {
    headers: { origin: ADMIN_ORIGIN }, data: { baseRevision: initial.revision, state: earned },
  })
  expect(saved.ok()).toBe(true)
  await page.goto('/#/stats')
  await page.reload()
  await expect(page.getByTestId('stats-xp')).toHaveText('15')

  const separate = await createRequest.newContext({ baseURL: ADMIN_ORIGIN })
  try {
    const username = `${first.username}B`
    const registered = await separate.post('/api/auth/register', {
      headers: { origin: ADMIN_ORIGIN },
      data: { username, password: LEARNER_PASSWORD, confirmPassword: LEARNER_PASSWORD, reason: '另一个标签账号' },
    })
    expect(registered.status()).toBe(201)
    const second = (await registered.json() as { user: LearnerIdentity }).user
    await approve(second.id)
    const otherTab = await page.context().newPage()
    try {
      await otherTab.goto('/#/learn')
      await expect(otherTab.getByRole('heading', { name: '学习路径' })).toBeVisible()
      await logoutFromAccountMenu(otherTab)
      await expect(otherTab.getByRole('heading', { name: '登录 SQL 搭子' })).toBeVisible()
      await loginInUi(otherTab, second.username)
      await expect(otherTab.getByRole('heading', { name: '学习路径' })).toBeVisible()
      // The first document stays open throughout; no reload can hide a stale owner.
      const compact = page.getByRole('button', { name: '打开账号菜单' })
      if (await compact.isVisible().catch(() => false)) {
        await compact.click()
        await expect(page.getByRole('region', { name: '账号信息' }).getByText(second.username, { exact: true })).toBeVisible()
      } else {
        await expect(page.getByText(second.username, { exact: true })).toBeVisible()
      }
      await page.goto('/#/stats')
      await expect(page.getByTestId('stats-xp')).toHaveText('0')
      expect(await page.evaluate((key) => localStorage.getItem(key), cloudProgressCacheKey(first.id))).toBeNull()
      const secondProgress = await page.request.get('/api/progress')
      expect(secondProgress.ok()).toBe(true)
      expect((await secondProgress.json() as { state: { xp: number } }).state.xp).toBe(0)

      // Confirm A's cloud record independently without changing the shared browser cookie.
      const login = await separate.post('/api/auth/login', {
        headers: { origin: ADMIN_ORIGIN }, data: { username: first.username, password: LEARNER_PASSWORD },
      })
      expect(login.ok()).toBe(true)
      const firstProgress = await separate.get('/api/progress')
      expect(firstProgress.ok()).toBe(true)
      expect((await firstProgress.json() as { state: { xp: number } }).state.xp).toBe(15)
    } finally { await otherTab.close() }
  } finally { await separate.dispose() }
})

test('administrator can log out directly from the review route', async ({ page }) => {
  await clearBrowserSession(page)
  // UI login issues a dedicated token; logging it out must not revoke the
  // shared fixture administrator session used to approve other tests.
  await loginInUi(page, E2E_ADMIN_USERNAME, E2E_ADMIN_PASSWORD)
  await expect(page.getByRole('heading', { name: '学习路径' })).toBeVisible()
  await page.goto('/#/admin')
  await expect(page.getByRole('heading', { name: '审核后台' })).toBeVisible()
  await logoutFromAccountMenu(page)
  await expect(page.getByRole('heading', { name: '登录 SQL 搭子' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '审核后台' })).not.toBeVisible()
  const session = await page.request.get('/api/auth/session')
  expect(session.ok()).toBe(true)
  expect((await session.json() as { user: unknown }).user).toBeNull()
})

test('390px account menu stays within the viewport and exposes the compact actions', async ({ page }, testInfo) => {
  test.skip(page.viewportSize()?.width !== 390, 'compact menu journey runs in the mobile project')
  await clearBrowserSession(page)
  await approveAndLogin(page, testInfo)
  await page.goto('/#/learn')

  const toggle = page.getByRole('button', { name: '打开账号菜单' })
  await toggle.click()
  const panel = page.getByRole('region', { name: '账号信息' })
  await expect(panel).toBeVisible()
  const box = await panel.boundingBox()
  expect(box).not.toBeNull()
  if (box) {
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await expect(panel.getByRole('button', { name: '退出登录', exact: true })).toBeVisible()
})
