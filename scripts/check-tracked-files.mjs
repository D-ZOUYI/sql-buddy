import { execFileSync } from 'node:child_process'

const generatedDirectories = /^(?:node_modules|dist|dist-server|coverage|data|test-results|playwright-report|blob-report|\.worktrees|\.superpowers)\//i
const localFiles = /^(?:\.env(?:\..+)?|.*\.(?:sqlite3?|db)(?:-(?:wal|shm|journal))?|.*\.(?:key|p12|pfx|local)|(?:storage[-_]?state|.+[-_]state)\.json)$/i

const tracked = execFileSync('git', ['ls-files', '--cached', '-z'], { encoding: 'utf8' }).split('\0')
const blocked = tracked.filter((path) => generatedDirectories.test(path) || localFiles.test(path.split('/').at(-1)))
if (blocked.length > 0) {
  console.error('Remove local or generated files from Git:')
  blocked.forEach((path) => console.error(`  ${JSON.stringify(path)}`))
  process.exitCode = 1
}
