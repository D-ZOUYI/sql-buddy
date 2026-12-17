import { describe, expect, it } from 'vitest'
import { ApiError, NetworkError } from '../api/client'
import { ProgressWriteError } from './types'
import { progressErrorMessage } from './error-message'

describe('progress error guidance', () => {
  it.each([
    [new NetworkError(), '网络'],
    [new ProgressWriteError('offline_readonly'), '离线只读'],
    [new ProgressWriteError('progress_conflict'), '另一台设备'],
    [new Error('clock-backward'), '设备日期'],
    [new ApiError(403, 'account_not_approved', '请等待审核通过'), '请等待审核通过'],
    [new Error('implementation detail'), '尚未确认保存'],
    [null, '尚未确认保存'],
  ])('offers actionable guidance for %s', (error, expected) => {
    expect(progressErrorMessage(error)).toContain(expected)
  })
})
