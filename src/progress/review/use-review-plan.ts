import { useMemo } from 'react'
import { useProgress } from '../ProgressProvider'
import { useBeijingDate } from '../use-beijing-date'
import { buildReviewPlan } from './scheduler'

/** The date is UI state, including offline; calculating a plan never writes progress. */
export const useReviewPlan = () => {
  const { state, readOnly } = useProgress()
  const today = useBeijingDate()
  const plan = useMemo(() => buildReviewPlan(state, today), [state, today])
  return { plan, today, readOnly }
}
