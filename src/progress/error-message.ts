import { ApiError, NetworkError } from '../api/client'

export const progressErrorMessage = (error: unknown): string => {
  if (error instanceof NetworkError) return '网络连接失败，进度尚未确认保存，请重新连接后重试。'
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null
  if (code === 'offline_readonly') return '当前为离线只读模式，请重新连接后重试。'
  if (code === 'progress_conflict') return '另一台设备更新了进度，请刷新云端记录后重试。'
  if (error instanceof Error && error.message === 'clock-backward') return '请检查设备日期后重试。'
  if (error instanceof ApiError) return error.message
  return '操作尚未确认保存，请稍后重试。'
}
