import { createInitialProgress } from './rules'
import { isProgressStateV2, migrateProgress } from './migrations'
import type { LocalDate, ProgressPersistence, ProgressState, StorageLike } from './types'

export const PROGRESS_STORAGE_KEY = 'sql-buddy-progress'

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
export const isProgressState = isProgressStateV2

export interface ProgressStorage {
  load(today?: LocalDate, fresh?: boolean): ProgressPersistence
  save(state: ProgressState): ProgressPersistence
  reset(today?: LocalDate): ProgressPersistence
}

export const createProgressStorage = (
  adapter: StorageLike | undefined,
  now: () => number,
  today: () => LocalDate = () => '1970-01-01',
): ProgressStorage => {
  let state = createInitialProgress(today())
  let persistent = adapter !== undefined
  let loaded = false
  const result = (): ProgressPersistence => ({ state, persistent })
  const write = (operation: () => void): boolean => {
    try { operation(); return true } catch { persistent = false; return false }
  }
  const backupAndRemove = (raw: string) => {
    if (!adapter) return
    if (write(() => adapter.setItem(`${PROGRESS_STORAGE_KEY}-corrupt-${now()}`, raw))) {
      write(() => adapter.removeItem(PROGRESS_STORAGE_KEY))
    }
  }
  const save = (next: ProgressState): ProgressPersistence => {
    state = next
    loaded = true
    if (!isProgressStateV2(next)) { persistent = false; return result() }
    if (adapter && persistent) write(() => adapter.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(next)))
    return result()
  }
  const load = (date = today(), fresh = false): ProgressPersistence => {
    if (loaded && !fresh) return result()
    const hadLoadedState = loaded
    loaded = true
    if (!adapter || !persistent) return result()
    let raw: string | null
    try { raw = adapter.getItem(PROGRESS_STORAGE_KEY) } catch { persistent = false; return result() }
    if (raw === null) {
      if (!hadLoadedState) state = createInitialProgress(date)
      return result()
    }
    let parsed: unknown
    try { parsed = JSON.parse(raw) } catch { backupAndRemove(raw); state = createInitialProgress(date); return result() }
    if (record(parsed) && typeof parsed.version === 'number' && parsed.version > 2) {
      persistent = false
      state = createInitialProgress(date)
      return result()
    }
    const migrated = migrateProgress(parsed, date)
    if (!migrated) { backupAndRemove(raw); state = createInitialProgress(date); return result() }
    state = migrated.state
    if (migrated.migrated) {
      const backedUp = write(() => adapter.setItem(`${PROGRESS_STORAGE_KEY}-v1-${now()}`, raw))
      if (backedUp && persistent) write(() => adapter.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state)))
    }
    return result()
  }
  const reset = (date = today()): ProgressPersistence => save(createInitialProgress(date))
  return { load, save, reset }
}
