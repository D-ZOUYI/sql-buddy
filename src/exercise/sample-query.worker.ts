import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url'
import { runSampleComparison, type SampleComparisonRequest, type SampleComparisonResult } from './sample-query'

self.onmessage = async ({ data }: MessageEvent<SampleComparisonRequest>) => {
  let result: SampleComparisonResult
  try {
    const sqlite = await initSqlJs({ locateFile: () => wasmUrl })
    const database = new sqlite.Database()
    try {
      result = runSampleComparison(database, data)
    } finally {
      database.close()
    }
  } catch {
    result = { kind: 'error', message: '样例数据库暂时无法启动，请重新检查答案。' }
  }
  self.postMessage(result)
}
