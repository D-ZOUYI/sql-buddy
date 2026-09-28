import { useState } from 'react'
import { buildCalendarMonth, monthId, shiftMonth, type CalendarDayStatus } from '../progress/calendar'
import type { ProgressState } from '../progress/types'
import { AppIcon } from './AppIcon'
import type { AppIconName } from './AppIcon'

const weekdays = ['一', '二', '三', '四', '五', '六', '日']

const statusLabels: Record<CalendarDayStatus, string> = {
  learned: '已学习',
  frozen: '连续保护',
  missed: '未学习',
  'today-learned': '今天已学习',
  'today-pending': '今天待学习',
  future: '未来',
  unknown: '未记录',
}

const statusMarks: Partial<Record<CalendarDayStatus, string>> = {
  missed: '·',
}

const statusIcons: Partial<Record<CalendarDayStatus, AppIconName>> = {
  learned: 'complete',
  frozen: 'shield',
  'today-learned': 'complete',
  'today-pending': 'calendar',
}

export const ActivityCalendar = ({ state }: { readonly state: ProgressState }) => {
  const currentMonth = monthId(state.lastObservedDate)
  const [selectedMonth, setSelectedMonth] = useState(currentMonth)
  const month = buildCalendarMonth(state, selectedMonth > currentMonth ? currentMonth : selectedMonth, state.lastObservedDate)

  return <section className="activity-calendar" aria-labelledby="activity-calendar-title">
    <div className="activity-calendar__header">
      <div>
        <p className="activity-calendar__eyebrow">ACTIVITY_LOG</p>
        <h2 id="activity-calendar-title">本月学习记录</h2>
      </div>
      <div className="activity-calendar__month-nav">
        <button type="button" aria-label="上个月" disabled={!month.canPrevious} onClick={() => setSelectedMonth(shiftMonth(month.id, -1))}><AppIcon name="arrow-left" /></button>
        <h3 aria-live="polite">{month.label}</h3>
        <button type="button" aria-label="下个月" disabled={!month.canNext} onClick={() => setSelectedMonth(shiftMonth(month.id, 1))}><AppIcon name="arrow-right" /></button>
      </div>
    </div>

    <div className="activity-calendar__grid" role="grid" aria-label={`${month.label}学习日历`}>
      {weekdays.map((weekday) => <span key={weekday} className="activity-calendar__weekday" role="columnheader">{weekday}</span>)}
      {month.cells.map((cell) => {
        const icon = statusIcons[cell.status]
        return <div
          key={cell.date}
          className="activity-calendar__cell"
          data-calendar-status={cell.status}
          data-in-month={cell.inMonth}
          data-testid="calendar-cell"
          role="gridcell"
          aria-label={cell.inMonth ? `${cell.date}，${statusLabels[cell.status]}` : undefined}
          aria-hidden={!cell.inMonth || undefined}
        >
          <span className="activity-calendar__day">{cell.day}</span>
          <span className="activity-calendar__mark" aria-hidden="true">{icon ? <AppIcon name={icon} /> : statusMarks[cell.status] ?? ''}</span>
        </div>
      })}
    </div>

    <ul className="activity-calendar__legend" aria-label="日历图例">
      {([
        ['learned', '已学习'],
        ['today-pending', '今天待学习'],
        ['frozen', '连续保护'],
        ['missed', '未学习'],
      ] as const).map(([status, label]) => <li key={status}><span data-calendar-status={status} aria-hidden="true" />{label}</li>)}
    </ul>
  </section>
}
