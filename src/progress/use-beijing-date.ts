import { useEffect, useState } from 'react'
import { beijingDate, millisecondsToMidnight } from './growth/dates'

/** UI-only date: midnight and restored pages refresh even when progress is read-only. */
export const useBeijingDate = (): string => {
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
  return today
}
