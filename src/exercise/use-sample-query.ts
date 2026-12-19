import { useEffect, useState } from 'react'
import type { SqlQuestion } from '../course'
import type { SampleComparisonRequest, SampleComparisonResult, SampleQueryState, SampleQuerySubmission } from './sample-query'

const unavailable = { kind: 'error', message: '样例数据库暂时无法启动，请重新检查答案。' } as const

export const useSampleQuery = (schema: SqlQuestion['schema'] | undefined, query: SampleQuerySubmission | null): SampleQueryState | null => {
  const [completed, setCompleted] = useState<{ query: SampleQuerySubmission; result: SampleComparisonResult } | null>(null)

  useEffect(() => {
    if (!schema || !query || typeof Worker === 'undefined') return
    let worker: Worker
    try {
      worker = new Worker(new URL('./sample-query.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      setCompleted({ query, result: unavailable })
      return
    }
    const finish = (result: SampleComparisonResult) => {
      clearTimeout(timeout)
      worker.terminate()
      setCompleted({ query, result })
    }
    const timeout = setTimeout(() => finish({ kind: 'error', message: '运行超时，请调整查询后重试。' }), 10_000)
    worker.onmessage = ({ data }: MessageEvent<SampleComparisonResult>) => finish(data)
    worker.onerror = () => finish(unavailable)
    const request: SampleComparisonRequest = { schema, ...query }
    worker.postMessage(request)
    return () => { clearTimeout(timeout); worker.terminate() }
  }, [schema, query])

  if (!query) return null
  if (typeof Worker === 'undefined') return unavailable
  return completed?.query === query ? completed.result : { kind: 'running' }
}
