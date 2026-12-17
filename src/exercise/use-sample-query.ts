import { useEffect, useState } from 'react'
import type { SqlQuestion } from '../course'
import type { CompiledSampleQuery, SampleQueryRequest, SampleQueryResult, SampleQueryState } from './sample-query'

const unavailable = { kind: 'error', message: '样例数据库暂时无法启动，请重新检查答案。' } as const

export const useSampleQuery = (schema: SqlQuestion['schema'] | undefined, query: CompiledSampleQuery | null): SampleQueryState | null => {
  const [completed, setCompleted] = useState<{ query: CompiledSampleQuery; result: SampleQueryResult } | null>(null)

  useEffect(() => {
    if (!schema || query?.kind !== 'ready' || typeof Worker === 'undefined') return
    let worker: Worker
    try {
      worker = new Worker(new URL('./sample-query.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      setCompleted({ query, result: unavailable })
      return
    }
    const finish = (result: SampleQueryResult) => {
      clearTimeout(timeout)
      worker.terminate()
      setCompleted({ query, result })
    }
    const timeout = setTimeout(() => finish({ kind: 'error', message: '运行超时，请调整查询后重试。' }), 10_000)
    worker.onmessage = ({ data }: MessageEvent<SampleQueryResult>) => finish(data)
    worker.onerror = () => finish(unavailable)
    const request: SampleQueryRequest = { schema, sql: query.sql }
    worker.postMessage(request)
    return () => { clearTimeout(timeout); worker.terminate() }
  }, [schema, query])

  if (!query) return null
  if (query.kind === 'error') return query
  if (typeof Worker === 'undefined') return unavailable
  return completed?.query === query ? completed.result : { kind: 'running' }
}
