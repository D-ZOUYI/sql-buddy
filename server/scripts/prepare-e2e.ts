import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, realpathSync, rmSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hashPassword } from '../auth/password.js'
import { createAuthService } from '../auth/service.js'
import { createAdminService } from '../admin/service.js'
import { normalizeUsername } from '../auth/username.js'
import { createAuditRepository } from '../db/audit.js'
import { openDatabase } from '../db/database.js'
import { migrateDatabase } from '../db/migrations.js'
import { createSessionRepository } from '../db/sessions.js'
import { createUserRepository } from '../db/users.js'
import { insertBootstrapAdmin } from './create-admin.js'

export const E2E_DATABASE_FILENAME = 'sql-buddy-e2e.sqlite'
export const E2E_ADMIN_USERNAME = '审核员'
export const E2E_ADMIN_PASSWORD = 'e2e-admin-pass'
export const E2E_VISUAL_DESKTOP_USERNAME = '视觉桌面'
export const E2E_VISUAL_MOBILE_USERNAME = '视觉手机'
export const E2E_VISUAL_PASSWORD = 'e2e-visual-pass'

export interface E2eDatabasePaths {
  readonly testResultsRoot: string
  readonly databasePath: string
}

export interface PrepareE2eOptions {
  /** The repository root used by tests; the CLI always uses its current directory. */
  readonly repositoryRoot?: string
  readonly adminPassword?: string
  readonly visualPassword?: string
  readonly now?: () => Date
}

export interface PreparedE2eDatabase extends E2eDatabasePaths {
  readonly adminUsername: string
  readonly visualUsernames: readonly [string, string]
}

const isPathInside = (child: string, parent: string): boolean => {
  const childRelative = relative(parent, child)
  return childRelative === '' || (
    !isAbsolute(childRelative)
    && childRelative !== '..'
    && !childRelative.startsWith(`..${sep}`)
  )
}

export const resolveE2eDatabasePaths = (repositoryRoot = process.cwd()): E2eDatabasePaths => {
  const repositoryPath = resolve(repositoryRoot)
  const testResultsRoot = resolve(repositoryPath, 'test-results')
  mkdirSync(testResultsRoot, { recursive: true })

  // lstat deliberately inspects the directory entry itself. A junction or
  // symlink here could redirect the three cleanup paths outside this checkout.
  const testResultsStat = lstatSync(testResultsRoot)
  if (!testResultsStat.isDirectory() || testResultsStat.isSymbolicLink()) {
    throw new Error('unsafe_e2e_test_results_root')
  }

  // Also reject a symlinked ancestor. This comparison is intentionally made
  // before any old database or sidecar is removed.
  if (resolve(realpathSync(testResultsRoot)) !== testResultsRoot) {
    throw new Error('unsafe_e2e_test_results_root')
  }

  const databasePath = resolve(testResultsRoot, E2E_DATABASE_FILENAME)
  if (
    dirname(databasePath) !== testResultsRoot
    || !isPathInside(databasePath, testResultsRoot)
    || databasePath !== resolve(testResultsRoot, E2E_DATABASE_FILENAME)
  ) {
    throw new Error('unsafe_e2e_database_path')
  }

  // Unlinking a database symlink is safe, but refusing it is clearer and avoids
  // treating a redirected file as the E2E database in future changes.
  if (existsSync(databasePath) && lstatSync(databasePath).isSymbolicLink()) {
    throw new Error('unsafe_e2e_database_path')
  }

  return { testResultsRoot, databasePath }
}

const removeKnownDatabaseFiles = ({ databasePath }: E2eDatabasePaths): void => {
  rmSync(databasePath, { force: true })
  rmSync(`${databasePath}-wal`, { force: true })
  rmSync(`${databasePath}-shm`, { force: true })
}

const readNow = (now: (() => Date) | undefined): Date => {
  const value = now?.() ?? new Date()
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) throw new Error('invalid_e2e_clock')
  return value
}

export const prepareE2eDatabase = async (
  options: PrepareE2eOptions = {},
): Promise<PreparedE2eDatabase> => {
  const paths = resolveE2eDatabasePaths(options.repositoryRoot)
  removeKnownDatabaseFiles(paths)

  const adminPassword = options.adminPassword ?? E2E_ADMIN_PASSWORD
  const visualPassword = options.visualPassword ?? E2E_VISUAL_PASSWORD
  const database = openDatabase(paths.databasePath)
  try {
    migrateDatabase(database)

    const users = createUserRepository(database)
    const sessions = createSessionRepository(database)
    const audit = createAuditRepository(database)
    const clock = { now: () => readNow(options.now) }
    const auth = createAuthService({ database, users, sessions, audit, clock })
    const admin = createAdminService({ database, users, audit, clock })
    const normalizedAdmin = normalizeUsername(E2E_ADMIN_USERNAME)
    const storedAdminPassword = await hashPassword(adminPassword)
    const adminId = randomUUID()
    const now = readNow(options.now).toISOString()

    // Keep administrator creation on the same bootstrap path used by the
    // interactive `admin:create` command.
    insertBootstrapAdmin({ database, users, audit }, {
      id: adminId,
      usernameDisplay: normalizedAdmin.display,
      usernameKey: normalizedAdmin.key,
      passwordSalt: storedAdminPassword.salt,
      passwordHash: storedAdminPassword.hash,
      applicationReason: 'E2E administrator bootstrap',
      now,
    })

    const visualUsernames = [E2E_VISUAL_DESKTOP_USERNAME, E2E_VISUAL_MOBILE_USERNAME] as const
    for (const username of visualUsernames) {
      const registered = await auth.register({
        username,
        password: visualPassword,
        confirmPassword: visualPassword,
        reason: 'E2E visual learner bootstrap',
      })
      const approved = admin.approve(adminId, registered.user.id)
      if (approved.status !== 'approved') throw new Error('e2e_visual_user_not_approved')
    }

    return {
      ...paths,
      adminUsername: E2E_ADMIN_USERNAME,
      visualUsernames,
    }
  } finally {
    if (database.isOpen) database.close()
  }
}

const isMainModule = process.argv[1] !== undefined
  && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))

if (isMainModule) {
  void prepareE2eDatabase()
    .then(() => {
      console.log('E2E database prepared')
    })
    .catch((error: unknown) => {
      // Do not print arbitrary exception objects: preparation must never expose
      // the seeded passwords or any session material in a terminal log.
      const message = error instanceof Error && /^(unsafe_e2e_|invalid_e2e_|e2e_visual_)/.test(error.message)
        ? error.message
        : 'e2e_prepare_failed'
      console.error(message)
      process.exitCode = 1
    })
}
