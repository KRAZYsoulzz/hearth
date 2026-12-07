import { useState } from 'react'
import { formatMonthYear, monthGridDays, parseISODate } from '../dates.ts'
import { eventsOnDate } from '../schedule.ts'
import type { CalendarEvent, Meal, Person } from '../types.ts'
import { ChevronIcon } from './bits.tsx'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function MonthGrid({
  selected,
  today,
  events,
  meals,
  people,
  onSelect,
}: {
  selected: string
  today: string
  events: CalendarEvent[]
  meals: Meal[]
  people: Person[]
  onSelect: (iso: string) => void
}) {
  const [viewDate, setViewDate] = useState(() => {
    const init = parseISODate(selected)
    return new Date(init.getFullYear(), init.getMonth(), 1)
  })

  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()
  const days = monthGridDays(year, month)
  const todayDate = parseISODate(today)
  const viewingTodayMonth = year === todayDate.getFullYear() && month === todayDate.getMonth() && selected === today

  function shiftMonth(dir: -1 | 1) {
    setViewDate(new Date(year, month + dir, 1))
  }

  function jumpToCurrent() {
    const now = parseISODate(today)
    setViewDate(new Date(now.getFullYear(), now.getMonth(), 1))
    onSelect(today)
  }

  return (
    <div className="card month-card">
      <div className="weekbar">
        <div className="weekbar-title">
          <h3 className="month-heading">{formatMonthYear(viewDate)}</h3>
          {!viewingTodayMonth && (
            <button className="week-today-pill" type="button" onClick={jumpToCurrent}>
              Today
            </button>
          )}
        </div>
        <div className="weekbar-nav">
          <button
            className="nav-circle-btn"
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
          >
            <ChevronIcon dir="left" size={16} />
          </button>
          <button
            className="nav-circle-btn"
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
          >
            <ChevronIcon dir="right" size={16} />
          </button>
        </div>
      </div>

      <div className="month-grid">
        {WEEKDAYS.map((name) => (
          <div key={name} className="month-weekday">
            {name}
          </div>
        ))}

        {days.map((item) => {
          const isSelected = item.iso === selected
          const isToday = item.iso === today
          const dayEvents = eventsOnDate(events, item.iso)
          const hasDinner = meals.some((m) => m.date === item.iso)

          return (
            <button
              key={item.iso}
              type="button"
              onClick={() => onSelect(item.iso)}
              aria-pressed={isSelected}
              className={`month-cell${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}${item.currentMonth ? '' : ' is-outside'}`}
            >
              <span className="month-day-num">{item.dayNum}</span>

              <div className="month-dots">
                {hasDinner && (
                  <span
                    title="Dinner planned"
                    className="month-dot is-dinner"
                  />
                )}
                {dayEvents.slice(0, 3).map((event) => {
                  const person = people.find((p) => p.id === event.personId)
                  const dotColor = person?.color || '#8c7668'
                  return (
                    <span
                      key={event.id}
                      className="month-dot"
                      style={{ background: dotColor }}
                    />
                  )
                })}
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
