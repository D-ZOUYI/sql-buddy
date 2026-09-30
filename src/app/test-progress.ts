import { createInitialProgress } from '../progress/rules'
import { PROGRESS_STORAGE_KEY } from '../progress/storage'
import type { ProgressState } from '../progress/types'
import type { ProgressApi, ProgressEnvelope } from '../progress/remote/api'

/** Explicit test dependency; production App never reads legacy progress implicitly. */
export const createTestProgressApi = (seed?: ProgressState): ProgressApi => {
  let state = { ...(seed ?? createInitialProgress()), revision: Math.max(1, seed?.revision ?? 0) }
  const envelope = (): ProgressEnvelope => ({ state, revision: state.revision, importChoice: 'cloud', isInitial: false })
  return {
    load: async () => envelope(),
    save: async (_revision, next) => { state = next; return envelope() },
    decideImport: async (_choice, next) => { state = { ...(next ?? state), revision: state.revision + 1 }; return envelope() },
    reset: async () => { state = { ...createInitialProgress(), revision: state.revision + 1 }; return envelope() },
  }
}

export const readTestProgressSeed = (): ProgressState | undefined => {
  const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY)
  return raw === null ? undefined : JSON.parse(raw) as ProgressState
}
