import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { request, type FullConfig } from '@playwright/test'
import {
  E2E_ADMIN_PASSWORD,
  E2E_ADMIN_USERNAME,
  E2E_VISUAL_DESKTOP_USERNAME,
  E2E_VISUAL_MOBILE_USERNAME,
  E2E_VISUAL_PASSWORD,
} from '../server/scripts/prepare-e2e'

export const VISUAL_DESKTOP_STATE_FILE = resolve('test-results/visual-desktop-state.json')
export const VISUAL_MOBILE_STATE_FILE = resolve('test-results/visual-mobile-state.json')
export const FIXTURE_ADMIN_STATE_FILE = resolve('test-results/fixture-admin-state.json')

interface LoginStateInput {
  readonly baseURL: string
  readonly origin: string
  readonly username: string
  readonly password: string
  readonly stateFile: string
}

const loginAndSaveState = async ({
  baseURL,
  origin,
  username,
  password,
  stateFile,
}: LoginStateInput): Promise<void> => {
  const context = await request.newContext({
    baseURL,
    extraHTTPHeaders: { origin },
  })
  try {
    const response = await context.post('/api/auth/login', {
      data: { username, password },
    })
    if (!response.ok()) throw new Error(`e2e_login_failed:${username}`)
    mkdirSync(dirname(stateFile), { recursive: true })
    await context.storageState({ path: stateFile })
  } finally {
    await context.dispose()
  }
}

export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL
  if (typeof baseURL !== 'string' || baseURL.trim() === '') throw new Error('e2e_base_url_missing')
  const origin = new URL(baseURL).origin

  // Each visual project gets a distinct learner session and therefore a
  // distinct cloud progress row. No visual state is reused by fixture tests.
  await loginAndSaveState({
    baseURL,
    origin,
    username: E2E_VISUAL_DESKTOP_USERNAME,
    password: E2E_VISUAL_PASSWORD,
    stateFile: VISUAL_DESKTOP_STATE_FILE,
  })
  await loginAndSaveState({
    baseURL,
    origin,
    username: E2E_VISUAL_MOBILE_USERNAME,
    password: E2E_VISUAL_PASSWORD,
    stateFile: VISUAL_MOBILE_STATE_FILE,
  })

  // The fixture clones this state into isolated request contexts for each
  // approval. It must never call logout: the server limiter allows only ten
  // login attempts per username/IP window, while many tests need approvals.
  await loginAndSaveState({
    baseURL,
    origin,
    username: E2E_ADMIN_USERNAME,
    password: E2E_ADMIN_PASSWORD,
    stateFile: FIXTURE_ADMIN_STATE_FILE,
  })
}
