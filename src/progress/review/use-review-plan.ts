import { useEffect, useMemo, useState } from 'react'
import { useProgress } from '../ProgressProvider'
import { beijingDate, millisecondsToMidnight } from '../growth/dates'
import { buildReviewPlan } from './scheduler'

/** The date is UI state, including offline; calculating a plan never writes progress. */
export const useReviewPlan = () => {
  const { state, readOnly } = useProgress()
  const [today, setToday] = useState(() => beijingDate(new Date()))
  useEffect(() => {
    let timer: number | undefined
    const refresh = () => {
      const now = new Date()
      setToday(beijingDate(now))
      window.clearTimeout(timer)
      timer = window.setTimeout(refresh, millisecondsToMidnight(now) + 20)
    }
    const visible = () => { if (document.visibilityState === 'visible') refresh() }
    refresh()
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('pageshow', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])
  const plan = useMemo(() => buildReviewPlan(state, today), [state, today])
  return { plan, today, readOnly }
}
